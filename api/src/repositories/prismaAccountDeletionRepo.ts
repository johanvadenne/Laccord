import { randomBytes } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { hasOtherActiveAdmin, lockGroupMembership } from "./groupMembershipLock";
import { FORMER_MEMBER_NAME, type AccountDeletionRepository, type RetiredResponsibility } from "../domain/accountDeletionService";

const ts = (d: Date) => Prisma.sql`(${d}::timestamptz AT TIME ZONE 'UTC')`;
const REMOVED_ADDRESS = "adresse supprimée";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Remplace, dans un texte, les occurrences du nom de la personne (mot entier : « Al » ne casse pas « Alice ») et de son adresse.
 * `names` : nom principal et noms choisis dans les groupes ; `email` : adresse (comparaison insensible a la casse).
 */
export function scrubText(text: string, names: string[], email: string): string {
  // Frontieres : « n@x.fr » ne doit jamais etre remplace a l'interieur de « ann@x.fr ».
  let out = text.replace(new RegExp(`(?<![\\p{L}\\p{N}._%+\\-])${escapeRegExp(email)}(?![\\p{L}\\p{N}_\\-])`, "giu"), REMOVED_ADDRESS);
  for (const name of names) {
    if (name.trim().length < 2) continue;
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(name)}(?![\\p{L}\\p{N}])`, "giu"), FORMER_MEMBER_NAME);
  }
  return out;
}

function scrubJson(value: unknown, names: string[], email: string): unknown {
  if (typeof value === "string") return scrubText(value, names, email);
  if (Array.isArray(value)) return value.map((v) => scrubJson(v, names, email));
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, scrubJson(v, names, email)]));
  }
  return value;
}

/**
 * Anonymisation EN PLACE d'un compte. La ligne « users » n'est JAMAIS supprimee : les cles etrangeres RESTRICT de la tranche 14 (contributions,
 * journaux, sanctions...) restent valables et les contributions s'affichent « Ancien membre » (R-04). Tout se passe dans UNE transaction,
 * serialisee avec l'annulation et la connexion par un verrou consultatif propre au compte.
 *
 * Effacement (inventaire) : adresse et nom ; sessions ; preferences d'affichage et de notification ; appareils connus ; demandes de changement
 * d'adresse ; exports (fichier et empreinte) ; epingles ; notifications de la personne ; demandes de connexion pour son adresse ; nom choisi dans
 * chaque groupe ; responsabilites et aides de taches ; inscriptions aux evenements a venir ; invitations exterieures non envoyees (adresses
 * chiffrees) et lien avec celles envoyees ; copies de son nom ou de son adresse dans les notifications des AUTRES et le journal de moderation ;
 * taches pg-boss (donnees et sortie) qui citent son adresse ou son nom.
 *
 * Conserve : contributions (sous « Ancien membre »), votes (deja non relies a l'identite : enveloppes et bulletins INTACTS), reponses aux
 * sondages nominatifs et inscriptions passees (rattachees a un compte desormais anonyme), historique de moderation.
 */
export function createPrismaAccountDeletionRepo(prisma: PrismaClient): AccountDeletionRepository {
  return {
    async requestIfNone(userId, now) {
      return prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"account-deletion:" + userId}, 0))`;
        const user = await tx.user.findUnique({ where: { id: userId }, select: { deletedAt: true, deletionRequestedAt: true } });
        if (!user || user.deletedAt !== null) return { result: "GONE" as const };
        if (user.deletionRequestedAt !== null) return { result: "ALREADY" as const, requestedAt: user.deletionRequestedAt };
        await tx.user.update({ where: { id: userId }, data: { deletionRequestedAt: now } });
        return { result: "REQUESTED" as const, requestedAt: now };
      });
    },

    async cancel(userId) {
      return prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"account-deletion:" + userId}, 0))`;
        const r = await tx.user.updateMany({ where: { id: userId, deletedAt: null, deletionRequestedAt: { not: null } }, data: { deletionRequestedAt: null } });
        return r.count === 1;
      });
    },

    async lastAdminGroups(userId, now) {
      const rows = await prisma.$queryRaw<Array<{ id: string; name: string }>>`
        SELECT g."id", g."name" FROM "memberships" m JOIN "groups" g ON g."id" = m."groupId"
        WHERE m."userId" = ${userId} AND m."role" = 'ADMINISTRATEUR' AND m."status" IN ('ACTIF', 'SUSPENDU')
          AND NOT EXISTS (SELECT 1 FROM "memberships" a WHERE a."groupId" = m."groupId" AND a."userId" <> m."userId" AND a."role" = 'ADMINISTRATEUR' AND a."status" = 'ACTIF'
            AND NOT EXISTS (SELECT 1 FROM "sanctions" s WHERE s."groupId" = a."groupId" AND s."userId" = a."userId" AND s."niveau" = 'SUSPENSION' AND s."expireAt" > ${ts(now)}))
          AND EXISTS (SELECT 1 FROM "memberships" o WHERE o."groupId" = m."groupId" AND o."userId" <> m."userId" AND o."status" = 'ACTIF')
        ORDER BY g."name"`;
      return rows.map((r) => ({ id: r.id, name: r.name }));
    },

    async listDue(cutoff, limit) {
      const rows = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "users" WHERE "deletionRequestedAt" IS NOT NULL AND "deletedAt" IS NULL AND "deletionRequestedAt" <= ${ts(cutoff)}
        ORDER BY "deletionRequestedAt" LIMIT ${limit}`;
      return rows.map((r) => r.id);
    },

    async listResponsibilities(userId): Promise<RetiredResponsibility[]> {
      const out: RetiredResponsibility[] = [];
      const taches = await prisma.$queryRaw<Array<{ tacheId: string; titre: string; sujetId: string; sujetTitle: string; groupId: string; createdBy: string }>>`
        SELECT t."id" AS "tacheId", t."titre", s."id" AS "sujetId", s."title" AS "sujetTitle", s."groupId", t."createdByUserId" AS "createdBy"
        FROM "tache_responsables" tr JOIN "taches" t ON t."id" = tr."tacheId" JOIN "sujets" s ON s."id" = t."sujetId"
        WHERE tr."userId" = ${userId}
        UNION
        SELECT t."id", t."titre", s."id", s."title", s."groupId", t."createdByUserId"
        FROM "tache_aides" ta JOIN "taches" t ON t."id" = ta."tacheId" JOIN "sujets" s ON s."id" = t."sujetId"
        WHERE ta."userId" = ${userId} AND ta."statut" = 'ACCEPTE'`;
      for (const t of taches) {
        const others = await prisma.tacheResponsable.findMany({ where: { tacheId: t.tacheId, userId: { not: userId } }, select: { userId: true } });
        const candidates = [...new Set([t.createdBy, ...others.map((o) => o.userId)])].filter((id) => id !== userId);
        // Seuls les membres actifs du groupe sont prevenus.
        const active = await prisma.membership.findMany({ where: { groupId: t.groupId, userId: { in: candidates }, status: "ACTIF" }, select: { userId: true } });
        out.push({ key: `tache:${t.tacheId}`, groupId: t.groupId, sujetId: t.sujetId, tacheTitre: t.titre, sujetTitle: t.sujetTitle, recipients: active.map((a) => a.userId) });
      }
      const responsables = await prisma.responsable.findMany({
        where: { userId, statut: { in: ["PROPOSE", "ACCEPTE"] } },
        select: { id: true, proposedByUserId: true, sujet: { select: { id: true, title: true, groupId: true } } },
      });
      for (const r of responsables) {
        const active = r.proposedByUserId === userId ? [] : await prisma.membership.findMany({ where: { groupId: r.sujet.groupId, userId: r.proposedByUserId, status: "ACTIF" }, select: { userId: true } });
        out.push({ key: `responsable:${r.id}`, groupId: r.sujet.groupId, sujetId: r.sujet.id, tacheTitre: null, sujetTitle: r.sujet.title, recipients: active.map((a) => a.userId) });
      }
      return out;
    },

    async memberGroupIds(userId) {
      return (await prisma.membership.findMany({ where: { userId, status: { in: ["ACTIF", "SUSPENDU"] } }, select: { groupId: true } })).map((m) => m.groupId);
    },

    async anonymize({ userId, cutoff, now }) {
      return prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"account-deletion:" + userId}, 0))`;
          const user = await tx.user.findUnique({ where: { id: userId }, select: { email: true, name: true, deletedAt: true, deletionRequestedAt: true } });
          if (!user || user.deletedAt !== null || user.deletionRequestedAt === null || user.deletionRequestedAt.getTime() > cutoff.getTime()) return false;
          const oldEmail = user.email;
          const memberships = await tx.membership.findMany({ where: { userId }, select: { id: true, groupId: true, role: true, status: true, displayName: true } });
          const groupIds = memberships.map((m) => m.groupId);
          const names = [...new Set([user.name, ...memberships.map((m) => m.displayName)].filter((n): n is string => typeof n === "string" && n.trim().length >= 2))];

          // Adresses saisies lors de changements d'adresse (toutes les demandes, consommees ou non) : a purger aussi de pg-boss.
          const requested = await tx.emailChangeRequest.findMany({ where: { userId }, select: { newEmail: true } });
          const addresses = [...new Set([oldEmail, ...requested.map((r) => r.newEmail)].map((a) => a.trim().toLowerCase()))];

          // 1. Le groupe ne reste jamais sans administrateur : (course avec un depart) le membre actif le plus ancien est designe.
          //    Verrou de groupe (le meme que le depart ou l'exclusion d'un administrateur) pris AVANT de compter les autres administrateurs, groupes
          //    tries par identifiant (ordre fixe : verrou du compte puis verrous de groupes, pas d'interblocage).
          const adminMemberships = memberships.filter((m) => m.role === "ADMINISTRATEUR" && (m.status === "ACTIF" || m.status === "SUSPENDU")).sort((a, b) => (a.groupId < b.groupId ? -1 : a.groupId > b.groupId ? 1 : 0));
          for (const m of adminMemberships) await lockGroupMembership(tx, m.groupId);
          for (const m of adminMemberships) {
            // « Autre administrateur » = actif ET sans suspension en cours (même notion que le départ et le changement de rôle).
            if (await hasOtherActiveAdmin(tx, m.groupId, m.id, now)) continue;
            // Héritier : le membre actif le plus ancien SANS suspension en cours ; à défaut (tous suspendus), le plus ancien actif.
            const candidates = await tx.membership.findMany({ where: { groupId: m.groupId, userId: { not: userId }, status: "ACTIF" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, userId: true } });
            const suspendedIds = new Set((await tx.sanction.findMany({ where: { groupId: m.groupId, userId: { in: candidates.map((c) => c.userId) }, niveau: "SUSPENSION", expireAt: { gt: now } }, select: { userId: true } })).map((s) => s.userId));
            const heir = candidates.find((c) => !suspendedIds.has(c.userId)) ?? candidates[0];
            if (!heir) continue;
            await tx.membership.update({ where: { id: heir.id }, data: { role: "ADMINISTRATEUR" } });
            await tx.moderationJournalEntry.create({ data: { groupId: m.groupId, type: "ADMINISTRATEUR_DESIGNE_AUTO", authorUserId: heir.userId, resumeJson: { motif: "Le dernier administrateur a supprimé son compte.", membershipId: heir.id }, createdAt: now } });
          }
          // 2. Adhesions « parties », nom par groupe efface.
          await tx.$executeRaw`UPDATE "memberships" SET "status" = 'PARTI', "role" = 'MEMBRE', "displayName" = NULL WHERE "userId" = ${userId}`;
          // 3. Responsabilites, aides et inscriptions de taches retirees. Les inscriptions aux evenements A VENIR ne sont PAS supprimees ici : elles le
          //    sont par la liberation des places (accountDeletionService, APRES cette transaction), qui retire la reponse ET fait avancer la liste
          //    d'attente sous le verrou de l'evenement. Si elle echoue, le filet periodique des evenements (membre devenu inactif : l'adhesion est
          //    « partie ») la reprend. Les supprimer ici empecherait toute promotion.
          await tx.$executeRaw`DELETE FROM "responsables" WHERE "userId" = ${userId}`;
          await tx.$executeRaw`DELETE FROM "tache_responsables" WHERE "userId" = ${userId}`;
          await tx.$executeRaw`DELETE FROM "tache_aides" WHERE "userId" = ${userId}`;
          await tx.$executeRaw`DELETE FROM "tache_benevoles_inscriptions" WHERE "userId" = ${userId}`;
          // 4. Donnees propres a la personne.
          await tx.$executeRaw`DELETE FROM "sessions" WHERE "userId" = ${userId}`;
          await tx.$executeRaw`DELETE FROM "user_preferences" WHERE "userId" = ${userId}`;
          await tx.$executeRaw`DELETE FROM "known_devices" WHERE "userId" = ${userId}`;
          await tx.$executeRaw`DELETE FROM "email_change_requests" WHERE "userId" = ${userId} OR lower("newEmail") = lower(${oldEmail})`;
          await tx.$executeRaw`DELETE FROM "data_exports" WHERE "userId" = ${userId}`;
          await tx.$executeRaw`DELETE FROM "notification_preferences" WHERE "userId" = ${userId}`;
          await tx.$executeRaw`DELETE FROM "group_notification_preferences" WHERE "userId" = ${userId}`;
          await tx.$executeRaw`DELETE FROM "group_pins" WHERE "userId" = ${userId}`;
          await tx.$executeRaw`DELETE FROM "notifications" WHERE "userId" = ${userId}`;
          await tx.$executeRaw`DELETE FROM "auth_requests" WHERE "email" = ${oldEmail.trim().toLowerCase()}`;
          // 5. Invitations exterieures creees par la personne : lien d'expediteur coupe ; celles qui n'ont jamais ete envoyees perdent leurs donnees.
          await tx.$executeRaw`
            UPDATE "external_invitations" SET "revokedAt" = COALESCE("revokedAt", ${ts(now)}), "deletedAt" = ${ts(now)}, "emailEnc" = NULL, "emailHash" = NULL, "emailCanonHash" = NULL,
              "emailDomainHash" = NULL, "displayName" = NULL, "personRef" = NULL, "tokenEnc" = NULL
            WHERE "invitedByUserId" = ${userId} AND "mailSentAt" IS NULL AND "deletedAt" IS NULL`;
          await tx.$executeRaw`UPDATE "external_invitations" SET "invitedByUserId" = NULL WHERE "invitedByUserId" = ${userId}`;
          // 6. Copies du nom ou de l'adresse dans les donnees des AUTRES : titres de notifications et journal de moderation.
          if (groupIds.length > 0) {
            const needles = [...names, oldEmail];
            const notes = await tx.$queryRaw<Array<{ id: string; titre: string }>>`
              SELECT "id", "titre" FROM "notifications" WHERE "groupId" = ANY(${groupIds}::text[])
                AND EXISTS (SELECT 1 FROM unnest(${needles}::text[]) n WHERE position(lower(n) in lower("titre")) > 0)`;
            for (const n of notes) await tx.$executeRaw`UPDATE "notifications" SET "titre" = ${scrubText(n.titre, names, oldEmail)} WHERE "id" = ${n.id}`;
            const journal = await tx.$queryRaw<Array<{ id: string; resume: string }>>`
              SELECT "id", "resumeJson"::text AS "resume" FROM "moderation_journal_entries" WHERE "groupId" = ANY(${groupIds}::text[])
                AND EXISTS (SELECT 1 FROM unnest(${needles}::text[]) n WHERE position(lower(n) in lower("resumeJson"::text)) > 0)`;
            for (const j of journal) {
              const cleaned = JSON.stringify(scrubJson(JSON.parse(j.resume), names, oldEmail));
              await tx.$executeRaw`UPDATE "moderation_journal_entries" SET "resumeJson" = ${cleaned}::jsonb WHERE "id" = ${j.id}`;
            }
          }
          // 6 bis. Textes de moderation qui citent le nom (motif d'une sanction et sa contestation, commentaire d'un signalement) : memes regles que
          //        le journal (mot entier), limites aux lignes des groupes de ce compte.
          if (groupIds.length > 0) {
            const needles = [...names, oldEmail];
            const sanctions = await tx.$queryRaw<Array<{ id: string; motif: string; c: string | null; r: string | null }>>`
              SELECT "id", "motif", "contestationCommentaire" AS c, "contestationReponse" AS r FROM "sanctions" WHERE "groupId" = ANY(${groupIds}::text[])
                AND EXISTS (SELECT 1 FROM unnest(${needles}::text[]) n WHERE position(lower(n) in lower("motif" || ' ' || coalesce("contestationCommentaire", '') || ' ' || coalesce("contestationReponse", ''))) > 0)`;
            for (const x of sanctions) {
              await tx.$executeRaw`UPDATE "sanctions" SET "motif" = ${scrubText(x.motif, names, oldEmail)}, "contestationCommentaire" = ${x.c === null ? null : scrubText(x.c, names, oldEmail)}, "contestationReponse" = ${x.r === null ? null : scrubText(x.r, names, oldEmail)} WHERE "id" = ${x.id}`;
            }
            const reports = await tx.$queryRaw<Array<{ id: string; commentaire: string }>>`
              SELECT "id", "commentaire" FROM "signalements" WHERE "groupId" = ANY(${groupIds}::text[]) AND "commentaire" IS NOT NULL
                AND EXISTS (SELECT 1 FROM unnest(${needles}::text[]) n WHERE position(lower(n) in lower("commentaire")) > 0)`;
            for (const x of reports) await tx.$executeRaw`UPDATE "signalements" SET "commentaire" = ${scrubText(x.commentaire, names, oldEmail)} WHERE "id" = ${x.id}`;
          }
          // 7. pg-boss : les taches ADRESSEES a l'une de ses adresses (ancienne ou saisie dans un changement d'adresse) sont supprimees. Les e-mails de
          //    notification en attente pour les AUTRES membres de ses groupes (adresses exactes) voient le nom remplace, mot entier ; aucune autre tache
          //    n'est modifiee.
          const hasBoss = (await tx.$queryRaw<Array<{ exists: boolean }>>`SELECT to_regclass('pgboss.job') IS NOT NULL AS "exists"`)[0]?.exists === true;
          if (hasBoss) {
            const peers =
              groupIds.length === 0
                ? []
                : (await tx.$queryRaw<Array<{ email: string }>>`SELECT DISTINCT lower(u."email") AS email FROM "users" u JOIN "memberships" m ON m."userId" = u."id" WHERE m."groupId" = ANY(${groupIds}::text[]) AND u."id" <> ${userId} AND u."deletedAt" IS NULL`).map((r) => r.email);
            for (const table of ["job", "archive"] as const) {
              const t = Prisma.raw(`pgboss."${table}"`);
              await tx.$executeRaw`DELETE FROM ${t} WHERE lower(data->>'to') = ANY(${addresses}::text[])`;
              if (names.length > 0 && peers.length > 0) {
                const rows = await tx.$queryRaw<Array<{ id: string; data: string | null }>>`
                  SELECT id::text AS id, data::text AS data FROM ${t}
                  WHERE lower(data->>'to') = ANY(${peers}::text[]) AND EXISTS (SELECT 1 FROM unnest(${names}::text[]) n WHERE position(lower(n) in lower(coalesce(data::text, ''))) > 0)`;
                for (const r of rows) {
                  if (r.data === null) continue;
                  const data = JSON.stringify(scrubJson(JSON.parse(r.data), names, oldEmail));
                  await tx.$executeRaw`UPDATE ${t} SET data = ${data}::jsonb WHERE id = ${r.id}::uuid`;
                }
              }
            }
          }
          // 8. La ligne utilisateur : adresse remplacee par un identifiant aleatoire NON reversible (jamais derive de l'ancienne), nom neutre.
          const placeholder = `supprime-${randomBytes(16).toString("hex")}@compte-supprime.invalid`;
          await tx.user.update({ where: { id: userId }, data: { email: placeholder, name: FORMER_MEMBER_NAME, deletedAt: now, legacyCookiesUntil: now } });
          return true;
        },
        { maxWait: 10_000, timeout: 60_000 },
      );
    },
  };
}
