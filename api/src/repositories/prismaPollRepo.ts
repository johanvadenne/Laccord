import { randomInt, randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { SealingBlockedError, type EnvelopeCodec } from "../domain/pollSecret";
import type { NewPollData, PollDeliveryStage, PollListFilter, PollQuota, PollRepository, PollSaveOutcome } from "../domain/repositories";
import type { Poll, PollAnswerValue, PollLine, PollOption, PollTallyRow } from "../domain/types";

/**
 * Sondages (tranche 11). Aucune requête n'est construite par concaténation de texte utilisateur.
 *
 * SECRET (sondage anonyme) : ENVELOPPES CHIFFRÉES (voir domain/pollSecret.ts). Tant que le sondage court, le choix d'une personne
 * n'existe que chiffré dans `poll_participations.envelope` : AUCUN bulletin clair (`poll_ballots`, `poll_ballot_lines`) n'existe,
 * donc rien à rapprocher par `xmin`, `ctid`, horodatage ou clé étrangère. À la clôture, `sealBallots` déchiffre toutes les
 * enveloppes, insère les bulletins dans un ordre aléatoire (identifiants aléatoires) et vide les enveloppes, dans UNE transaction.
 * Les triggers de la base interdisent tout bulletin clair avant le scellement.
 * LIMITE : qui détient la base ET la clé POLL_BALLOT_KEY peut ouvrir les enveloppes d'un sondage en cours (et celles des
 * sauvegardes d'avant le scellement). Protège des autres membres, des administrateurs du groupe et de quiconque lit la base sans
 * la clé du serveur ; pas de celui qui détient les deux.
 */

type Db = Prisma.TransactionClient;

/** Mélange de Fisher-Yates avec le générateur cryptographique (ordre d'insertion des bulletins). */
export function shuffleInPlace<T>(items: T[]): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    const tmp = items[i] as T;
    items[i] = items[j] as T;
    items[j] = tmp;
  }
}

/** Instant UTC pour une requête brute (colonnes `timestamp` sans fuseau : voir prismaEventRepo). */
const utc = (d: Date) => Prisma.sql`(${d}::timestamptz AT TIME ZONE 'UTC')`;

/** Fin effective d'un sondage : l'échéance, ou la clôture anticipée si elle est plus tôt. */
const END = Prisma.sql`LEAST("endsAt", COALESCE("closedAt", "endsAt"))`;

/** Au-delà de ce nombre d'échecs, le balayage n'insiste plus. */
export const POLL_DELIVERY_MAX_ATTEMPTS = 8;

/**
 * Le sondage accepte-t-il encore une écriture ? Verrou de lecture partagé : une clôture ou un scellement concurrent attend la fin
 * de la réponse. Refus dès qu'une clôture existe (`closedAt`, quelle que soit la date), à l'échéance de l'horloge applicative
 * ET à celle de l'HORLOGE DE LA BASE (une horloge applicative périmée ne peut pas faire accepter une réponse tardive).
 */
export async function isOpen(tx: Db, pollId: string, now: Date): Promise<boolean> {
  const open = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "polls"
    WHERE "id" = ${pollId} AND "closedAt" IS NULL AND "endsAt" > ${utc(now)} AND "endsAt" > (clock_timestamp() AT TIME ZONE 'UTC') FOR SHARE`;
  return open.length > 0;
}

/** Erreur levée par les gardes d'écriture de la base (sondage terminé). */
export function isPollClosedError(err: unknown): boolean {
  return err instanceof Error && err.message.includes("POLL_CLOSED");
}

function toPoll(row: Prisma.PollGetPayload<object>): Poll {
  return row;
}

function toOption(row: Prisma.PollOptionGetPayload<object>): PollOption {
  return row;
}

/** Colonnes de chaque étape (liste blanche constante : jamais une valeur venant de l'extérieur). */
const STAGE_COLUMNS = {
  publish: { claimed: Prisma.raw('"publishClaimedAt"'), done: Prisma.raw('"publishNotifiedAt"'), attempts: Prisma.raw('"publishAttempts"') },
  reminder: { claimed: Prisma.raw('"reminderClaimedAt"'), done: Prisma.raw('"reminderSentAt"'), attempts: Prisma.raw('"reminderAttempts"') },
  results: { claimed: Prisma.raw('"resultsClaimedAt"'), done: Prisma.raw('"resultsNotifiedAt"'), attempts: Prisma.raw('"resultsAttempts"') },
} as const;

function dueCondition(stage: PollDeliveryStage, now: Date): Prisma.Sql {
  if (stage === "results") return Prisma.sql`${END} <= ${utc(now)}`;
  if (stage === "reminder") return Prisma.sql`"reminderAt" IS NOT NULL AND "reminderAt" <= ${utc(now)} AND ${END} > ${utc(now)}`;
  return Prisma.sql`${END} > ${utc(now)}`;
}

export function createPrismaPollRepo(prisma: PrismaClient, codec: EnvelopeCodec): PollRepository {
  async function lock(tx: Db, key: string): Promise<void> {
    // Graine 0 : clé propre à chaque usage (préfixe), aucune collision avec les autres verrous de l'application.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }

  function listWhere(filter: PollListFilter): Prisma.Sql {
    const parts = [Prisma.sql`"groupId" = ${filter.groupId}`];
    if (filter.projectId) parts.push(Prisma.sql`"projectId" = ${filter.projectId}`);
    if (filter.format) parts.push(Prisma.sql`"format" = ${filter.format}::"PollFormat"`);
    parts.push(filter.section === "EN_COURS" ? Prisma.sql`${END} > ${utc(filter.now)}` : Prisma.sql`${END} <= ${utc(filter.now)}`);
    return Prisma.join(parts, " AND ");
  }

  /** Participants par sondage : membres + invités extérieurs vivants + totaux anonymes des invités effacés (une requête chacun). */
  async function participantCounts(pollIds: string[]): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    for (const id of pollIds) map.set(id, 0);
    if (pollIds.length === 0) return map;
    const groups = await prisma.pollParticipation.groupBy({ by: ["pollId"], where: { pollId: { in: pollIds } }, _count: { _all: true } });
    for (const g of groups) map.set(g.pollId, g._count._all);
    const external = await prisma.externalPollParticipation.groupBy({ by: ["pollId"], where: { pollId: { in: pollIds } }, _count: { _all: true } });
    for (const g of external) map.set(g.pollId, (map.get(g.pollId) ?? 0) + g._count._all);
    const erased = await prisma.externalErasedTotal.findMany({ where: { targetType: "SONDAGE", kind: "PARTICIPANT", targetId: { in: pollIds } } });
    for (const t of erased) map.set(t.targetId, (map.get(t.targetId) ?? 0) + t.responders);
    return map;
  }

  return {
    async createWithinQuota(data: NewPollData, quota: PollQuota) {
      return prisma.$transaction(
        async (tx) => {
          // Deux verrous, toujours dans le même ordre (groupe puis auteur) : pas d'interblocage entre créations simultanées.
          await lock(tx, `poll-create:group:${data.groupId}`);
          await lock(tx, `poll-create:author:${data.createdByUserId}`);
          const recent = await tx.poll.count({ where: { createdByUserId: data.createdByUserId, createdAt: { gt: quota.since } } });
          if (recent >= quota.max) return { exceeded: "HOURLY" as const };
          const open = await tx.poll.count({ where: { groupId: data.groupId, closedAt: null, endsAt: { gt: quota.now } } });
          if (open >= quota.groupOpenMax) return { exceeded: "GROUP_OPEN" as const };
          const day = await tx.poll.count({ where: { groupId: data.groupId, createdAt: { gt: quota.daySince } } });
          if (day >= quota.groupDayMax) return { exceeded: "GROUP_DAY" as const };
          const row = await tx.poll.create({
            data: {
              groupId: data.groupId,
              projectId: data.projectId,
              createdByUserId: data.createdByUserId,
              question: data.question,
              format: data.format,
              multiple: data.multiple,
              anonyme: data.anonyme,
              resultatsApresReponse: data.resultatsApresReponse,
              anonMinRespondents: data.anonMinRespondents,
              endsAt: data.endsAt,
              reminderAt: data.reminderAt,
              createdAt: data.now,
              updatedAt: data.now,
              options: { create: data.options.map((o, position) => ({ position, label: o.label, startsAt: o.startsAt, endsAt: o.endsAt })) },
            },
            include: { options: { orderBy: { position: "asc" } } },
          });
          const { options, ...poll } = row;
          return { created: toPoll(poll), options: options.map(toOption) };
        },
        { maxWait: 10_000, timeout: 10_000 },
      );
    },

    async findById(id) {
      const row = await prisma.poll.findUnique({ where: { id } });
      return row ? toPoll(row) : null;
    },

    async listOptions(pollId) {
      const rows = await prisma.pollOption.findMany({ where: { pollId }, orderBy: { position: "asc" } });
      return rows.map(toOption);
    },

    async listOptionsFor(pollIds) {
      const map = new Map<string, PollOption[]>();
      for (const id of pollIds) map.set(id, []);
      if (pollIds.length === 0) return map;
      const rows = await prisma.pollOption.findMany({ where: { pollId: { in: pollIds } }, orderBy: [{ pollId: "asc" }, { position: "asc" }] });
      for (const row of rows) map.get(row.pollId)?.push(toOption(row));
      return map;
    },

    async list(filter) {
      const where = listWhere(filter);
      const order = filter.section === "EN_COURS" ? Prisma.sql`${END} ASC, "id" ASC` : Prisma.sql`${END} DESC, "id" ASC`;
      const [countRows, idRows] = await prisma.$transaction([
        prisma.$queryRaw<Array<{ count: number }>>`SELECT COUNT(*)::int AS "count" FROM "polls" WHERE ${where}`,
        prisma.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "polls" WHERE ${where} ORDER BY ${order} LIMIT ${filter.limit} OFFSET ${filter.offset}`,
      ]);
      const ids = idRows.map((r) => r.id);
      if (ids.length === 0) return { items: [], total: countRows[0]?.count ?? 0 };
      const rows = await prisma.poll.findMany({ where: { id: { in: ids } } });
      const index = new Map(ids.map((id, i) => [id, i]));
      return { items: rows.sort((a, b) => (index.get(a.id) ?? 0) - (index.get(b.id) ?? 0)).map(toPoll), total: countRows[0]?.count ?? 0 };
    },

    async listCurrentForGroup(groupId, now, take) {
      const ids = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "polls" WHERE "groupId" = ${groupId} AND ${END} > ${utc(now)}
        ORDER BY "createdAt" DESC, "id" DESC LIMIT ${take}`;
      if (ids.length === 0) return [];
      const rows = await prisma.poll.findMany({ where: { id: { in: ids.map((r) => r.id) } } });
      const order = new Map(ids.map((r, i) => [r.id, i]));
      return rows.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)).map(toPoll);
    },

    async closeIfOpen(id, byUserId, now) {
      // Un seul UPDATE conditionnel : deux clôtures simultanées ne peuvent pas gagner toutes les deux.
      const count = await prisma.$executeRaw`
        UPDATE "polls" SET "closedAt" = ${utc(now)}, "closedByUserId" = ${byUserId}, "updatedAt" = ${utc(now)},
          "publishNotifiedAt" = COALESCE("publishNotifiedAt", ${utc(now)}),
          "reminderSentAt" = CASE WHEN "reminderAt" IS NULL THEN "reminderSentAt" ELSE COALESCE("reminderSentAt", ${utc(now)}) END
        WHERE "id" = ${id} AND ${END} > ${utc(now)}`;
      if (count !== 1) return null;
      const row = await prisma.poll.findUnique({ where: { id } });
      return row ? toPoll(row) : null;
    },

    async saveAnswer({ pollId, userId, anonymous, lines, now }): Promise<PollSaveOutcome> {
      if (!anonymous) {
        return prisma.$transaction(
          async (tx) => {
            // Une réponse à la fois par (sondage, personne) : unicité garantie même sous réponses concurrentes.
            await lock(tx, `poll-answer:${pollId}:${userId}`);
            if (!(await isOpen(tx, pollId, now))) return "CLOSED";
            await tx.pollAnswer.deleteMany({ where: { pollId, userId } });
            await tx.pollAnswer.createMany({ data: lines.map((l) => ({ pollId, userId, optionId: l.optionId, value: l.value })) });
            await tx.pollParticipation.createMany({ data: [{ pollId, userId }], skipDuplicates: true });
            return "SAVED";
          },
          { maxWait: 10_000, timeout: 10_000 },
        );
      }
      const legacyClaims = codec.legacyClaims(pollId, userId, false);
      try {
        return await prisma.$transaction(
          async (tx) => {
            await lock(tx, `poll-envelope:${pollId}:${userId}`);
            if (!(await isOpen(tx, pollId, now))) return "CLOSED" as const;
            // Sondage commencé avant les enveloppes : l'ancien bulletin clair de la personne disparaît avec la mise à jour.
            if (legacyClaims && legacyClaims.length > 0) await tx.pollBallot.deleteMany({ where: { pollId, claim: { in: legacyClaims } } });
            // L'enveloppe est liée à l'identifiant de la PARTICIPATION (authentifié, jamais écrit dans l'enveloppe) : stable sous le verrou.
            const existing = await tx.pollParticipation.findUnique({ where: { pollId_userId: { pollId, userId } }, select: { id: true } });
            const id = existing?.id ?? randomUUID();
            const envelope = codec.seal(pollId, id, lines);
            await tx.pollParticipation.upsert({ where: { pollId_userId: { pollId, userId } }, create: { id, pollId, userId, envelope }, update: { envelope } });
            return "SAVED" as const;
          },
          { maxWait: 10_000, timeout: 10_000 },
        );
      } catch (err: unknown) {
        if (isPollClosedError(err)) return "CLOSED";
        throw err;
      }
    },

    async sealBallots(pollId, now) {
      const sealed = await prisma.$transaction(
        async (tx) => {
          // Verrou de ligne exclusif : attend les réponses en cours (FOR SHARE) ; les suivantes sont refusées (sondage terminé).
          const rows = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT "id" FROM "polls" WHERE "id" = ${pollId} AND "anonyme" AND "sealedAt" IS NULL AND ${END} <= ${utc(now)} FOR UPDATE`;
          if (rows.length === 0) return false;
          // Les gardes d'écriture (triggers) laissent passer CETTE transaction seulement.
          await tx.$executeRaw`SELECT set_config('laccord.poll_sealing', 'on', true)`;

          const memberRows = await tx.$queryRaw<Array<{ n: number }>>`SELECT COUNT(*)::int AS "n" FROM "poll_participations" WHERE "pollId" = ${pollId} AND "envelope" IS NOT NULL`;
          const memberCount = memberRows[0]?.n ?? 0;
          const envelopes = await tx.$queryRaw<Array<{ id: string; envelope: string }>>`
            SELECT "id", "envelope" FROM "poll_participations" WHERE "pollId" = ${pollId} AND "envelope" IS NOT NULL
            UNION ALL
            SELECT "id", "envelope" FROM "external_poll_participations" WHERE "pollId" = ${pollId} AND "envelope" IS NOT NULL`;
          const ballots: PollLine[][] = [];
          for (const row of envelopes) {
            const lines = codec.open(row.envelope, pollId, row.id);
            // Clé perdue, enveloppe falsifiée ou COPIÉE sur une autre participation : on n'écrit RIEN (la transaction est annulée), erreur typée,
            // le scellement reprendra plus tard.
            if (!lines) throw new SealingBlockedError(pollId);
            ballots.push(lines);
          }
          // Bulletins clairs hérités de l'ancienne conception (sondage commencé avant les enveloppes, non converti).
          const legacy = await tx.pollBallot.findMany({ where: { pollId }, include: { lines: true } });
          for (const b of legacy) ballots.push(b.lines.map((l) => ({ optionId: l.optionId, value: l.value })));

          // Ordre d'insertion aléatoire (Fisher-Yates, tirage cryptographique), identifiants et claims aléatoires.
          shuffleInPlace(ballots);
          const ballotRows = ballots.map((lines) => ({ id: randomUUID(), lines }));
          if (ballotRows.length > 0) {
            await tx.pollBallot.createMany({ data: ballotRows.map((b) => ({ id: b.id, pollId, claim: randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "") })) });
            const flat = ballotRows.flatMap((b) => b.lines.map((l) => ({ id: randomUUID(), ballotId: b.id, optionId: l.optionId, value: l.value })));
            shuffleInPlace(flat);
            await tx.pollBallotLine.createMany({ data: flat });
          }
          if (legacy.length > 0) await tx.pollBallot.deleteMany({ where: { id: { in: legacy.map((b) => b.id) } } });
          await tx.$executeRaw`UPDATE "poll_participations" SET "envelope" = NULL WHERE "pollId" = ${pollId} AND "envelope" IS NOT NULL`;
          await tx.$executeRaw`UPDATE "external_poll_participations" SET "envelope" = NULL WHERE "pollId" = ${pollId} AND "envelope" IS NOT NULL`;
          await tx.$executeRaw`UPDATE "polls" SET "sealedAt" = ${utc(now)}, "sealedMemberCount" = ${memberCount} WHERE "id" = ${pollId}`;
          return true;
        },
        { maxWait: 10_000, timeout: 30_000 },
      );
      // Pas de VACUUM ici (chemin de requête) : il ne réécrit pas les pages et ne garantit rien ; les anciens tuples (enveloppes comprises)
      // subsistent dans les pages, le WAL et les sauvegardes jusqu'à leur recyclage / rotation (voir doc/vote-final-secret.md).
      return sealed;
    },

    async findOwnAnswer({ pollId, userId, anonymous }) {
      if (anonymous) {
        const participation = await prisma.pollParticipation.findUnique({ where: { pollId_userId: { pollId, userId } }, select: { id: true, envelope: true } });
        if (participation?.envelope) return codec.open(participation.envelope, pollId, participation.id);
        // Ancien bulletin clair (sondage commencé avant les enveloppes, pas encore converti).
        const legacyClaims = codec.legacyClaims(pollId, userId, false);
        const ballot = await prisma.pollBallot.findFirst({ where: { pollId, claim: { in: legacyClaims } }, include: { lines: true } });
        return ballot ? ballot.lines.map<PollLine>((l) => ({ optionId: l.optionId, value: l.value })) : null;
      }
      const participation = await prisma.pollParticipation.findUnique({ where: { pollId_userId: { pollId, userId } } });
      if (!participation) return null;
      const rows = await prisma.pollAnswer.findMany({ where: { pollId, userId } });
      return rows.map((r) => ({ optionId: r.optionId, value: r.value }) satisfies PollLine);
    },

    async convertLegacyBallots(now) {
      const polls = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT p."id" FROM "polls" p
        WHERE p."anonyme" AND p."sealedAt" IS NULL AND ${END} > ${utc(now)}
          AND EXISTS (SELECT 1 FROM "poll_ballots" b WHERE b."pollId" = p."id")`;
      let converted = 0;
      for (const { id: pollId } of polls) {
        converted += await prisma.$transaction(
          async (tx) => {
            // Même verrou que les réponses : une réponse concurrente attend la fin de la conversion de ce sondage.
            const open = await tx.$queryRaw<Array<{ id: string }>>`
              SELECT "id" FROM "polls" WHERE "id" = ${pollId} AND "anonyme" AND "sealedAt" IS NULL AND ${END} > ${utc(now)} AND "endsAt" > (clock_timestamp() AT TIME ZONE 'UTC') FOR UPDATE`;
            if (open.length === 0) return 0;
            let n = 0;
            const members = await tx.pollParticipation.findMany({ where: { pollId, envelope: null }, select: { id: true, userId: true } });
            for (const m of members) {
              const ballot = await tx.pollBallot.findFirst({ where: { pollId, claim: { in: codec.legacyClaims(pollId, m.userId, false) } }, include: { lines: true } });
              if (!ballot) continue;
              // Conversion d'un ancien bulletin clair : l'enveloppe naît avec le NOUVEL AAD (sondage + participation).
              const envelope = codec.seal(pollId, m.id, ballot.lines.map((l) => ({ optionId: l.optionId, value: l.value })));
              await tx.pollParticipation.update({ where: { id: m.id }, data: { envelope } });
              await tx.pollBallot.delete({ where: { id: ballot.id } });
              n += 1;
            }
            const externals = await tx.externalPollParticipation.findMany({ where: { pollId, envelope: null }, select: { id: true, personRef: true } });
            for (const e of externals) {
              const ballot = await tx.pollBallot.findFirst({ where: { pollId, claim: { in: codec.legacyClaims(pollId, e.personRef, true) } }, include: { lines: true } });
              if (!ballot) continue;
              const envelope = codec.seal(pollId, e.id, ballot.lines.map((l) => ({ optionId: l.optionId, value: l.value })));
              await tx.externalPollParticipation.update({ where: { id: e.id }, data: { envelope } });
              await tx.pollBallot.delete({ where: { id: ballot.id } });
              n += 1;
            }
            return n;
          },
          { maxWait: 10_000, timeout: 60_000 },
        );
      }
      return converted;
    },

    async participatedAmong(pollIds, userId) {
      if (pollIds.length === 0) return new Set();
      const rows = await prisma.pollParticipation.findMany({ where: { userId, pollId: { in: pollIds } }, select: { pollId: true } });
      return new Set(rows.map((r) => r.pollId));
    },

    async listParticipantIds(pollId) {
      const rows = await prisma.pollParticipation.findMany({ where: { pollId }, select: { userId: true } });
      return new Set(rows.map((r) => r.userId));
    },

    async countParticipants(pollIds) {
      return participantCounts(pollIds);
    },

    async countRespondents(pollId, anonymous) {
      // Anonyme : les bulletins (ils survivent à l'effacement d'une personne). Nominatif : UNE seule source avec les participants
      // (membres, invités extérieurs vivants, totaux anonymes conservés après l'effacement) - toute réponse valide a une participation.
      if (anonymous) return prisma.pollBallot.count({ where: { pollId } });
      return (await participantCounts([pollId])).get(pollId) ?? 0;
    },

    async tally(pollId, anonymous) {
      if (anonymous) {
        // Totaux uniquement : la jointure passe par le bulletin, qui n'a aucune clé vers une personne.
        const rows = await prisma.$queryRaw<Array<{ optionId: string; value: PollAnswerValue; count: number }>>`
          SELECT l."optionId" AS "optionId", l."value" AS "value", COUNT(*)::int AS "count"
          FROM "poll_ballot_lines" l JOIN "poll_ballots" b ON b."id" = l."ballotId"
          WHERE b."pollId" = ${pollId}
          GROUP BY l."optionId", l."value"`;
        return rows.map<PollTallyRow>((r) => ({ optionId: r.optionId, value: r.value, count: r.count }));
      }
      // Reponses nominatives des membres ET des personnes exterieures invitees (tranche 12) : un seul total, sans distinction.
      const rows = await prisma.$queryRaw<Array<{ optionId: string; value: PollAnswerValue; count: number }>>`
        SELECT t."optionId" AS "optionId", t."value" AS "value", SUM(t."c")::int AS "count" FROM (
          SELECT "optionId", "value", COUNT(*)::int AS "c" FROM "poll_answers" WHERE "pollId" = ${pollId} GROUP BY "optionId", "value"
          UNION ALL
          SELECT "optionId", "value", COUNT(*)::int AS "c" FROM "external_poll_answers" WHERE "pollId" = ${pollId} GROUP BY "optionId", "value"
        ) t GROUP BY t."optionId", t."value"`;
      return rows.map<PollTallyRow>((r) => ({ optionId: r.optionId, value: r.value, count: r.count }));
    },

    async listNominativeAnswers(pollId) {
      const rows = await prisma.pollAnswer.findMany({ where: { pollId }, select: { userId: true, optionId: true, value: true } });
      return rows;
    },

    async countCreatedByAuthorSince(userId, since) {
      return prisma.poll.count({ where: { createdByUserId: userId, createdAt: { gt: since } } });
    },

    async linkDebat(pollId, sujetId) {
      // Un seul UPDATE conditionnel : exactement un appel pose le lien, les autres (parallèles ou rejeux) renvoient false.
      const count = await prisma.$executeRaw`UPDATE "polls" SET "debatSujetId" = ${sujetId} WHERE "id" = ${pollId} AND "debatSujetId" IS NULL`;
      return count === 1;
    },

    async linkEvenement(pollId, eventId) {
      const count = await prisma.$executeRaw`UPDATE "polls" SET "evenementId" = ${eventId} WHERE "id" = ${pollId} AND "evenementId" IS NULL`;
      return count === 1;
    },

    async abandonEndedStages(now) {
      // Publication et rappel d'un sondage TERMINE n'ont plus de sens : marque posee a la fin du sondage, ils sortent des balayages.
      const published = await prisma.$executeRaw`
        UPDATE "polls" SET "publishNotifiedAt" = ${END}
        WHERE "publishNotifiedAt" IS NULL AND ${END} <= ${utc(now)}`;
      const reminded = await prisma.$executeRaw`
        UPDATE "polls" SET "reminderSentAt" = ${END}
        WHERE "reminderSentAt" IS NULL AND "reminderAt" IS NOT NULL AND ${END} <= ${utc(now)}`;
      return published + reminded;
    },

    async claimDelivery(stage, id, now, retryAfterMs) {
      const c = STAGE_COLUMNS[stage];
      const cutoff = new Date(now.getTime() - retryAfterMs);
      // Un seul UPDATE conditionnel : deux appels concurrents ne peuvent pas gagner tous les deux.
      const count = await prisma.$executeRaw`
        UPDATE "polls" SET ${c.claimed} = ${utc(now)}
        WHERE "id" = ${id} AND ${c.done} IS NULL AND ${dueCondition(stage, now)}
          AND (${c.claimed} IS NULL OR ${c.claimed} <= ${utc(cutoff)})`;
      if (count !== 1) return null;
      const row = await prisma.poll.findUnique({ where: { id } });
      return row ? toPoll(row) : null;
    },

    async completeDelivery(stage, id, claimedAt, now) {
      const c = STAGE_COLUMNS[stage];
      const count = await prisma.$executeRaw`
        UPDATE "polls" SET ${c.done} = ${utc(now)}, ${c.claimed} = NULL, ${c.attempts} = 0
        WHERE "id" = ${id} AND ${c.done} IS NULL AND ${c.claimed} = ${utc(claimedAt)}`;
      return count === 1;
    },

    async releaseDeliveryClaim(stage, id, claimedAt) {
      const c = STAGE_COLUMNS[stage];
      await prisma.$executeRaw`
        UPDATE "polls" SET ${c.claimed} = NULL, ${c.attempts} = ${c.attempts} + 1
        WHERE "id" = ${id} AND ${c.done} IS NULL AND ${c.claimed} = ${utc(claimedAt)}`;
    },

    async listDeliveryDue(stage, now, limit, retryAfterMs) {
      const c = STAGE_COLUMNS[stage];
      const cutoff = new Date(now.getTime() - retryAfterMs);
      const ids = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "polls"
        WHERE ${c.done} IS NULL AND ${c.attempts} < ${POLL_DELIVERY_MAX_ATTEMPTS} AND ${dueCondition(stage, now)}
          AND (${c.claimed} IS NULL OR ${c.claimed} <= ${utc(cutoff)})
        ORDER BY ${c.attempts} ASC, "createdAt" ASC LIMIT ${limit}`;
      if (ids.length === 0) return [];
      const rows = await prisma.poll.findMany({ where: { id: { in: ids.map((r) => r.id) } } });
      const order = new Map(ids.map((r, i) => [r.id, i]));
      return rows.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)).map(toPoll);
    },
  };
}
