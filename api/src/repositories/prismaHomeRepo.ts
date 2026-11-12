import { Prisma, type PrismaClient } from "@prisma/client";
import type { AnnouncementLevel } from "../domain/types";
import type { HomeActionFacts, HomeRepository } from "../domain/repositories";
import type { HomeFacts } from "../domain/homeLifecycle";

/**
 * Lecture agrégée de l'écran d'accueil (tranche 8) : un nombre CONSTANT de
 * requêtes quel que soit le nombre de groupes de l'utilisateur (pas de N+1).
 * Chaque requête est bornée à l'utilisateur courant — un groupe dont il n'est
 * pas membre, ou le compteur d'un autre utilisateur, ne peut pas en sortir.
 */
/** Sondages non répondus retenus par groupe sur l'accueil. */
const POLL_HOME_PER_GROUP = 20;

export function createPrismaHomeRepo(prisma: PrismaClient): HomeRepository {
  /** Sujets du projet en cours d'un groupe où l'utilisateur est membre Actif. */
  function visibleToActiveMember(userId: string): Prisma.SujetWhereInput {
    return {
      project: { status: "EN_COURS", group: { memberships: { some: { userId, status: "ACTIF" } } } },
    };
  }

  /**
   * Les trois requêtes des actions attendues, NON exécutées (PrismaPromise
   * paresseuses) : l appelant les place dans un `$transaction([...])` qui les
   * exécute en série sur une seule connexion (pas de rafale parallèle sur le
   * pool Prisma d un petit serveur).
   */
  function actionQueries(userId: string, now: Date, groupId?: string) {
    const scope: Prisma.SujetWhereInput = { ...visibleToActiveMember(userId), ...(groupId ? { groupId } : {}) };
    return [
      prisma.sujet.findMany({
        where: {
          ...scope,
          status: "VOTE_INTERET",
          OR: [{ voteInteretDeadlineAt: null }, { voteInteretDeadlineAt: { gt: now } }],
          votesInteret: { none: { userId } },
        },
        select: { id: true, groupId: true, projectId: true, title: true, voteInteretDeadlineAt: true },
      }),
      prisma.sujet.findMany({
        where: {
          ...scope,
          status: "VOTE_FINAL",
          OR: [{ voteFinalDeadline: null }, { voteFinalDeadline: { gt: now } }],
          voteFinalParticipations: { none: { userId } },
        },
        select: { id: true, groupId: true, projectId: true, title: true, voteFinalDeadline: true },
      }),
      prisma.responsable.findMany({
        where: { userId, statut: "PROPOSE", sujet: { ...scope, status: { in: ["VALIDE", "REALISATION"] } } },
        select: { sujet: { select: { id: true, groupId: true, projectId: true, title: true } } },
      }),
      // Tranche 9 (R-1042) : annonces en cours avec confirmation de lecture non confirmée (hors auteur,
      // hors projet clos), pour les groupes où l'utilisateur est membre Actif. Bornée par `take`.
      prisma.announcement.findMany({
        where: {
          readConfirmationRequired: true,
          retireeAt: null,
          publishAt: { lte: now },
          createdByUserId: { not: userId },
          AND: [{ OR: [{ endsAt: null }, { endsAt: { gt: now } }] }, { OR: [{ projectId: null }, { project: { status: "EN_COURS" } }] }],
          group: { memberships: { some: { userId, status: "ACTIF" } } },
          confirmations: { none: { userId } },
          ...(groupId ? { groupId } : {}),
        },
        select: { id: true, groupId: true, projectId: true, titre: true, niveau: true },
        // Le niveau d'abord (l'ordre de l'enum est INFORMATION < IMPORTANT < URGENT) : l'Urgent n'est jamais coupé par
        // la troncature à 100, même s'il est plus ancien que 100 annonces moins importantes.
        orderBy: [{ niveau: "desc" }, { publishAt: "desc" }, { id: "asc" }],
        take: 100,
      }),
      // Tranche 10 (R-1058) : événements publiés avec date limite de réponse à venir, que l'utilisateur (hors organisateur)
      // n'a pas encore répondu, dans un groupe où il est membre Actif et hors projet clos. Bornée par `take`.
      prisma.event.findMany({
        where: {
          status: "PUBLIE",
          inscriptionActive: true,
          repondreAvant: { gt: now },
          startsAt: { gt: now },
          organizerUserId: { not: userId },
          OR: [{ projectId: null }, { project: { status: "EN_COURS" } }],
          group: { memberships: { some: { userId, status: "ACTIF" } } },
          responses: { none: { userId } },
          ...(groupId ? { groupId } : {}),
        },
        select: { id: true, groupId: true, projectId: true, titre: true, repondreAvant: true },
        orderBy: [{ repondreAvant: "asc" }, { id: "asc" }],
        take: 100,
      }),
      // Propositions d'événement en attente, par groupe où l'utilisateur est administrateur ou modérateur Actif.
      prisma.$queryRaw<Array<{ groupId: string; count: number }>>`
        SELECT e."groupId" AS "groupId", COUNT(*)::int AS "count" FROM "events" e
        WHERE e."status" = 'PROPOSE'
          AND EXISTS (
            SELECT 1 FROM "memberships" m
            WHERE m."groupId" = e."groupId" AND m."userId" = ${userId}
              AND m."status" = 'ACTIF' AND m."role" IN ('ADMINISTRATEUR', 'MODERATEUR')
          )
          ${groupId ? Prisma.sql`AND e."groupId" = ${groupId}` : Prisma.empty}
        GROUP BY e."groupId"`,
      // Tranche 11 (R-1097) : sondages en cours que l'utilisateur (hors auteur) n'a pas répondus, dans un groupe où il est membre Actif
      // NON suspendu, hors projet clos. La réponse n'est jamais lue : seule la PARTICIPATION compte. Plafond de 20 PAR GROUPE
      // (et non global : un groupe très actif ne masque pas les sondages des autres), les plus proches de leur fin d'abord.
      prisma.$queryRaw<Array<{ id: string; groupId: string; projectId: string | null; question: string; endsAt: Date; closedAt: Date | null }>>`
        SELECT r."id", r."groupId", r."projectId", r."question", r."endsAt", r."closedAt" FROM (
          SELECT p."id", p."groupId", p."projectId", p."question", p."endsAt", p."closedAt",
                 ROW_NUMBER() OVER (PARTITION BY p."groupId" ORDER BY p."endsAt" ASC, p."id" ASC) AS "rank"
          FROM "polls" p
          WHERE p."createdByUserId" <> ${userId}
            AND p."endsAt" > (${now}::timestamptz AT TIME ZONE 'UTC')
            AND (p."closedAt" IS NULL OR p."closedAt" > (${now}::timestamptz AT TIME ZONE 'UTC'))
            AND (p."projectId" IS NULL OR EXISTS (SELECT 1 FROM "projects" pr WHERE pr."id" = p."projectId" AND pr."status" = 'EN_COURS'))
            AND EXISTS (SELECT 1 FROM "memberships" m WHERE m."groupId" = p."groupId" AND m."userId" = ${userId} AND m."status" = 'ACTIF')
            AND NOT EXISTS (
              SELECT 1 FROM "sanctions" sa
              WHERE sa."groupId" = p."groupId" AND sa."userId" = ${userId} AND sa."niveau" = 'SUSPENSION'
                AND sa."expireAt" > (${now}::timestamptz AT TIME ZONE 'UTC'))
            AND NOT EXISTS (SELECT 1 FROM "poll_participations" pp WHERE pp."pollId" = p."id" AND pp."userId" = ${userId})
            ${groupId ? Prisma.sql`AND p."groupId" = ${groupId}` : Prisma.empty}
        ) r
        WHERE r."rank" <= ${POLL_HOME_PER_GROUP}
        ORDER BY r."endsAt" ASC, r."id" ASC`,
    ] as const;
  }

  type SujetRef = { id: string; groupId: string; projectId: string; title: string };
  type ActionQueryResults = [
    Array<SujetRef & { voteInteretDeadlineAt: Date | null }>,
    Array<SujetRef & { voteFinalDeadline: Date | null }>,
    Array<{ sujet: SujetRef }>,
    Array<{ id: string; groupId: string; projectId: string | null; titre: string; niveau: AnnouncementLevel }>,
    Array<{ id: string; groupId: string; projectId: string | null; titre: string; repondreAvant: Date | null }>,
    Array<{ groupId: string; count: number }>,
    Array<{ id: string; groupId: string; projectId: string | null; question: string; endsAt: Date; closedAt: Date | null }>,
  ];

  function toActionFacts([voteInteret, voteFinal, responsabilites, annonces, evenements, propositions, sondages]: ActionQueryResults): HomeActionFacts {
    return {
      openVoteInteret: voteInteret.map((s) => ({
        groupId: s.groupId,
        sujetId: s.id,
        projectId: s.projectId,
        title: s.title,
        deadline: s.voteInteretDeadlineAt,
      })),
      openVoteFinal: voteFinal.map((s) => ({
        groupId: s.groupId,
        sujetId: s.id,
        projectId: s.projectId,
        title: s.title,
        deadline: s.voteFinalDeadline,
      })),
      pendingResponsabilites: responsabilites.map((r) => ({
        groupId: r.sujet.groupId,
        sujetId: r.sujet.id,
        projectId: r.sujet.projectId,
        title: r.sujet.title,
      })),
      pendingAnnouncements: annonces.map((a) => ({
        groupId: a.groupId,
        announcementId: a.id,
        projectId: a.projectId,
        titre: a.titre,
        niveau: a.niveau,
      })),
      pendingEventResponses: evenements.flatMap((e) =>
        e.repondreAvant ? [{ groupId: e.groupId, eventId: e.id, projectId: e.projectId, titre: e.titre, deadline: e.repondreAvant }] : [],
      ),
      pendingEventProposals: propositions.map((p) => ({ groupId: p.groupId, count: p.count })),
      pendingPolls: sondages.map((p) => ({
        groupId: p.groupId,
        pollId: p.id,
        projectId: p.projectId,
        question: p.question,
        deadline: p.closedAt && p.closedAt.getTime() < p.endsAt.getTime() ? p.closedAt : p.endsAt,
      })),
    };
  }

    return {
    async loadHomeFacts(userId, now): Promise<HomeFacts> {
      // UNE transaction batch : les 9 lectures partent en série sur une seule
      // connexion (BEGIN + 10 SELECT + COMMIT = 12 requêtes, constant quel que
      // soit le nombre de groupes) au lieu d une rafale parallèle qui sature
      // le pool Prisma d un petit serveur.
      const [memberships, suspensions, pins, unread, latest, voteInteret, voteFinal, responsabilites, annonces, evenements, propositions, sondages, pendingRequests] =
        await prisma.$transaction([
          prisma.membership.findMany({ where: { userId }, include: { group: true }, orderBy: { createdAt: "asc" } }),
          prisma.sanction.findMany({
            where: { userId, niveau: "SUSPENSION", expireAt: { gt: now } },
            select: { groupId: true },
            distinct: ["groupId"],
          }),
          prisma.groupPin.findMany({ where: { userId }, select: { groupId: true, position: true } }),
          prisma.$queryRaw<Array<{ groupId: string; count: number }>>`
            SELECT "groupId", COUNT(*)::int AS "count" FROM "notifications"
            WHERE "userId" = ${userId} AND "luAt" IS NULL GROUP BY "groupId"`,
          // Dernière notification PAR GROUPE : on part des groupes de l utilisateur et on lit
          // la plus récente via l index (userId, groupId, createdAt DESC), LIMIT 1 par groupe.
          prisma.$queryRaw<Array<{ groupId: string; titre: string; createdAt: Date }>>`
            SELECT m."groupId" AS "groupId", n."titre" AS "titre", n."createdAt" AS "createdAt"
            FROM "memberships" m
            LEFT JOIN LATERAL (
              SELECT "titre", "createdAt"
              FROM "notifications"
              WHERE "userId" = m."userId" AND "groupId" = m."groupId"
              ORDER BY "createdAt" DESC
              LIMIT 1
            ) n ON TRUE
            WHERE m."userId" = ${userId} AND n."createdAt" IS NOT NULL`,
          ...actionQueries(userId, now),
          prisma.$queryRaw<Array<{ groupId: string; count: number }>>`
            SELECT m."groupId" AS "groupId", COUNT(*)::int AS "count" FROM "memberships" m
            WHERE m."status" = 'EN_ATTENTE'
              AND EXISTS (
                SELECT 1 FROM "memberships" a
                WHERE a."groupId" = m."groupId" AND a."userId" = ${userId}
                  AND a."role" = 'ADMINISTRATEUR' AND a."status" = 'ACTIF'
              )
            GROUP BY m."groupId"`,
        ]);
      const actions = toActionFacts([voteInteret, voteFinal, responsabilites, annonces, evenements, propositions, sondages]);

      return {
        memberships: memberships.map((m) => ({
          membershipId: m.id,
          groupId: m.groupId,
          groupName: m.group.name,
          groupType: m.group.type,
          role: m.role,
          status: m.status,
          createdAt: m.createdAt,
          refuseAt: m.refuseAt,
          refusVuAt: m.refusVuAt,
        })),
        suspendedGroupIds: suspensions.map((s) => s.groupId),
        pins,
        unreadByGroup: unread.map((u) => ({ groupId: u.groupId, count: u.count })),
        latestNotificationByGroup: latest,
        ...actions,
        pendingRequestsByGroup: pendingRequests.map((p) => ({ groupId: p.groupId, count: p.count })),
      };
    },

    async loadGroupActionFacts(userId, groupId, now) {
      const [voteInteret, voteFinal, responsabilites, annonces, evenements, propositions, sondages] = await prisma.$transaction([...actionQueries(userId, now, groupId)]);
      return toActionFacts([voteInteret, voteFinal, responsabilites, annonces, evenements, propositions, sondages]);
    },

    async loadProjectNames(projectIds) {
      const unique = [...new Set(projectIds)];
      if (unique.length === 0) return new Map();
      const rows = await prisma.project.findMany({ where: { id: { in: unique } }, select: { id: true, name: true } });
      return new Map(rows.map((r) => [r.id, r.name]));
    },
  };
}
