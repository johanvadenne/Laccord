import { randomUUID } from "node:crypto";
import { EVENT_DEFAULT_DURATION_MS } from "../../src/domain/eventLifecycle";
import type {
  EventListFilter,
  EventPatch,
  EventRepository,
  EventResponseWrite,
  EventSeatTotals,
  EventQuota,
  EventSeatTx,
  NewEventData,
} from "../../src/domain/repositories";
import type { CalendarEvent, CalendarEventResponse, EventStoredStatus } from "../../src/domain/types";

const NOTICE_MAX_ATTEMPTS = 8;
const PROMOTION_MAX_ATTEMPTS = 8;

/** Dépôt en mémoire des événements : mêmes garanties que la version Prisma (optimiste, avis revendiqués, verrou par événement). */
export class MemoryEventRepo implements EventRepository {
  events: CalendarEvent[] = [];
  responses: CalendarEventResponse[] = [];
  private locks = new Map<string, Promise<unknown>>();
  /** Membre ACTIF du groupe ? Injecté par le harnais (les dépôts en mémoire ne se connaissent pas). Sans lui, tout le monde est actif. */
  isActiveMember: (groupId: string, userId: string) => Promise<boolean> = async () => true;

  private async activeResponses(eventId: string): Promise<CalendarEventResponse[]> {
    const event = this.events.find((x) => x.id === eventId);
    const out: CalendarEventResponse[] = [];
    for (const r of this.responses.filter((x) => x.eventId === eventId)) {
      if (!event || (await this.isActiveMember(event.groupId, r.userId))) out.push({ ...r });
    }
    return out;
  }

  private applyPatch(e: CalendarEvent, patch: EventPatch, now: Date): void {
    const { notice, rappelAt, noticeDueAt, noticeBudget, ...plain } = patch;
    Object.assign(e, plain, { updatedAt: now });
    if (rappelAt !== undefined) {
      e.rappelAt = rappelAt;
      e.rappelEnvoyeAt = null;
      e.rappelClaimedAt = null;
    }
    const visibleKeys = ["titre", "description", "categorie", "startsAt", "endsAt", "lieu"] as const;
    if (visibleKeys.some((key) => plain[key] !== undefined) || plain.status === "ANNULE") e.contentRevision += 1;
    if (notice) {
      e.noticeRevision += 1;
      e.noticeKind = notice.kind;
      e.noticeDetail = notice.detail;
      e.noticeClaimedAt = null;
      e.noticeAttempts = 0;
      e.noticeDueAt = noticeDueAt ?? null;
    }
    if (noticeBudget) {
      e.noticeBudgetSince = noticeBudget.since;
      e.noticeBudgetCount = noticeBudget.count;
    }
  }

  async create(data: NewEventData): Promise<CalendarEvent> {
    const e: CalendarEvent = {
      id: randomUUID(),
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
      status: data.status,
      motifRefus: null,
      motifAnnulation: null,
      annuleAt: null,
      noticeRevision: 1,
      noticedRevision: 0,
      noticeKind: data.status === "PROPOSE" ? "PROPOSE" : "PUBLIE",
      noticeDetail: null,
      noticeClaimedAt: null,
      contentRevision: 0,
      personnesMax: data.personnesMax,
      noticeDueAt: null,
      noticeAttempts: 0,
      noticeBudgetSince: null,
      noticeBudgetCount: 0,
      rappelAt: data.status === "PUBLIE" ? data.rappelAt : null,
      rappelEnvoyeAt: null,
      rappelClaimedAt: null,
      createdAt: data.now,
      updatedAt: data.now,
    };
    this.events.push(e);
    return { ...e };
  }

  /** Cle d'idempotence des passerelles (sondage -> evenement). */
  bySourcePoll = new Map<string, string>();

  async createWithinQuota(data: NewEventData, quota: EventQuota): Promise<{ created: CalendarEvent } | { exceeded: "HOURLY" | "OPEN_PROPOSALS" }> {
    if (data.sourcePollId) {
      const existingId = this.bySourcePoll.get(data.sourcePollId);
      const existing = existingId ? this.events.find((e) => e.id === existingId) : undefined;
      if (existing) return { created: { ...existing } };
    }
    // Aucun point d'attente entre le contrôle et l'écriture : atomique comme le verrou consultatif de la version Prisma.
    if ((await this.countCreatedByAuthorSince(data.createdByUserId, quota.since)) >= quota.max) return { exceeded: "HOURLY" };
    if (quota.maxOpenProposals !== undefined) {
      const open = this.events.filter((e) => e.createdByUserId === data.createdByUserId && e.status === "PROPOSE").length;
      if (open >= quota.maxOpenProposals) return { exceeded: "OPEN_PROPOSALS" };
    }
    // Verification de la cle et ecriture sans point d'attente entre les deux (atomique, comme l'index unique en base).
    if (data.sourcePollId) {
      const existingId = this.bySourcePoll.get(data.sourcePollId);
      const existing = existingId ? this.events.find((e) => e.id === existingId) : undefined;
      if (existing) return { created: { ...existing } };
    }
    const pending = this.create(data);
    const last = this.events[this.events.length - 1];
    if (data.sourcePollId && last) this.bySourcePoll.set(data.sourcePollId, last.id);
    return { created: await pending };
  }

  async findById(id: string): Promise<CalendarEvent | null> {
    const e = this.events.find((x) => x.id === id);
    return e ? { ...e } : null;
  }

  async updateIfStatus(id: string, allowed: EventStoredStatus[], patch: EventPatch, now: Date): Promise<CalendarEvent | null> {
    const e = this.events.find((x) => x.id === id);
    if (!e || !allowed.includes(e.status)) return null;
    this.applyPatch(e, patch, now);
    return { ...e };
  }

  async deleteProposalIfPending(id: string): Promise<boolean> {
    const index = this.events.findIndex((x) => x.id === id && x.status === "PROPOSE");
    if (index === -1) return false;
    this.events.splice(index, 1);
    return true;
  }

  async withSeatLock<T>(eventId: string, fn: (tx: EventSeatTx) => Promise<T>): Promise<T> {
    const previous = this.locks.get(eventId) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(() => fn(this.seatTx(eventId)));
    this.locks.set(eventId, run);
    return run;
  }

  private seatTx(eventId: string): EventSeatTx {
    return {
      findEvent: async () => {
        const e = this.events.find((x) => x.id === eventId);
        return e ? { ...e } : null;
      },
      listResponses: () => this.activeResponses(eventId),
      upsertResponse: async (write: EventResponseWrite) => {
        let r = this.responses.find((x) => x.eventId === eventId && x.userId === write.userId);
        if (!r) {
          r = { id: randomUUID(), eventId, userId: write.userId, reponse: write.reponse, personnes: write.personnes, respondedAt: write.respondedAt, promuAt: null, promuNotifieAt: null, promuAttempts: 0 };
          this.responses.push(r);
        }
        r.reponse = write.reponse;
        r.personnes = write.personnes;
        r.respondedAt = write.respondedAt;
        // Une réponse écrite par la personne elle-même efface la marque de promotion.
        r.promuAt = write.promotedAt ?? null;
        r.promuNotifieAt = null;
        r.promuAttempts = 0;
        return { ...r };
      },
      deleteResponse: async (userId: string) => {
        const index = this.responses.findIndex((x) => x.eventId === eventId && x.userId === userId);
        if (index === -1) return null;
        const [removed] = this.responses.splice(index, 1);
        return removed ? { ...removed } : null;
      },
      updateIfStatus: (allowed, patch, now) => this.updateIfStatus(eventId, allowed, patch, now),
    };
  }

  private upcoming(e: CalendarEvent, now: Date): boolean {
    const end = e.endsAt ?? new Date(e.startsAt.getTime() + EVENT_DEFAULT_DURATION_MS);
    return end.getTime() > now.getTime();
  }

  async list(filter: EventListFilter): Promise<{ items: CalendarEvent[]; total: number }> {
    const { groupId, section, month, projectId, categorie, viewer, now, limit, offset } = filter;
    const matches = this.events
      .filter((e) => e.groupId === groupId)
      .filter((e) => (projectId ? e.projectId === projectId : true))
      .filter((e) => (categorie ? e.categorie === categorie : true))
      .filter((e) => {
        if (section === "PROPOSITIONS") return (e.status === "PROPOSE" || e.status === "REFUSE") && (viewer.isManager || e.createdByUserId === viewer.userId);
        if (e.status !== "PUBLIE" && e.status !== "ANNULE") return false;
        if (section === "A_VENIR") return this.upcoming(e, now);
        if (section === "PASSES") return !this.upcoming(e, now);
        // Chevauchement du mois : début avant la fin du mois ET fin (ou début + durée par défaut) après son début.
        const end = e.endsAt ?? new Date(e.startsAt.getTime() + EVENT_DEFAULT_DURATION_MS);
        return month ? e.startsAt.getTime() < month.to.getTime() && end.getTime() > month.from.getTime() : true;
      })
      .sort((a, b) => {
        if (section === "PASSES") return b.startsAt.getTime() - a.startsAt.getTime() || (a.id < b.id ? 1 : -1);
        if (section === "PROPOSITIONS") return b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1);
        return a.startsAt.getTime() - b.startsAt.getTime() || (a.id < b.id ? -1 : 1);
      });
    return { items: matches.slice(offset, offset + limit).map((e) => ({ ...e })), total: matches.length };
  }

  async nextForGroup(groupId: string, now: Date): Promise<CalendarEvent | null> {
    const next = this.events
      .filter((e) => e.groupId === groupId && e.status === "PUBLIE" && this.upcoming(e, now))
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || (a.id < b.id ? -1 : 1))[0];
    return next ? { ...next } : null;
  }

  async countCreatedByAuthorSince(userId: string, since: Date): Promise<number> {
    return this.events.filter((e) => e.createdByUserId === userId && e.createdAt.getTime() > since.getTime()).length;
  }

  async claimNotice(id: string, now: Date, retryAfterMs: number): Promise<CalendarEvent | null> {
    const e = this.events.find((x) => x.id === id);
    if (!e || e.noticedRevision >= e.noticeRevision) return null;
    if (e.noticeDueAt !== null && e.noticeDueAt.getTime() > now.getTime()) return null;
    if (e.noticeClaimedAt !== null && e.noticeClaimedAt.getTime() > now.getTime() - retryAfterMs) return null;
    e.noticeClaimedAt = now;
    return { ...e };
  }

  async completeNotice(id: string, claimedAt: Date, revision: number): Promise<boolean> {
    const e = this.events.find((x) => x.id === id);
    if (!e || e.noticeClaimedAt?.getTime() !== claimedAt.getTime() || e.noticedRevision >= revision) return false;
    e.noticedRevision = revision;
    e.noticeClaimedAt = null;
    e.noticeAttempts = 0;
    return true;
  }

  async releaseNoticeClaim(id: string, claimedAt: Date): Promise<void> {
    const e = this.events.find((x) => x.id === id);
    if (e && e.noticeClaimedAt?.getTime() === claimedAt.getTime()) {
      e.noticeClaimedAt = null;
      e.noticeAttempts += 1;
    }
  }

  async listNoticePending(now: Date, limit: number, retryAfterMs: number): Promise<CalendarEvent[]> {
    return this.events
      .filter(
        (e) =>
          e.noticedRevision < e.noticeRevision &&
          e.noticeAttempts < NOTICE_MAX_ATTEMPTS &&
          (e.noticeDueAt === null || e.noticeDueAt.getTime() <= now.getTime()) &&
          (e.noticeClaimedAt === null || e.noticeClaimedAt.getTime() <= now.getTime() - retryAfterMs),
      )
      .sort((a, b) => a.noticeAttempts - b.noticeAttempts || a.updatedAt.getTime() - b.updatedAt.getTime())
      .slice(0, limit)
      .map((e) => ({ ...e }));
  }

  async claimReminder(id: string, now: Date, retryAfterMs: number): Promise<CalendarEvent | null> {
    const e = this.events.find((x) => x.id === id);
    if (!e || e.status !== "PUBLIE" || e.rappelAt === null || e.rappelAt.getTime() > now.getTime()) return null;
    if (e.rappelEnvoyeAt !== null || e.startsAt.getTime() <= now.getTime()) return null;
    if (e.rappelClaimedAt !== null && e.rappelClaimedAt.getTime() > now.getTime() - retryAfterMs) return null;
    e.rappelClaimedAt = now;
    return { ...e };
  }

  async completeReminder(id: string, claimedAt: Date, now: Date): Promise<boolean> {
    const e = this.events.find((x) => x.id === id);
    if (!e || e.rappelEnvoyeAt !== null || e.rappelClaimedAt?.getTime() !== claimedAt.getTime()) return false;
    e.rappelEnvoyeAt = now;
    e.rappelClaimedAt = null;
    return true;
  }

  async releaseReminderClaim(id: string, claimedAt: Date): Promise<void> {
    const e = this.events.find((x) => x.id === id);
    if (e && e.rappelEnvoyeAt === null && e.rappelClaimedAt?.getTime() === claimedAt.getTime()) e.rappelClaimedAt = null;
  }

  async listReminderDue(now: Date, limit: number, retryAfterMs: number): Promise<CalendarEvent[]> {
    return this.events
      .filter(
        (e) =>
          e.status === "PUBLIE" &&
          e.rappelAt !== null &&
          e.rappelAt.getTime() <= now.getTime() &&
          e.rappelEnvoyeAt === null &&
          e.startsAt.getTime() > now.getTime() &&
          (e.rappelClaimedAt === null || e.rappelClaimedAt.getTime() <= now.getTime() - retryAfterMs),
      )
      .slice(0, limit)
      .map((e) => ({ ...e }));
  }

  async listResponses(eventId: string): Promise<CalendarEventResponse[]> {
    return this.activeResponses(eventId);
  }

  async listUpcomingEventIdsWithResponseOf(groupId: string, userId: string, now: Date): Promise<string[]> {
    return this.events
      .filter((e) => e.groupId === groupId && e.status === "PUBLIE" && this.upcoming(e, now) && this.responses.some((r) => r.eventId === e.id && r.userId === userId))
      .map((e) => e.id);
  }

  async listInactiveResponders(now: Date, limit: number): Promise<Array<{ eventId: string; groupId: string; userId: string }>> {
    const out: Array<{ eventId: string; groupId: string; userId: string }> = [];
    for (const e of this.events.filter((x) => x.status === "PUBLIE" && this.upcoming(x, now))) {
      for (const r of this.responses.filter((x) => x.eventId === e.id)) {
        if (!(await this.isActiveMember(e.groupId, r.userId))) out.push({ eventId: e.id, groupId: e.groupId, userId: r.userId });
      }
    }
    return out.slice(0, limit);
  }

  async findResponse(eventId: string, userId: string): Promise<CalendarEventResponse | null> {
    const r = this.responses.find((x) => x.eventId === eventId && x.userId === userId);
    return r ? { ...r } : null;
  }

  async findResponsesOfUser(eventIds: string[], userId: string): Promise<Map<string, CalendarEventResponse>> {
    const ids = new Set(eventIds);
    return new Map(this.responses.filter((r) => r.userId === userId && ids.has(r.eventId)).map((r) => [r.eventId, { ...r }]));
  }

  async totalsFor(eventIds: string[]): Promise<Map<string, EventSeatTotals>> {
    const out = new Map<string, EventSeatTotals>();
    for (const id of eventIds) {
      const t: EventSeatTotals = { vient: 0, peutEtre: 0, enAttente: 0, reponsesVient: 0, reponsesPeutEtre: 0, reponsesEnAttente: 0 };
      for (const r of await this.activeResponses(id)) {
        if (r.reponse === "VIENT") {
          t.vient += r.personnes;
          t.reponsesVient += 1;
        } else if (r.reponse === "PEUT_ETRE") {
          t.peutEtre += r.personnes;
          t.reponsesPeutEtre += 1;
        } else if (r.reponse === "EN_ATTENTE") {
          t.enAttente += r.personnes;
          t.reponsesEnAttente += 1;
        }
      }
      out.set(id, t);
    }
    return out;
  }

  async listPendingPromotions(promotedBefore: Date, limit: number): Promise<CalendarEventResponse[]> {
    return this.responses
      .filter(
        (r) =>
          r.reponse === "VIENT" &&
          r.promuAt !== null &&
          r.promuAt.getTime() <= promotedBefore.getTime() &&
          r.promuNotifieAt === null &&
          r.promuAttempts < PROMOTION_MAX_ATTEMPTS,
      )
      .sort((a, b) => a.promuAttempts - b.promuAttempts || (a.promuAt?.getTime() ?? 0) - (b.promuAt?.getTime() ?? 0))
      .slice(0, limit)
      .map((r) => ({ ...r }));
  }

  async recordPromotionFailure(eventId: string, userId: string, promuAt: Date): Promise<void> {
    const r = this.responses.find((x) => x.eventId === eventId && x.userId === userId);
    if (r && r.promuAt?.getTime() === promuAt.getTime()) r.promuAttempts += 1;
  }

  async markPromotionNotified(eventId: string, userId: string, promuAt: Date, now: Date): Promise<void> {
    const r = this.responses.find((x) => x.eventId === eventId && x.userId === userId);
    if (r && r.promuAt?.getTime() === promuAt.getTime()) r.promuNotifieAt = now;
  }
}
