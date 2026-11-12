import { randomUUID } from "node:crypto";
import { pollEndInstant } from "../../src/domain/pollLifecycle";
import { createEnvelopeCodec, SealingBlockedError, type EnvelopeCodec } from "../../src/domain/pollSecret";
import type {
  NewPollData,
  PollDeliveryStage,
  PollListFilter,
  PollQuota,
  PollRepository,
  PollSaveOutcome,
} from "../../src/domain/repositories";
import type { Poll, PollAnswerValue, PollLine, PollOption, PollTallyRow } from "../../src/domain/types";

export const POLL_DELIVERY_MAX_ATTEMPTS = 8;

/**
 * LIMITE ASSUMÉE : ce dépôt reproduit la logique (séparation participation / réponses / bulletins, scellement, clés d'idempotence des
 * passerelles, plafonds) mais PAS les CHECK, triggers (écriture refusée après la fin, immutabilité du type, séparation
 * nominatif/anonyme, cohérence option/sondage), cascades ni l'horloge de la base : ils sont vérifiés sur Postgres réel par
 * prismaSlice11*.integration.test.ts.
 */
/** Dépôt en mémoire : mêmes séparations que la base (participation / réponses nominatives / bulletins sans clé vers la personne). */
export class MemoryPollRepo implements PollRepository {
  polls: Poll[] = [];
  options: PollOption[] = [];
  /** Qui a répondu (jamais quoi). */
  participations: Array<{ id: string; pollId: string; userId: string; envelope: string | null }> = [];
  /** Participations des personnes exterieures (dépôt externe en mémoire), lues au scellement. */
  externalSource: {
    participations: Array<{ id: string; pollId: string; personRef: string; envelope: string | null }>;
    erasedTotals: Array<{ targetType: string; targetId: string; kind: string; responders: number }>;
  } | null = null;
  /** Réponses NOMINATIVES. */
  answers: Array<{ pollId: string; userId: string; optionId: string; value: PollAnswerValue }> = [];
  /** Bulletins ANONYMES (n'existent qu'APRES le scellement) : aucune clé vers la personne ni horodatage. */
  ballots: Array<{ id: string; pollId: string; claim: string; lines: PollLine[] }> = [];
  /** Simule un échec d'écriture (tests de robustesse). */
  failNextCreate = false;

  constructor(public codec: EnvelopeCodec = createEnvelopeCodec({ current: "cle-de-test-sondages" })) {}

  async createWithinQuota(data: NewPollData, quota: PollQuota) {
    const recent = this.polls.filter((p) => p.createdByUserId === data.createdByUserId && p.createdAt.getTime() > quota.since.getTime()).length;
    if (recent >= quota.max) return { exceeded: "HOURLY" as const };
    if (this.polls.filter((p) => p.groupId === data.groupId && p.closedAt === null && p.endsAt.getTime() > quota.now.getTime()).length >= quota.groupOpenMax) return { exceeded: "GROUP_OPEN" as const };
    if (this.polls.filter((p) => p.groupId === data.groupId && p.createdAt.getTime() > quota.daySince.getTime()).length >= quota.groupDayMax) return { exceeded: "GROUP_DAY" as const };
    const poll: Poll = {
      id: randomUUID(),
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
      closedAt: null,
      closedByUserId: null,
      publishClaimedAt: null,
      publishNotifiedAt: null,
      reminderAt: data.reminderAt,
      reminderClaimedAt: null,
      reminderSentAt: null,
      resultsClaimedAt: null,
      resultsNotifiedAt: null,
      sealedAt: null,
      sealedMemberCount: null,
      publishAttempts: 0,
      reminderAttempts: 0,
      resultsAttempts: 0,
      debatSujetId: null,
      evenementId: null,
      createdAt: data.now,
      updatedAt: data.now,
    };
    this.polls.push(poll);
    const options = data.options.map<PollOption>((o, position) => ({ id: randomUUID(), pollId: poll.id, position, label: o.label, startsAt: o.startsAt, endsAt: o.endsAt }));
    this.options.push(...options);
    return { created: { ...poll }, options };
  }

  private poll(id: string): Poll | undefined {
    return this.polls.find((p) => p.id === id);
  }

  async findById(id: string) {
    const p = this.poll(id);
    return p ? { ...p } : null;
  }

  async listOptions(pollId: string) {
    return this.options.filter((o) => o.pollId === pollId).sort((a, b) => a.position - b.position);
  }

  async listOptionsFor(pollIds: string[]) {
    const map = new Map<string, PollOption[]>();
    for (const id of pollIds) map.set(id, await this.listOptions(id));
    return map;
  }

  async list(filter: PollListFilter) {
    const ended = (p: Poll) => pollEndInstant(p).getTime() <= filter.now.getTime();
    const items = this.polls
      .filter((p) => p.groupId === filter.groupId)
      .filter((p) => (filter.projectId ? p.projectId === filter.projectId : true))
      .filter((p) => (filter.format ? p.format === filter.format : true))
      .filter((p) => (filter.section === "EN_COURS" ? !ended(p) : ended(p)))
      .sort((a, b) => (filter.section === "EN_COURS" ? a.endsAt.getTime() - b.endsAt.getTime() : pollEndInstant(b).getTime() - pollEndInstant(a).getTime()) || a.id.localeCompare(b.id));
    return { items: items.slice(filter.offset, filter.offset + filter.limit).map((p) => ({ ...p })), total: items.length };
  }

  async listCurrentForGroup(groupId: string, now: Date, take: number) {
    return this.polls
      .filter((p) => p.groupId === groupId && pollEndInstant(p).getTime() > now.getTime())
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id))
      .slice(0, take)
      .map((p) => ({ ...p }));
  }

  async closeIfOpen(id: string, byUserId: string, now: Date) {
    const p = this.poll(id);
    if (!p || pollEndInstant(p).getTime() <= now.getTime()) return null;
    p.closedAt = now;
    p.closedByUserId = byUserId;
    p.updatedAt = now;
    p.publishNotifiedAt ??= now;
    if (p.reminderAt !== null) p.reminderSentAt ??= now;
    return { ...p };
  }

  async saveAnswer(input: { pollId: string; userId: string; anonymous: boolean; lines: PollLine[]; now: Date }): Promise<PollSaveOutcome> {
    const p = this.poll(input.pollId);
    if (!p || p.closedAt !== null || p.sealedAt !== null || pollEndInstant(p).getTime() <= input.now.getTime()) return "CLOSED";
    const existing = this.participations.find((x) => x.pollId === input.pollId && x.userId === input.userId);
    if (input.anonymous) {
      // Le choix n'existe que chiffré dans la participation : AUCUN bulletin avant le scellement.
      const id = existing?.id ?? randomUUID();
      const envelope = this.codec.seal(input.pollId, id, input.lines.map((l) => ({ ...l })));
      if (existing) existing.envelope = envelope;
      else this.participations.push({ id, pollId: input.pollId, userId: input.userId, envelope });
      return "SAVED";
    }
    this.answers = this.answers.filter((a) => !(a.pollId === input.pollId && a.userId === input.userId));
    for (const l of input.lines) this.answers.push({ pollId: input.pollId, userId: input.userId, optionId: l.optionId, value: l.value });
    if (!existing) this.participations.push({ id: randomUUID(), pollId: input.pollId, userId: input.userId, envelope: null });
    return "SAVED";
  }

  /** Reproduit le scellement : déchiffre les enveloppes, bulletins à identifiants aléatoires dans un ordre mélangé, enveloppes vidées. */
  async sealBallots(pollId: string, now: Date): Promise<boolean> {
    const p = this.poll(pollId);
    if (!p || !p.anonyme || p.sealedAt !== null || pollEndInstant(p).getTime() > now.getTime()) return false;
    const holders = [...this.participations.filter((x) => x.pollId === pollId), ...(this.externalSource?.participations.filter((x) => x.pollId === pollId) ?? [])].filter((x) => x.envelope !== null);
    const opened: PollLine[][] = [];
    for (const h of holders) {
      const lines = this.codec.open(h.envelope as string, pollId, h.id);
      if (!lines) throw new SealingBlockedError(pollId);
      opened.push(lines);
    }
    const reborn = opened
      .map((lines) => ({ id: randomUUID(), pollId, claim: randomUUID() + randomUUID(), lines, r: Math.random() }))
      .sort((a, b) => a.r - b.r)
      .map(({ r: _r, ...b }) => b);
    this.ballots = [...this.ballots.filter((b) => b.pollId !== pollId), ...reborn];
    p.sealedMemberCount = holders.filter((h) => "userId" in h).length;
    for (const h of holders) h.envelope = null;
    p.sealedAt = now;
    return true;
  }

  async convertLegacyBallots(_now: Date) {
    return 0;
  }

  async findOwnAnswer(input: { pollId: string; userId: string; anonymous: boolean }) {
    const mine = this.participations.find((x) => x.pollId === input.pollId && x.userId === input.userId);
    if (input.anonymous) return mine?.envelope ? this.codec.open(mine.envelope, input.pollId, mine.id) : null;
    if (!mine) return null;
    return this.answers.filter((a) => a.pollId === input.pollId && a.userId === input.userId).map((a) => ({ optionId: a.optionId, value: a.value }));
  }

  async participatedAmong(pollIds: string[], userId: string) {
    return new Set(this.participations.filter((x) => x.userId === userId && pollIds.includes(x.pollId)).map((x) => x.pollId));
  }

  async listParticipantIds(pollId: string) {
    return new Set(this.participations.filter((x) => x.pollId === pollId).map((x) => x.userId));
  }

  /** Membres + invites exterieurs vivants + totaux anonymes des invites effaces : UNE seule source (comme la base). */
  private participantCount(pollId: string): number {
    const external = this.externalSource;
    const live = external?.participations.filter((x) => x.pollId === pollId).length ?? 0;
    const erased = external?.erasedTotals.filter((t) => t.targetType === "SONDAGE" && t.targetId === pollId && t.kind === "PARTICIPANT").reduce((n, t) => n + t.responders, 0) ?? 0;
    return this.participations.filter((x) => x.pollId === pollId).length + live + erased;
  }

  async countParticipants(pollIds: string[]) {
    const map = new Map<string, number>();
    for (const id of pollIds) map.set(id, this.participantCount(id));
    return map;
  }

  async countRespondents(pollId: string, anonymous: boolean) {
    if (anonymous) return this.ballots.filter((b) => b.pollId === pollId).length;
    return this.participantCount(pollId);
  }

  async tally(pollId: string, anonymous: boolean) {
    const rows = new Map<string, PollTallyRow>();
    const add = (optionId: string, value: PollAnswerValue) => {
      const key = `${optionId}:${value}`;
      const row = rows.get(key) ?? { optionId, value, count: 0 };
      row.count += 1;
      rows.set(key, row);
    };
    if (anonymous) {
      for (const b of this.ballots.filter((b) => b.pollId === pollId)) for (const l of b.lines) add(l.optionId, l.value);
    } else {
      for (const a of this.answers.filter((a) => a.pollId === pollId)) add(a.optionId, a.value);
    }
    return [...rows.values()];
  }

  async listNominativeAnswers(pollId: string) {
    return this.answers.filter((a) => a.pollId === pollId).map((a) => ({ userId: a.userId, optionId: a.optionId, value: a.value }));
  }

  async countCreatedByAuthorSince(userId: string, since: Date) {
    return this.polls.filter((p) => p.createdByUserId === userId && p.createdAt.getTime() > since.getTime()).length;
  }

  /** Simule un echec du rattachement (apres la creation du sujet / de l'evenement). */
  failNextLink = false;

  private takeLinkFailure() {
    if (this.failNextLink) {
      this.failNextLink = false;
      throw new Error("rattachement impossible");
    }
  }

  async linkDebat(pollId: string, sujetId: string) {
    this.takeLinkFailure();
    const p = this.poll(pollId);
    if (!p || p.debatSujetId !== null) return false;
    p.debatSujetId = sujetId;
    return true;
  }

  async linkEvenement(pollId: string, eventId: string) {
    this.takeLinkFailure();
    const p = this.poll(pollId);
    if (!p || p.evenementId !== null) return false;
    p.evenementId = eventId;
    return true;
  }

  private columns(stage: PollDeliveryStage) {
    if (stage === "publish") return { claimed: "publishClaimedAt", done: "publishNotifiedAt", attempts: "publishAttempts" } as const;
    if (stage === "reminder") return { claimed: "reminderClaimedAt", done: "reminderSentAt", attempts: "reminderAttempts" } as const;
    return { claimed: "resultsClaimedAt", done: "resultsNotifiedAt", attempts: "resultsAttempts" } as const;
  }

  private isDue(stage: PollDeliveryStage, p: Poll, now: Date): boolean {
    const ended = pollEndInstant(p).getTime() <= now.getTime();
    if (stage === "results") return ended;
    if (ended) return false;
    if (stage === "reminder") return p.reminderAt !== null && p.reminderAt.getTime() <= now.getTime();
    return true;
  }

  async abandonEndedStages(now: Date) {
    let n = 0;
    for (const p of this.polls) {
      if (pollEndInstant(p).getTime() > now.getTime()) continue;
      if (p.publishNotifiedAt === null) {
        p.publishNotifiedAt = pollEndInstant(p);
        n += 1;
      }
      if (p.reminderAt !== null && p.reminderSentAt === null) {
        p.reminderSentAt = pollEndInstant(p);
        n += 1;
      }
    }
    return n;
  }

  async claimDelivery(stage: PollDeliveryStage, id: string, now: Date, retryAfterMs: number) {
    const p = this.poll(id);
    if (!p) return null;
    const c = this.columns(stage);
    if (p[c.done] !== null || !this.isDue(stage, p, now)) return null;
    const claimed = p[c.claimed];
    if (claimed !== null && claimed.getTime() > now.getTime() - retryAfterMs) return null;
    p[c.claimed] = now;
    return { ...p };
  }

  async completeDelivery(stage: PollDeliveryStage, id: string, claimedAt: Date, now: Date) {
    const p = this.poll(id);
    if (!p) return false;
    const c = this.columns(stage);
    if (p[c.done] !== null || p[c.claimed]?.getTime() !== claimedAt.getTime()) return false;
    p[c.done] = now;
    p[c.claimed] = null;
    return true;
  }

  async releaseDeliveryClaim(stage: PollDeliveryStage, id: string, claimedAt: Date) {
    const p = this.poll(id);
    if (!p) return;
    const c = this.columns(stage);
    if (p[c.done] === null && p[c.claimed]?.getTime() === claimedAt.getTime()) {
      p[c.claimed] = null;
      p[c.attempts] += 1;
    }
  }

  async listDeliveryDue(stage: PollDeliveryStage, now: Date, limit: number, retryAfterMs: number) {
    const c = this.columns(stage);
    return this.polls
      .filter((p) => p[c.done] === null && p[c.attempts] < POLL_DELIVERY_MAX_ATTEMPTS && this.isDue(stage, p, now))
      .filter((p) => p[c.claimed] === null || (p[c.claimed]?.getTime() ?? 0) <= now.getTime() - retryAfterMs)
      .sort((a, b) => a[c.attempts] - b[c.attempts] || a.createdAt.getTime() - b.createdAt.getTime())
      .slice(0, limit)
      .map((p) => ({ ...p }));
  }
}
