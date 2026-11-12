import { randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import type {
  EraseOptions,
  ExternalAccessRepository,
  ExternalEventResponseRow,
  ExternalInvitation,
  ExternalPollAnswerRow,
  ExternalTotals,
  InvitationQuota,
  InvitationQuotaExceeded,
  InvitationTarget,
  NewInvitationData,
  NewPublicLinkData,
  PublicLink,
  PublicLinkTarget,
} from "../domain/externalAccess";
import { MAIL_MAX_ATTEMPTS } from "../domain/externalAccessLifecycle";
import type { EnvelopeCodec } from "../domain/pollSecret";
import type { PollSaveOutcome } from "../domain/repositories";
import type { EventResponseKind, PollLine } from "../domain/types";
import { isOpen, isPollClosedError } from "./prismaPollRepo";

/**
 * Accès des personnes extérieures (tranche 12). Aucune requête n'est construite par concaténation de texte utilisateur ; aucun
 * jeton n'arrive jusqu'ici en clair (seulement des empreintes ou des valeurs chiffrées).
 *
 * Concurrence : les créations d'invitations se font sous verrous consultatifs (groupe, invitant, adresse — toujours dans cet
 * ordre) ; l'index unique PARTIEL (élément, adresse) est le filet de la base. Une réponse = un verrou par personne.
 *
 * SECRET (sondage anonyme) : voir prismaPollRepo.ts. Le bulletin d'une personne extérieure est écrit dans `poll_ballots` comme
 * celui d'un membre (mêmes triggers, même scellement à la clôture) ; la participation (`external_poll_participations`) référence
 * la personne (`personRef`), le bulletin n'a AUCUNE clé vers elle ni vers l'invitation (claim = HMAC avec la clé des bulletins),
 * et le bulletin et la participation sont écrits dans deux transactions distinctes (jamais le même `xmin`).
 */

type Db = Prisma.TransactionClient;

const utc = (d: Date) => Prisma.sql`(${d}::timestamptz AT TIME ZONE 'UTC')`;

function toLink(row: Prisma.PublicLinkGetPayload<object>): PublicLink {
  return row;
}

function toInvitation(row: Prisma.ExternalInvitationGetPayload<object>): ExternalInvitation {
  return row;
}

const LIVE = Prisma.sql`"supersededAt" IS NULL AND "revokedAt" IS NULL AND "deletedAt" IS NULL`;

export function createPrismaExternalAccessRepo(prisma: PrismaClient, codec: EnvelopeCodec): ExternalAccessRepository {
  async function lock(tx: Db, key: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }

  return {
    // =============================================================== Liens publics
    async createLinkWithinQuota(data: NewPublicLinkData, maxActivePerTarget: number) {
      return prisma.$transaction(
        async (tx) => {
          await lock(tx, `ext-link:${data.targetType}:${data.targetId}`);
          const active = await tx.publicLink.count({
            where: { targetType: data.targetType, targetId: data.targetId, disabledAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: data.now } }] },
          });
          if (active >= maxActivePerTarget) return { exceeded: true as const };
          const row = await tx.publicLink.create({
            data: {
              groupId: data.groupId,
              targetType: data.targetType,
              targetId: data.targetId,
              tokenHash: data.tokenHash,
              createdByUserId: data.createdByUserId,
              expiresAt: data.expiresAt,
              createdAt: data.now,
            },
          });
          return toLink(row);
        },
        { maxWait: 10_000, timeout: 10_000 },
      );
    },

    async listLinks(targetType: PublicLinkTarget, targetId: string) {
      const rows = await prisma.publicLink.findMany({ where: { targetType, targetId }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: 200 });
      return rows.map(toLink);
    },

    async findLinkById(id: string) {
      const row = await prisma.publicLink.findUnique({ where: { id } });
      return row ? toLink(row) : null;
    },

    async findLinkByHashes(hashes: string[]) {
      const row = await prisma.publicLink.findFirst({ where: { tokenHash: { in: hashes } } });
      return row ? toLink(row) : null;
    },

    async replaceLinkHash(id: string, from: string, to: string) {
      await prisma.publicLink.updateMany({ where: { id, tokenHash: from }, data: { tokenHash: to } });
    },

    async disableLink(id: string, byUserId: string | null, now: Date) {
      const count = await prisma.$executeRaw`
        UPDATE "public_links" SET "disabledAt" = ${utc(now)}, "disabledByUserId" = ${byUserId} WHERE "id" = ${id} AND "disabledAt" IS NULL`;
      if (count !== 1) return null;
      const row = await prisma.publicLink.findUnique({ where: { id } });
      return row ? toLink(row) : null;
    },

    async listExpiredLinksToLog(now: Date, limit: number) {
      const rows = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "public_links"
        WHERE "expiresAt" IS NOT NULL AND "expiresAt" <= ${utc(now)} AND "expiryLoggedAt" IS NULL AND "disabledAt" IS NULL
        ORDER BY "expiresAt" ASC LIMIT ${limit}`;
      if (rows.length === 0) return [];
      const links = await prisma.publicLink.findMany({ where: { id: { in: rows.map((r) => r.id) } } });
      return links.map(toLink);
    },

    async markLinkExpiryLogged(id: string, now: Date) {
      // La marque est posée APRÈS l'écriture du journal : un journal qui échoue ne perd pas l'expiration (reprise au balayage suivant).
      const count = await prisma.$executeRaw`UPDATE "public_links" SET "expiryLoggedAt" = ${utc(now)} WHERE "id" = ${id} AND "expiryLoggedAt" IS NULL`;
      return count === 1;
    },

    // =============================================================== Invitations
    async createInvitation(data: NewInvitationData, quota: InvitationQuota) {
      return prisma.$transaction(
        async (tx): Promise<{ created: ExternalInvitation; superseded: ExternalInvitation | null } | { exceeded: InvitationQuotaExceeded }> => {
          // Toujours dans le même ordre : groupe, invitant, adresse CANONIQUE (pas d'interblocage entre invitations simultanées ; les
          // alias a+1@ / a+2@ d'une même personne se sérialisent). L'opposition prend le même verrou d'adresse.
          await lock(tx, `ext-invite:group:${data.groupId}`);
          await lock(tx, `ext-invite:inviter:${data.invitedByUserId}`);
          await lock(tx, `ext-invite:email:${data.emailCanonHash}`);

          if ((await tx.emailOptOut.count({ where: { emailHash: data.emailCanonHash } })) > 0) return { exceeded: "OPTED_OUT" };

          // L'invitation active précédente de la MÊME adresse pour le même élément, verrouillée (FOR UPDATE) pendant le remplacement.
          const previousRows = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT "id" FROM "external_invitations"
            WHERE "targetType" = ${data.targetType}::"ExternalInvitationTarget" AND "targetId" = ${data.targetId} AND ${LIVE}
              AND "emailHash" IN (${Prisma.join(data.emailHashAlternatives)}) FOR UPDATE`;
          const previousId = previousRows[0]?.id ?? null;
          if (!previousId) {
            const active = await tx.externalInvitation.count({ where: { targetType: data.targetType, targetId: data.targetId, supersededAt: null, revokedAt: null, deletedAt: null } });
            if (active >= quota.elementMax) return { exceeded: "ELEMENT" };
          }
          if ((await tx.externalInvitation.count({ where: { invitedByUserId: data.invitedByUserId, createdAt: { gt: quota.inviterSince } } })) >= quota.inviterMax) return { exceeded: "INVITER_HOURLY" };
          if ((await tx.externalInvitation.count({ where: { invitedByUserId: data.invitedByUserId, createdAt: { gt: quota.inviterDaySince } } })) >= quota.inviterDayMax) return { exceeded: "INVITER_DAILY" };
          if ((await tx.externalInvitation.count({ where: { groupId: data.groupId, createdAt: { gt: quota.groupSince } } })) >= quota.groupMax) return { exceeded: "GROUP_DAILY" };
          if ((await tx.externalInvitation.count({ where: { emailCanonHash: data.emailCanonHash, createdAt: { gt: quota.recipientSince } } })) >= quota.recipientMax) return { exceeded: "RECIPIENT_DAILY" };
          if ((await tx.externalInvitation.count({ where: { emailDomainHash: data.emailDomainHash, createdAt: { gt: quota.domainSince } } })) >= quota.domainMax) return { exceeded: "DOMAIN_DAILY" };

          // La même PERSONNE (même adresse, même élément) garde sa référence même si une invitation précédente a été révoquée :
          // sinon sa réponse déjà donnée serait comptée deux fois (une fois par référence).
          const known = await tx.externalInvitation.findFirst({
            where: { targetType: data.targetType, targetId: data.targetId, deletedAt: null, personRef: { not: null }, emailHash: { in: data.emailHashAlternatives } },
            orderBy: [{ createdAt: "desc" }, { id: "asc" }],
            select: { personRef: true },
          });

          let superseded: ExternalInvitation | null = null;
          if (previousId) {
            // L'ancienne invitation est invalidée dans la même transaction : jeton mort, adresse et jeton chiffrés effacés.
            superseded = toInvitation(await tx.externalInvitation.update({ where: { id: previousId }, data: { supersededAt: data.now, emailEnc: null, tokenEnc: null } }));
          }
          const created = await tx.externalInvitation.create({
            data: {
              groupId: data.groupId,
              targetType: data.targetType,
              targetId: data.targetId,
              personRef: known?.personRef ?? randomUUID(),
              emailHash: data.emailHash,
              emailEnc: data.emailEnc,
              emailCanonHash: data.emailCanonHash,
              emailDomainHash: data.emailDomainHash,
              displayName: data.displayName,
              tokenHash: data.tokenHash,
              tokenEnc: data.tokenEnc,
              invitedByUserId: data.invitedByUserId,
              createdAt: data.now,
              expiresAt: data.expiresAt,
            },
          });
          return { created: toInvitation(created), superseded };
        },
        { maxWait: 10_000, timeout: 10_000 },
      );
    },

    async findInvitationById(id: string) {
      const row = await prisma.externalInvitation.findUnique({ where: { id } });
      return row ? toInvitation(row) : null;
    },

    async findInvitationByHashes(hashes: string[]) {
      const row = await prisma.externalInvitation.findFirst({ where: { tokenHash: { in: hashes } } });
      return row ? toInvitation(row) : null;
    },

    async replaceInvitationHash(id: string, from: string, to: string) {
      await prisma.externalInvitation.updateMany({ where: { id, tokenHash: from }, data: { tokenHash: to } });
    },

    async listInvitations(targetType: InvitationTarget, targetId: string) {
      const rows = await prisma.externalInvitation.findMany({
        where: { targetType, targetId, supersededAt: null, deletedAt: null },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: 200,
      });
      return rows.map(toInvitation);
    },

    async revokeInvitation(id: string, now: Date) {
      const count = await prisma.$executeRaw`
        UPDATE "external_invitations" SET "revokedAt" = ${utc(now)}, "emailEnc" = NULL, "tokenEnc" = NULL
        WHERE "id" = ${id} AND ${LIVE}`;
      if (count !== 1) return null;
      const row = await prisma.externalInvitation.findUnique({ where: { id } });
      return row ? toInvitation(row) : null;
    },

    async touchResponded(id: string, now: Date) {
      await prisma.externalInvitation.updateMany({ where: { id, deletedAt: null }, data: { lastRespondedAt: now } });
    },

    // =============================================================== Envois
    async claimMail(id: string, now: Date, retryAfterMs: number) {
      const cutoff = new Date(now.getTime() - retryAfterMs);
      const count = await prisma.$executeRaw`
        UPDATE "external_invitations" SET "mailClaimedAt" = ${utc(now)}
        WHERE "id" = ${id} AND "mailSentAt" IS NULL AND ${LIVE} AND "mailAttempts" < ${MAIL_MAX_ATTEMPTS}
          AND ("mailClaimedAt" IS NULL OR "mailClaimedAt" <= ${utc(cutoff)})`;
      if (count !== 1) return null;
      const row = await prisma.externalInvitation.findUnique({ where: { id } });
      return row ? toInvitation(row) : null;
    },

    async completeMail(id: string, claimedAt: Date, now: Date) {
      // Le jeton chiffré disparaît avec la marque d'envoi (le CHECK de la base l'impose aussi).
      const count = await prisma.$executeRaw`
        UPDATE "external_invitations" SET "mailSentAt" = ${utc(now)}, "mailClaimedAt" = NULL, "tokenEnc" = NULL
        WHERE "id" = ${id} AND "mailSentAt" IS NULL AND ${LIVE} AND "mailClaimedAt" = ${utc(claimedAt)}`;
      return count === 1;
    },

    async releaseMail(id: string, claimedAt: Date, attempted: boolean) {
      // Rien n'a été tenté (donnée absente, élément terminé...) : on libère sans compter d'échec.
      const step = attempted ? 1 : 0;
      await prisma.$executeRaw`
        UPDATE "external_invitations"
        SET "mailClaimedAt" = NULL, "mailAttempts" = "mailAttempts" + ${step},
            "tokenEnc" = CASE WHEN "mailAttempts" + ${step} >= ${MAIL_MAX_ATTEMPTS} THEN NULL ELSE "tokenEnc" END
        WHERE "id" = ${id} AND "mailSentAt" IS NULL AND "mailClaimedAt" = ${utc(claimedAt)}`;
    },

    async listMailDue(now: Date, limit: number, retryAfterMs: number) {
      const cutoff = new Date(now.getTime() - retryAfterMs);
      const rows = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "external_invitations"
        WHERE "mailSentAt" IS NULL AND ${LIVE} AND "mailAttempts" < ${MAIL_MAX_ATTEMPTS}
          AND ("mailClaimedAt" IS NULL OR "mailClaimedAt" <= ${utc(cutoff)})
        ORDER BY "createdAt" ASC LIMIT ${limit}`;
      return rows.map((r) => r.id);
    },

    // =============================================================== Opposition
    async isOptedOut(canonHash: string) {
      return (await prisma.emailOptOut.count({ where: { emailHash: canonHash } })) > 0;
    },

    async optOut(canonHash: string, now: Date) {
      await prisma.$transaction(
        async (tx) => {
          // Même verrou d'adresse que la création d'une invitation : pas d'invitation créée en même temps que l'opposition.
          await lock(tx, `ext-invite:email:${canonHash}`);
          await tx.$executeRaw`INSERT INTO "email_opt_outs" ("emailHash", "createdAt") VALUES (${canonHash}, ${utc(now)}) ON CONFLICT ("emailHash") DO NOTHING`;
          // TOUTES les lignes non effacées de cette adresse (actives, remplacées, déjà révoquées) : plus d'adresse ni de jeton chiffrés.
          await tx.$executeRaw`
            UPDATE "external_invitations" SET "revokedAt" = COALESCE("revokedAt", ${utc(now)}), "emailEnc" = NULL, "tokenEnc" = NULL
            WHERE "emailCanonHash" = ${canonHash} AND "deletedAt" IS NULL`;
        },
        { maxWait: 10_000, timeout: 10_000 },
      );
    },

    // =============================================================== Réponses

    async upsertEventResponse(input: { eventId: string; personRef: string; reponse: EventResponseKind; personnes: number; now: Date }) {
      return prisma.$transaction(
        async (tx) => {
          // L'invitation vivante de la personne est verrouillée EN LECTURE dans la même transaction que l'écriture : un effacement
          // concurrent (FOR UPDATE) attend la fin de cette écriture, ou - s'il passe le premier - on constate qu'il n'y a plus d'invitation.
          if (!(await liveInvitationShared(tx, input.personRef))) return "GONE" as const;
          // Un seul INSERT ... ON CONFLICT : des réponses simultanées de la même personne ne créent jamais deux lignes.
          await tx.$executeRaw`
            INSERT INTO "external_event_responses" ("id", "eventId", "personRef", "reponse", "personnes", "respondedAt")
            VALUES (gen_random_uuid()::text, ${input.eventId}, ${input.personRef}, ${input.reponse}::"EventResponseKind", ${input.personnes}, ${utc(input.now)})
            ON CONFLICT ("eventId", "personRef") DO UPDATE SET "reponse" = EXCLUDED."reponse", "personnes" = EXCLUDED."personnes", "respondedAt" = EXCLUDED."respondedAt"`;
          return "SAVED" as const;
        },
        { maxWait: 10_000, timeout: 10_000 },
      );
    },

    async findEventResponse(eventId: string, personRef: string): Promise<ExternalEventResponseRow | null> {
      const row = await prisma.externalEventResponse.findUnique({ where: { eventId_personRef: { eventId, personRef } } });
      return row ? { personRef: row.personRef, reponse: row.reponse, personnes: row.personnes, respondedAt: row.respondedAt } : null;
    },

    async listEventResponsesFor(eventId: string, personRefs: string[]): Promise<ExternalEventResponseRow[]> {
      if (personRefs.length === 0) return [];
      const rows = await prisma.externalEventResponse.findMany({ where: { eventId, personRef: { in: personRefs } } });
      return rows.map((r) => ({ personRef: r.personRef, reponse: r.reponse, personnes: r.personnes, respondedAt: r.respondedAt }));
    },

    async eventExternalTotals(eventId: string): Promise<ExternalTotals> {
      const rows = await prisma.$queryRaw<Array<{ kind: string; repondants: number; personnes: number }>>`
        SELECT t."kind" AS "kind", SUM(t."r")::int AS "repondants", SUM(t."p")::int AS "personnes" FROM (
          SELECT "reponse"::text AS "kind", COUNT(*)::int AS "r", COALESCE(SUM("personnes"), 0)::int AS "p" FROM "external_event_responses" WHERE "eventId" = ${eventId} GROUP BY "reponse"
          UNION ALL
          SELECT "kind", "responders" AS "r", "persons" AS "p" FROM "external_erased_totals" WHERE "targetType" = 'EVENEMENT' AND "targetId" = ${eventId}
        ) t GROUP BY t."kind" ORDER BY t."kind"`;
      return { lignes: rows.map((r) => ({ kind: r.kind as ExternalTotals["lignes"][number]["kind"], repondants: r.repondants, personnes: r.personnes })) };
    },

    async savePollAnswer({ pollId, personRef, anonymous, lines, now }): Promise<PollSaveOutcome | "GONE"> {
      if (!anonymous) {
        try {
          return await prisma.$transaction(
            async (tx) => {
              await lock(tx, `ext-poll-answer:${pollId}:${personRef}`);
              if (!(await liveInvitationShared(tx, personRef))) return "GONE" as const;
              if (!(await isOpen(tx, pollId, now))) return "CLOSED" as const;
              await tx.externalPollAnswer.deleteMany({ where: { pollId, personRef } });
              await tx.externalPollAnswer.createMany({ data: lines.map((l) => ({ pollId, personRef, optionId: l.optionId, value: l.value })) });
              await tx.externalPollParticipation.createMany({ data: [{ pollId, personRef }], skipDuplicates: true });
              return "SAVED" as const;
            },
            { maxWait: 10_000, timeout: 10_000 },
          );
        } catch (err: unknown) {
          if (isPollClosedError(err)) return "CLOSED";
          throw err;
        }
      }
      const legacyClaims = codec.legacyClaims(pollId, personRef, true);
      try {
        return await prisma.$transaction(
          async (tx) => {
            await lock(tx, `ext-poll-envelope:${pollId}:${personRef}`);
            if (!(await liveInvitationShared(tx, personRef))) return "GONE" as const;
            if (!(await isOpen(tx, pollId, now))) return "CLOSED" as const;
            // Sondage commencé avant les enveloppes : l'ancien bulletin clair disparaît avec la mise à jour.
            await tx.pollBallot.deleteMany({ where: { pollId, claim: { in: legacyClaims } } });
            // Enveloppe liée à l'identifiant de la PARTICIPATION (voir pollSecret.ts) : stable sous le verrou de la personne.
            const existing = await tx.externalPollParticipation.findUnique({ where: { pollId_personRef: { pollId, personRef } }, select: { id: true } });
            const id = existing?.id ?? randomUUID();
            const envelope = codec.seal(pollId, id, lines);
            await tx.externalPollParticipation.upsert({ where: { pollId_personRef: { pollId, personRef } }, create: { id, pollId, personRef, envelope }, update: { envelope } });
            return "SAVED" as const;
          },
          { maxWait: 10_000, timeout: 10_000 },
        );
      } catch (err: unknown) {
        if (isPollClosedError(err)) return "CLOSED";
        throw err;
      }
    },

    async findPollAnswer({ pollId, personRef, anonymous }): Promise<PollLine[] | null> {
      if (anonymous) {
        const participation = await prisma.externalPollParticipation.findUnique({ where: { pollId_personRef: { pollId, personRef } }, select: { id: true, envelope: true } });
        if (participation?.envelope) return codec.open(participation.envelope, pollId, participation.id);
        // Ancien bulletin clair (sondage commencé avant les enveloppes, pas encore converti).
        const ballot = await prisma.pollBallot.findFirst({ where: { pollId, claim: { in: codec.legacyClaims(pollId, personRef, true) } }, include: { lines: true } });
        return ballot ? ballot.lines.map<PollLine>((l) => ({ optionId: l.optionId, value: l.value })) : null;
      }
      const participation = await prisma.externalPollParticipation.findUnique({ where: { pollId_personRef: { pollId, personRef } } });
      if (!participation) return null;
      const rows = await prisma.externalPollAnswer.findMany({ where: { pollId, personRef } });
      return rows.map<PollLine>((r) => ({ optionId: r.optionId, value: r.value }));
    },

    async listPollParticipantsAmong(pollId: string, personRefs: string[]) {
      if (personRefs.length === 0) return [];
      const rows = await prisma.externalPollParticipation.findMany({ where: { pollId, personRef: { in: personRefs } }, select: { personRef: true } });
      return rows.map((r) => r.personRef);
    },

    async listPollAnswersFor(pollId: string, personRefs: string[]): Promise<ExternalPollAnswerRow[]> {
      if (personRefs.length === 0) return [];
      return prisma.externalPollAnswer.findMany({ where: { pollId, personRef: { in: personRefs } }, select: { personRef: true, optionId: true, value: true } });
    },

    async pollExternalParticipantCount(pollId: string) {
      const rows = await prisma.$queryRaw<Array<{ n: number }>>`
        SELECT ((SELECT COUNT(*) FROM "external_poll_participations" WHERE "pollId" = ${pollId})
              + (SELECT COALESCE(SUM("responders"), 0) FROM "external_erased_totals" WHERE "targetType" = 'SONDAGE' AND "targetId" = ${pollId} AND "kind" = 'PARTICIPANT'))::int AS "n"`;
      return rows[0]?.n ?? 0;
    },

    // =============================================================== Effacement
    async eraseInvitation(id: string, options: EraseOptions) {
      return prisma.$transaction(
        async (tx) => {
          await lock(tx, `ext-erase:${id}`);
          // FOR UPDATE : une réponse en cours (FOR SHARE sur l'invitation) se termine avant l'effacement ; une réponse qui arrive après
          // ne trouve plus d'invitation vivante.
          const rows = await tx.$queryRaw<Array<{ personRef: string | null; targetType: InvitationTarget; targetId: string }>>`
            SELECT "personRef", "targetType", "targetId" FROM "external_invitations" WHERE "id" = ${id} AND "deletedAt" IS NULL FOR UPDATE`;
          const row = rows[0];
          if (!row) return false;
          const ref = row.personRef;
          if (ref) {
            if (row.targetType === "EVENEMENT") {
              const response = await tx.externalEventResponse.findUnique({ where: { eventId_personRef: { eventId: row.targetId, personRef: ref } } });
              if (response) {
                // Élément terminé : la réponse est versée aux TOTAUX ANONYMES (R-1136 : « sauf les totaux ») avant d'être supprimée.
                if (!options.deleteAnswers) await addErasedTotal(tx, "EVENEMENT", row.targetId, response.reponse, response.personnes);
                await tx.externalEventResponse.delete({ where: { id: response.id } });
              }
            } else {
              // La participation (QUI) disparaît toujours ; le CONTENU seulement tant que le sondage est en cours (sinon : totaux conservés).
              const participation = await tx.externalPollParticipation.findUnique({ where: { pollId_personRef: { pollId: row.targetId, personRef: ref } } });
              if (participation) {
                if (!options.deleteAnswers) await addErasedTotal(tx, "SONDAGE", row.targetId, "PARTICIPANT", 1);
                await tx.externalPollParticipation.delete({ where: { id: participation.id } });
              }
              if (options.deleteAnswers) {
                await tx.externalPollAnswer.deleteMany({ where: { pollId: row.targetId, personRef: ref } });
                // Sondage anonyme en cours : le choix n'existe que dans l'enveloppe de la participation, supprimée ci-dessus.
                await tx.pollBallot.deleteMany({ where: { pollId: row.targetId, claim: { in: codec.legacyClaims(row.targetId, ref, true) } } });
              } else {
                // Réponses nominatives CONSERVÉES pour les totaux : chaque ligne reçoit un identifiant aléatoire propre (plus aucun lien,
                // même entre les lignes d'une même personne). Le comptage des répondants vient des participations et des totaux, pas d'ici.
                await tx.$executeRaw`UPDATE "external_poll_answers" SET "personRef" = gen_random_uuid()::text WHERE "pollId" = ${row.targetId} AND "personRef" = ${ref}`;
              }
            }
          }
          // Toutes les invitations de CETTE personne pour cet élément (remplacées, révoquées comprises) perdent leurs données.
          await tx.$executeRaw`
            UPDATE "external_invitations"
            SET "deletedAt" = ${utc(options.now)}, "emailEnc" = NULL, "emailHash" = NULL, "emailCanonHash" = NULL, "emailDomainHash" = NULL,
                "displayName" = NULL, "personRef" = NULL, "tokenEnc" = NULL
            WHERE "deletedAt" IS NULL AND ("id" = ${id} OR (${ref}::text IS NOT NULL AND "targetType" = ${row.targetType}::"ExternalInvitationTarget" AND "targetId" = ${row.targetId} AND "personRef" = ${ref}))`;
          return true;
        },
        { maxWait: 10_000, timeout: 30_000 },
      );
    },

    async listEraseDue(now: Date, delayMs: number, limit: number) {
      const delaySeconds = Math.floor(delayMs / 1000);
      // Fin RÉELLE relue sur l'élément : événement (fin prévue ou 2 h après le début, annulation si plus tôt), sondage (échéance ou clôture).
      const ids = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT i."id" FROM "external_invitations" i
        LEFT JOIN "events" e ON i."targetType" = 'EVENEMENT' AND e."id" = i."targetId"
        LEFT JOIN "polls" p ON i."targetType" = 'SONDAGE' AND p."id" = i."targetId"
        WHERE i."deletedAt" IS NULL AND (
          (i."targetType" = 'EVENEMENT' AND (e."id" IS NULL OR
             LEAST(COALESCE(e."endsAt", e."startsAt" + interval '2 hours'), COALESCE(e."annuleAt", COALESCE(e."endsAt", e."startsAt" + interval '2 hours')))
               + make_interval(secs => ${delaySeconds}) <= ${utc(now)}))
          OR (i."targetType" = 'SONDAGE' AND (p."id" IS NULL OR
             LEAST(p."endsAt", COALESCE(p."closedAt", p."endsAt")) + make_interval(secs => ${delaySeconds}) <= ${utc(now)})))
        ORDER BY i."createdAt" ASC LIMIT ${limit}`;
      if (ids.length === 0) return [];
      const rows = await prisma.externalInvitation.findMany({ where: { id: { in: ids.map((r) => r.id) } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
      return rows.map(toInvitation);
    },

    async purgeOrphanResponses() {
      // Filet du balayage : une réponse dont la personne n'a plus AUCUNE invitation non effacée n'a plus de raison d'exister.
      const events = await prisma.$executeRaw`
        DELETE FROM "external_event_responses" r
        WHERE NOT EXISTS (SELECT 1 FROM "external_invitations" i WHERE i."personRef" = r."personRef" AND i."deletedAt" IS NULL)`;
      const participations = await prisma.$executeRaw`
        DELETE FROM "external_poll_participations" r
        WHERE NOT EXISTS (SELECT 1 FROM "external_invitations" i WHERE i."personRef" = r."personRef" AND i."deletedAt" IS NULL)`;
      return events + participations;
    },

    async purgeStale(now: Date, retentionMs: number) {
      const cutoff = new Date(now.getTime() - retentionMs);
      // Invitations effacées depuis longtemps : ne gardent plus que des identifiants (aucune donnée personnelle) ; on les retire.
      const invitations = await prisma.$executeRaw`DELETE FROM "external_invitations" WHERE "deletedAt" IS NOT NULL AND "deletedAt" < ${utc(cutoff)}`;
      const links = await prisma.$executeRaw`
        DELETE FROM "public_links" l
        WHERE (l."disabledAt" IS NOT NULL AND l."disabledAt" < ${utc(cutoff)})
           OR (l."expiresAt" IS NOT NULL AND l."expiresAt" < ${utc(cutoff)})
           OR (l."targetType" = 'ANNONCE' AND NOT EXISTS (SELECT 1 FROM "announcements" a WHERE a."id" = l."targetId"))
           OR (l."targetType" = 'EVENEMENT' AND NOT EXISTS (SELECT 1 FROM "events" e WHERE e."id" = l."targetId"))`;
      // Totaux d'un élément qui n'existe plus.
      await prisma.$executeRaw`
        DELETE FROM "external_erased_totals" t
        WHERE (t."targetType" = 'EVENEMENT' AND NOT EXISTS (SELECT 1 FROM "events" e WHERE e."id" = t."targetId"))
           OR (t."targetType" = 'SONDAGE' AND NOT EXISTS (SELECT 1 FROM "polls" p WHERE p."id" = t."targetId"))`;
      return { invitations, links };
    },
  };
}

/** Invitation VIVANTE de la personne, verrouillée en lecture pour la durée de la transaction (course réponse / effacement). */
async function liveInvitationShared(tx: Db, personRef: string): Promise<boolean> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "external_invitations"
    WHERE "personRef" = ${personRef} AND ${LIVE} FOR SHARE`;
  return rows.length > 0;
}

/** Ajoute une réponse effacée aux totaux anonymes de l'élément. */
async function addErasedTotal(tx: Db, targetType: InvitationTarget, targetId: string, kind: string, persons: number): Promise<void> {
  await tx.$executeRaw`
    INSERT INTO "external_erased_totals" ("targetType", "targetId", "kind", "responders", "persons")
    VALUES (${targetType}::"ExternalInvitationTarget", ${targetId}, ${kind}, 1, ${persons})
    ON CONFLICT ("targetType", "targetId", "kind") DO UPDATE SET "responders" = "external_erased_totals"."responders" + 1, "persons" = "external_erased_totals"."persons" + EXCLUDED."persons"`;
}
