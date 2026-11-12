import { Prisma, type PrismaClient } from "@prisma/client";
import { createKeyedQueue, SeatLockBusyError } from "../lib/keyedQueue";
import { EVENT_DEFAULT_DURATION_MS } from "../domain/eventLifecycle";
import type {
  EventListFilter,
  EventPatch,
  EventRepository,
  EventResponseWrite,
  EventSeatTotals,
  EventSeatTx,
  NewEventData,
  EventQuota,
} from "../domain/repositories";
import type { CalendarEvent, CalendarEventResponse, EventNoticeDetail, EventStoredStatus } from "../domain/types";

/**
 * Événements (tranche 10). Les transitions sont des UPDATE conditionnels (optimistes). Les réponses et la liste
 * d'attente s'écrivent sous un verrou consultatif par événement (`pg_advisory_xact_lock`) : lecture des réponses,
 * décision du domaine et écriture forment une seule transaction, donc jamais plus de `placesMax` personnes inscrites,
 * même sous réponses concurrentes. Aucune requête n'est construite par concaténation.
 */

type Db = Prisma.TransactionClient;

/**
 * Instant UTC pour une requête brute. Les colonnes sont des `timestamp` SANS fuseau (UTC) : sans conversion explicite, un
 * paramètre `timestamptz` serait comparé selon le fuseau de la SESSION Postgres (décalage d'une ou deux heures).
 */
const utc = (d: Date) => Prisma.sql`(${d}::timestamptz AT TIME ZONE 'UTC')`;

/** Le détail d'avis est du JSON libre en base : on ne garde que ce qui a la forme attendue. */
export function parseNoticeDetail(value: Prisma.JsonValue | null): EventNoticeDetail | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const detail: EventNoticeDetail = {};
  const changes = value["changes"];
  if (Array.isArray(changes)) detail.changes = changes.filter((c): c is string => typeof c === "string");
  if (value["fromProposal"] === true) detail.fromProposal = true;
  const actor = value["actorUserId"];
  if (typeof actor === "string") detail.actorUserId = actor;
  const baseline = value["baseline"];
  if (typeof baseline === "object" && baseline !== null && !Array.isArray(baseline)) {
    const { startsAt, endsAt, lieu } = baseline;
    if (typeof startsAt === "string" && (endsAt === null || typeof endsAt === "string") && (lieu === null || typeof lieu === "string")) {
      detail.baseline = { startsAt, endsAt, lieu };
    }
  }
  return detail;
}

function toEvent(row: Prisma.EventGetPayload<object>): CalendarEvent {
  return { ...row, noticeDetail: parseNoticeDetail(row.noticeDetail) };
}

function toData(patch: EventPatch, now: Date): Prisma.EventUncheckedUpdateManyInput {
  const { notice, rappelAt, noticeDueAt, noticeBudget, ...plain } = patch;
  const data: Prisma.EventUncheckedUpdateManyInput = { ...plain, updatedAt: now };
  if (rappelAt !== undefined) {
    data.rappelAt = rappelAt;
    data.rappelEnvoyeAt = null;
    data.rappelClaimedAt = null;
  }
  // Révision du CONTENU visible (SEQUENCE du .ics) : tout champ affiché ou exporté, et l'annulation.
  const visibleKeys = ["titre", "description", "categorie", "startsAt", "endsAt", "lieu"] as const;
  if (visibleKeys.some((key) => plain[key] !== undefined) || plain.status === "ANNULE") data.contentRevision = { increment: 1 };
  if (notice) {
    data.noticeRevision = { increment: 1 };
    data.noticeKind = notice.kind;
    data.noticeDetail = notice.detail === null ? Prisma.JsonNull : { ...notice.detail };
    // Une diffusion en cours pour la révision précédente ne bloque pas la nouvelle.
    data.noticeClaimedAt = null;
    data.noticeAttempts = 0;
    data.noticeDueAt = noticeDueAt ?? null;
  }
  if (noticeBudget) {
    data.noticeBudgetSince = noticeBudget.since;
    data.noticeBudgetCount = noticeBudget.count;
  }
  return data;
}

async function updateIfStatus(db: Db, id: string, allowed: EventStoredStatus[], patch: EventPatch, now: Date): Promise<CalendarEvent | null> {
  const result = await db.event.updateMany({ where: { id, status: { in: allowed } }, data: toData(patch, now) });
  if (result.count !== 1) return null;
  const row = await db.event.findUnique({ where: { id } });
  return row ? toEvent(row) : null;
}

/** Insère un événement (dans une transaction ou non). */
async function insertEvent(db: Db | PrismaClient, data: NewEventData): Promise<CalendarEvent> {
  const row = await db.event.create({
    data: {
      groupId: data.groupId,
      projectId: data.projectId,
      organizerUserId: data.organizerUserId,
      createdByUserId: data.createdByUserId,
      titre: data.titre,
      description: data.description,
      categorie: data.categorie,
      startsAt: data.startsAt,
      endsAt: data.endsAt,
      lieu: data.lieu,
      inscriptionActive: data.inscriptionActive,
      placesMax: data.placesMax,
      repondreAvant: data.repondreAvant,
      listeAttenteActive: data.listeAttenteActive,
      visibiliteParticipants: data.visibiliteParticipants,
      personnesMax: data.personnesMax,
      status: data.status,
      noticeKind: data.status === "PROPOSE" ? "PROPOSE" : "PUBLIE",
      noticeRevision: 1,
      noticedRevision: 0,
      rappelAt: data.status === "PUBLIE" ? data.rappelAt : null,
      sourcePollId: data.sourcePollId ?? null,
      createdAt: data.now,
      updatedAt: data.now,
    },
  });
  return toEvent(row);
}

function toResponse(row: Prisma.EventResponseGetPayload<object>): CalendarEventResponse {
  return row;
}

/**
 * Réponses d'un événement, SANS celles des personnes qui ne sont plus membres ACTIFS du groupe (parti, exclu, jamais
 * membre) : leurs places ne comptent pas et ne bloquent pas la liste d'attente. (Une suspension est traitée à
 * l'application de la sanction : les réponses sont alors supprimées, voir `EventService.releaseSeatsOf`.)
 */
async function activeResponses(db: Db | PrismaClient, eventId: string): Promise<CalendarEventResponse[]> {
  const rows = await db.$queryRaw<Array<Prisma.EventResponseGetPayload<object>>>`
    SELECT r.* FROM "event_responses" r
    JOIN "events" e ON e."id" = r."eventId"
    JOIN "memberships" m ON m."userId" = r."userId" AND m."groupId" = e."groupId" AND m."status" = 'ACTIF'
    WHERE r."eventId" = ${eventId}
    ORDER BY r."respondedAt" ASC, r."userId" ASC`;
  return rows.map(toResponse);
}

/** Au-delà de ce nombre d'échecs, le balayage n'insiste plus (la ligne reste en base, journalisée). */
export const NOTICE_MAX_ATTEMPTS = 8;
export const PROMOTION_MAX_ATTEMPTS = 8;

/** Codes Prisma d'attente épuisée : transaction expirée (P2028) ou pas de connexion libre dans le pool (P2024). */
function isBusyError(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && (err.code === "P2028" || err.code === "P2024");
}

/** Au plus 4 s pour obtenir le verrou (le temps d'une rafale raisonnable), puis 503 + Retry-After plutôt qu'une requête suspendue. */
const SEAT_LOCK_WAIT_MS = 4_000;
const SEAT_LOCK_TX_MS = 5_000;
/** Requêtes en file par événement et par processus au-delà desquelles on refuse tout de suite. */
const SEAT_LOCK_MAX_QUEUE = 200;

/** Plafonds par auteur contrôlés ET écrits sous verrou consultatif (atomique). */
async function createUnderQuota(tx: Db, data: NewEventData, quota: EventQuota): Promise<{ created: CalendarEvent } | { exceeded: "HOURLY" | "OPEN_PROPOSALS" }> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`event-create:author:${data.createdByUserId}`}, 0))`;
  const recent = await tx.event.count({ where: { createdByUserId: data.createdByUserId, createdAt: { gt: quota.since } } });
  if (recent >= quota.max) return { exceeded: "HOURLY" };
  if (quota.maxOpenProposals !== undefined) {
    const open = await tx.event.count({ where: { createdByUserId: data.createdByUserId, status: "PROPOSE" } });
    if (open >= quota.maxOpenProposals) return { exceeded: "OPEN_PROPOSALS" };
  }
  return { created: await insertEvent(tx, data) };
}

export function createPrismaEventRepo(prisma: PrismaClient): EventRepository {
  const seatQueue = createKeyedQueue({ maxDepth: SEAT_LOCK_MAX_QUEUE });
  /** Pas encore terminé : fin postérieure à `now`, ou sans fin et commencé depuis moins de la durée par défaut. */
  function upcomingWhere(now: Date): Prisma.EventWhereInput {
    return { OR: [{ endsAt: { gt: now } }, { endsAt: null, startsAt: { gt: new Date(now.getTime() - EVENT_DEFAULT_DURATION_MS) } }] };
  }

  function pastWhere(now: Date): Prisma.EventWhereInput {
    return { OR: [{ endsAt: { lte: now } }, { endsAt: null, startsAt: { lte: new Date(now.getTime() - EVENT_DEFAULT_DURATION_MS) } }] };
  }

  function listWhere(filter: EventListFilter): Prisma.EventWhereInput {
    const { groupId, section, month, projectId, categorie, viewer, now } = filter;
    const and: Prisma.EventWhereInput[] = [];
    if (section === "A_VENIR") and.push({ status: { in: ["PUBLIE", "ANNULE"] } }, upcomingWhere(now));
    else if (section === "PASSES") and.push({ status: { in: ["PUBLIE", "ANNULE"] } }, pastWhere(now));
    else if (section === "MOIS") {
      and.push({ status: { in: ["PUBLIE", "ANNULE"] } });
      // Chevauchement du mois : début avant la fin du mois ET fin (ou début + durée par défaut) après son début.
      if (month) {
        and.push({
          startsAt: { lt: month.to },
          OR: [{ endsAt: { gt: month.from } }, { endsAt: null, startsAt: { gt: new Date(month.from.getTime() - EVENT_DEFAULT_DURATION_MS) } }],
        });
      }
    } else {
      and.push({ status: { in: ["PROPOSE", "REFUSE"] } });
      if (!viewer.isManager) and.push({ createdByUserId: viewer.userId });
    }
    return { groupId, ...(projectId ? { projectId } : {}), ...(categorie ? { categorie } : {}), AND: and };
  }

  function seatTx(db: Db, eventId: string): EventSeatTx {
    return {
      async findEvent() {
        const row = await db.event.findUnique({ where: { id: eventId } });
        return row ? toEvent(row) : null;
      },
      listResponses: () => activeResponses(db, eventId),
      async upsertResponse(write: EventResponseWrite) {
        // Une réponse écrite par la personne elle-même efface la marque de promotion : plus rien à notifier pour l'ancienne promotion.
        const promotion = write.promotedAt ? { promuAt: write.promotedAt, promuNotifieAt: null, promuAttempts: 0 } : { promuAt: null, promuNotifieAt: null, promuAttempts: 0 };
        const row = await db.eventResponse.upsert({
          where: { eventId_userId: { eventId, userId: write.userId } },
          create: { eventId, userId: write.userId, reponse: write.reponse, personnes: write.personnes, respondedAt: write.respondedAt, ...promotion },
          update: { reponse: write.reponse, personnes: write.personnes, respondedAt: write.respondedAt, ...promotion },
        });
        return toResponse(row);
      },
      async deleteResponse(userId: string) {
        const row = await db.eventResponse.findUnique({ where: { eventId_userId: { eventId, userId } } });
        if (!row) return null;
        await db.eventResponse.deleteMany({ where: { eventId, userId } });
        return toResponse(row);
      },
      updateIfStatus: (allowed, patch, now) => updateIfStatus(db, eventId, allowed, patch, now),
    };
  }

  return {
    async create(data: NewEventData) {
      return insertEvent(prisma, data);
    },
    async createWithinQuota(data: NewEventData, quota: EventQuota) {
      try {
        return await prisma.$transaction(
          async (tx) => {
            // Passerelle sondage -> evenement : l'evenement deja cree pour ce sondage est renvoye avant tout plafond.
            if (data.sourcePollId) {
              const existing = await tx.event.findUnique({ where: { sourcePollId: data.sourcePollId } });
              if (existing) return { created: toEvent(existing) };
            }
            return await createUnderQuota(tx, data, quota);
          },
          { maxWait: 10_000, timeout: 10_000 },
        );
      } catch (err: unknown) {
        // Cle d'idempotence prise entre-temps par un appel parallele (autre auteur) : l'evenement existant est renvoye.
        if (data.sourcePollId && typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002") {
          const row = await prisma.event.findUnique({ where: { sourcePollId: data.sourcePollId } });
          if (row) return { created: toEvent(row) };
        }
        throw err;
      }
    },

    async findById(id) {
      const row = await prisma.event.findUnique({ where: { id } });
      return row ? toEvent(row) : null;
    },

    updateIfStatus: (id, allowed, patch, now) => updateIfStatus(prisma, id, allowed, patch, now),

    async listUpcomingEventIdsWithResponseOf(groupId, userId, now) {
      const rows = await prisma.event.findMany({
        where: { groupId, status: "PUBLIE", responses: { some: { userId } }, AND: [upcomingWhere(now)] },
        select: { id: true },
        orderBy: { startsAt: "asc" },
      });
      return rows.map((r) => r.id);
    },

    async listInactiveResponders(now, limit) {
      const since = new Date(now.getTime() - EVENT_DEFAULT_DURATION_MS);
      return prisma.$queryRaw<Array<{ eventId: string; groupId: string; userId: string }>>`
        SELECT r."eventId" AS "eventId", e."groupId" AS "groupId", r."userId" AS "userId"
        FROM "event_responses" r
        JOIN "events" e ON e."id" = r."eventId"
        WHERE e."status" = 'PUBLIE'
          AND (e."endsAt" > ${utc(now)} OR (e."endsAt" IS NULL AND e."startsAt" > ${utc(since)}))
          AND NOT EXISTS (
            SELECT 1 FROM "memberships" m WHERE m."userId" = r."userId" AND m."groupId" = e."groupId" AND m."status" = 'ACTIF'
          )
        ORDER BY e."startsAt" ASC
        LIMIT ${limit}`;
    },

    async deleteProposalIfPending(id) {
      const result = await prisma.event.deleteMany({ where: { id, status: "PROPOSE" } });
      return result.count === 1;
    },

    async withSeatLock(eventId, fn) {
      // File en mémoire PAR ÉVÉNEMENT : les requêtes en attente ne tiennent aucune connexion du pool (DB-M2).
      return seatQueue.run(eventId, async () => {
        try {
          return await prisma.$transaction(
            async (tx) => {
              // Clé de verrou propre aux places d'un événement (la graine 0 évite toute collision avec les autres verrous).
              await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`event-seats:${eventId}`}, 0))`;
              return fn(seatTx(tx, eventId));
            },
            { maxWait: SEAT_LOCK_WAIT_MS, timeout: SEAT_LOCK_TX_MS },
          );
        } catch (err: unknown) {
          if (isBusyError(err)) throw new SeatLockBusyError();
          throw err;
        }
      });
    },

    async list(filter) {
      const where = listWhere(filter);
      const orderBy: Prisma.EventOrderByWithRelationInput[] =
        filter.section === "PASSES"
          ? [{ startsAt: "desc" }, { id: "desc" }]
          : filter.section === "PROPOSITIONS"
            ? [{ createdAt: "desc" }, { id: "desc" }]
            : [{ startsAt: "asc" }, { id: "asc" }];
      const [total, rows] = await prisma.$transaction([
        prisma.event.count({ where }),
        prisma.event.findMany({ where, orderBy, skip: filter.offset, take: filter.limit }),
      ]);
      return { items: rows.map(toEvent), total };
    },

    async nextForGroup(groupId, now) {
      const row = await prisma.event.findFirst({
        where: { groupId, status: "PUBLIE", AND: [upcomingWhere(now)] },
        orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      });
      return row ? toEvent(row) : null;
    },

    async countCreatedByAuthorSince(userId, since) {
      return prisma.event.count({ where: { createdByUserId: userId, createdAt: { gt: since } } });
    },

    async claimNotice(id, now, retryAfterMs) {
      const cutoff = new Date(now.getTime() - retryAfterMs);
      // Un seul UPDATE conditionnel : deux appels concurrents ne peuvent pas gagner tous les deux.
      const count = await prisma.$executeRaw`
        UPDATE "events" SET "noticeClaimedAt" = ${utc(now)}
        WHERE "id" = ${id} AND "noticedRevision" < "noticeRevision"
          AND ("noticeDueAt" IS NULL OR "noticeDueAt" <= ${utc(now)})
          AND ("noticeClaimedAt" IS NULL OR "noticeClaimedAt" <= ${utc(cutoff)})`;
      if (count !== 1) return null;
      const row = await prisma.event.findUnique({ where: { id } });
      return row ? toEvent(row) : null;
    },

    async completeNotice(id, claimedAt, revision) {
      const count = await prisma.$executeRaw`
        UPDATE "events" SET "noticedRevision" = ${revision}, "noticeClaimedAt" = NULL, "noticeAttempts" = 0
        WHERE "id" = ${id} AND "noticeClaimedAt" = ${utc(claimedAt)} AND "noticedRevision" < ${revision}`;
      return count === 1;
    },

    async releaseNoticeClaim(id, claimedAt) {
      await prisma.event.updateMany({ where: { id, noticeClaimedAt: claimedAt }, data: { noticeClaimedAt: null, noticeAttempts: { increment: 1 } } });
    },

    async listNoticePending(now, limit, retryAfterMs) {
      const cutoff = new Date(now.getTime() - retryAfterMs);
      const ids = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "events"
        WHERE "noticedRevision" < "noticeRevision" AND "noticeAttempts" < ${NOTICE_MAX_ATTEMPTS}
          AND ("noticeDueAt" IS NULL OR "noticeDueAt" <= ${utc(now)})
          AND ("noticeClaimedAt" IS NULL OR "noticeClaimedAt" <= ${utc(cutoff)})
        ORDER BY "noticeAttempts" ASC, "updatedAt" ASC LIMIT ${limit}`;
      if (ids.length === 0) return [];
      const rows = await prisma.event.findMany({ where: { id: { in: ids.map((r) => r.id) } } });
      const order = new Map(ids.map((r, index) => [r.id, index]));
      return rows.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)).map(toEvent);
    },

    async claimReminder(id, now, retryAfterMs) {
      const cutoff = new Date(now.getTime() - retryAfterMs);
      const count = await prisma.$executeRaw`
        UPDATE "events" SET "rappelClaimedAt" = ${utc(now)}
        WHERE "id" = ${id} AND "status" = 'PUBLIE' AND "rappelAt" IS NOT NULL AND "rappelAt" <= ${utc(now)}
          AND "rappelEnvoyeAt" IS NULL AND "startsAt" > ${utc(now)}
          AND ("rappelClaimedAt" IS NULL OR "rappelClaimedAt" <= ${utc(cutoff)})`;
      if (count !== 1) return null;
      const row = await prisma.event.findUnique({ where: { id } });
      return row ? toEvent(row) : null;
    },

    async completeReminder(id, claimedAt, now) {
      const result = await prisma.event.updateMany({
        where: { id, rappelEnvoyeAt: null, rappelClaimedAt: claimedAt },
        data: { rappelEnvoyeAt: now, rappelClaimedAt: null },
      });
      return result.count === 1;
    },

    async releaseReminderClaim(id, claimedAt) {
      await prisma.event.updateMany({ where: { id, rappelEnvoyeAt: null, rappelClaimedAt: claimedAt }, data: { rappelClaimedAt: null } });
    },

    async listReminderDue(now, limit, retryAfterMs) {
      const cutoff = new Date(now.getTime() - retryAfterMs);
      const rows = await prisma.event.findMany({
        where: {
          status: "PUBLIE",
          rappelAt: { not: null, lte: now },
          rappelEnvoyeAt: null,
          startsAt: { gt: now },
          OR: [{ rappelClaimedAt: null }, { rappelClaimedAt: { lte: cutoff } }],
        },
        orderBy: { rappelAt: "asc" },
        take: limit,
      });
      return rows.map(toEvent);
    },

    listResponses: (eventId) => activeResponses(prisma, eventId),

    async findResponse(eventId, userId) {
      const row = await prisma.eventResponse.findUnique({ where: { eventId_userId: { eventId, userId } } });
      return row ? toResponse(row) : null;
    },

    async findResponsesOfUser(eventIds, userId) {
      if (eventIds.length === 0) return new Map();
      const rows = await prisma.eventResponse.findMany({ where: { userId, eventId: { in: eventIds } } });
      return new Map(rows.map((r) => [r.eventId, toResponse(r)]));
    },

    async totalsFor(eventIds) {
      const totals = new Map<string, EventSeatTotals>();
      if (eventIds.length === 0) return totals;
      // Seuls les membres ACTIFS du groupe comptent (un membre parti libère sa place même avant le nettoyage).
      const groups = await prisma.$queryRaw<Array<{ eventId: string; reponse: string; personnes: number; reponses: number }>>`
        SELECT r."eventId" AS "eventId", r."reponse"::text AS "reponse", COALESCE(SUM(r."personnes"), 0)::int AS "personnes", COUNT(*)::int AS "reponses"
        FROM "event_responses" r
        JOIN "events" e ON e."id" = r."eventId"
        JOIN "memberships" m ON m."userId" = r."userId" AND m."groupId" = e."groupId" AND m."status" = 'ACTIF'
        WHERE r."eventId" = ANY(${eventIds}) AND r."reponse"::text IN ('VIENT', 'PEUT_ETRE', 'EN_ATTENTE')
        GROUP BY r."eventId", r."reponse"`;
      for (const id of eventIds) {
        totals.set(id, { vient: 0, peutEtre: 0, enAttente: 0, reponsesVient: 0, reponsesPeutEtre: 0, reponsesEnAttente: 0 });
      }
      for (const g of groups) {
        const t = totals.get(g.eventId);
        if (!t) continue;
        if (g.reponse === "VIENT") {
          t.vient = g.personnes;
          t.reponsesVient = g.reponses;
        } else if (g.reponse === "PEUT_ETRE") {
          t.peutEtre = g.personnes;
          t.reponsesPeutEtre = g.reponses;
        } else if (g.reponse === "EN_ATTENTE") {
          t.enAttente = g.personnes;
          t.reponsesEnAttente = g.reponses;
        }
      }
      return totals;
    },

    async listPendingPromotions(promotedBefore, limit) {
      const rows = await prisma.eventResponse.findMany({
        where: { reponse: "VIENT", promuAt: { not: null, lte: promotedBefore }, promuNotifieAt: null, promuAttempts: { lt: PROMOTION_MAX_ATTEMPTS } },
        orderBy: [{ promuAttempts: "asc" }, { promuAt: "asc" }],
        take: limit,
      });
      return rows.map(toResponse);
    },

    async recordPromotionFailure(eventId, userId, promuAt) {
      await prisma.eventResponse.updateMany({ where: { eventId, userId, promuAt }, data: { promuAttempts: { increment: 1 } } });
    },

    async markPromotionNotified(eventId, userId, promuAt, now) {
      await prisma.eventResponse.updateMany({ where: { eventId, userId, promuAt }, data: { promuNotifieAt: now } });
    },
  };
}
