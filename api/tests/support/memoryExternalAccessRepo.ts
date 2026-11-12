import { randomUUID } from "node:crypto";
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
} from "../../src/domain/externalAccess";
import { MAIL_MAX_ATTEMPTS } from "../../src/domain/externalAccessLifecycle";
import type { EnvelopeCodec } from "../../src/domain/pollSecret";
import type { PollSaveOutcome } from "../../src/domain/repositories";
import type { EventResponseKind, Poll, PollAnswerValue, PollLine } from "../../src/domain/types";

/**
 * LIMITE ASSUMÉE : ce dépôt reproduit la logique (unicité, remplacement, plafonds, opposition, effacement, séparation participation /
 * bulletin) mais PAS les CHECK, index partiels, triggers ni les verrous de la base : ils sont vérifiés sur Postgres réel par
 * prismaSlice12*.integration.test.ts.
 */
export interface PollLike {
  polls: Poll[];
  ballots: Array<{ id: string; pollId: string; claim: string; lines: PollLine[] }>;
  codec: EnvelopeCodec;
  externalSource: {
    participations: Array<{ id: string; pollId: string; personRef: string; envelope: string | null }>;
    erasedTotals: Array<{ targetType: string; targetId: string; kind: string; responders: number }>;
  } | null;
}

export class MemoryExternalAccessRepo implements ExternalAccessRepository {
  links: PublicLink[] = [];
  invitations: ExternalInvitation[] = [];
  optOuts = new Set<string>();
  eventResponses: Array<ExternalEventResponseRow & { eventId: string }> = [];
  participations: Array<{ id: string; pollId: string; personRef: string; envelope: string | null }> = [];
  answers: Array<{ pollId: string; personRef: string; optionId: string; value: PollAnswerValue }> = [];
  /** Totaux anonymes conserves apres l'effacement (evenement : par reponse ; sondage : PARTICIPANT). */
  erasedTotals: Array<{ targetType: InvitationTarget; targetId: string; kind: string; responders: number; persons: number }> = [];
  /** Fin réelle d'un élément (relue en base par le dépôt Prisma) ; `null` = élément disparu. */
  elementEnd: (target: InvitationTarget, targetId: string) => Date | null = () => null;

  constructor(private readonly pollRepo: PollLike) {
    pollRepo.externalSource = this;
  }

  // --- Liens ---------------------------------------------------------------------------------------------------
  async createLinkWithinQuota(data: NewPublicLinkData, maxActivePerTarget: number): Promise<PublicLink | { exceeded: true }> {
    const active = this.links.filter((l) => l.targetType === data.targetType && l.targetId === data.targetId && l.disabledAt === null && (l.expiresAt === null || l.expiresAt.getTime() > data.now.getTime()));
    if (active.length >= maxActivePerTarget) return { exceeded: true };
    const link: PublicLink = {
      id: randomUUID(),
      groupId: data.groupId,
      targetType: data.targetType,
      targetId: data.targetId,
      tokenHash: data.tokenHash,
      createdByUserId: data.createdByUserId,
      expiresAt: data.expiresAt,
      disabledAt: null,
      disabledByUserId: null,
      expiryLoggedAt: null,
      createdAt: data.now,
    };
    this.links.push(link);
    return { ...link };
  }
  async listLinks(targetType: PublicLinkTarget, targetId: string) {
    return this.links.filter((l) => l.targetType === targetType && l.targetId === targetId).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).map((l) => ({ ...l }));
  }
  async findLinkById(id: string) {
    const l = this.links.find((x) => x.id === id);
    return l ? { ...l } : null;
  }
  async findLinkByHashes(hashes: string[]) {
    const l = this.links.find((x) => hashes.includes(x.tokenHash));
    return l ? { ...l } : null;
  }
  async replaceLinkHash(id: string, from: string, to: string) {
    const l = this.links.find((x) => x.id === id && x.tokenHash === from);
    if (l) l.tokenHash = to;
  }
  async disableLink(id: string, byUserId: string | null, now: Date) {
    const l = this.links.find((x) => x.id === id);
    if (!l || l.disabledAt !== null) return null;
    l.disabledAt = now;
    l.disabledByUserId = byUserId;
    return { ...l };
  }
  async listExpiredLinksToLog(now: Date, limit: number) {
    return this.links
      .filter((l) => l.expiresAt !== null && l.expiresAt.getTime() <= now.getTime() && l.expiryLoggedAt === null && l.disabledAt === null)
      .slice(0, limit)
      .map((l) => ({ ...l }));
  }
  async markLinkExpiryLogged(id: string, now: Date) {
    const l = this.links.find((x) => x.id === id && x.expiryLoggedAt === null);
    if (!l) return false;
    l.expiryLoggedAt = now;
    return true;
  }

  // --- Invitations ---------------------------------------------------------------------------------------------
  private isLive(i: ExternalInvitation) {
    return i.supersededAt === null && i.revokedAt === null && i.deletedAt === null;
  }

  async createInvitation(data: NewInvitationData, quota: InvitationQuota): Promise<{ created: ExternalInvitation; superseded: ExternalInvitation | null } | { exceeded: InvitationQuotaExceeded }> {
    if (this.optOuts.has(data.emailCanonHash)) return { exceeded: "OPTED_OUT" };
    const previous = this.invitations.find((i) => this.isLive(i) && i.targetType === data.targetType && i.targetId === data.targetId && i.emailHash !== null && data.emailHashAlternatives.includes(i.emailHash));
    const activeInElement = this.invitations.filter((i) => this.isLive(i) && i.targetType === data.targetType && i.targetId === data.targetId).length;
    // Le remplacement d'une invitation active ne fait pas grossir l'élément.
    if (!previous && activeInElement >= quota.elementMax) return { exceeded: "ELEMENT" };
    if (this.invitations.filter((i) => i.invitedByUserId === data.invitedByUserId && i.createdAt.getTime() > quota.inviterSince.getTime()).length >= quota.inviterMax) return { exceeded: "INVITER_HOURLY" };
    if (this.invitations.filter((i) => i.invitedByUserId === data.invitedByUserId && i.createdAt.getTime() > quota.inviterDaySince.getTime()).length >= quota.inviterDayMax) return { exceeded: "INVITER_DAILY" };
    if (this.invitations.filter((i) => i.groupId === data.groupId && i.createdAt.getTime() > quota.groupSince.getTime()).length >= quota.groupMax) return { exceeded: "GROUP_DAILY" };
    if (this.invitations.filter((i) => i.emailCanonHash === data.emailCanonHash && i.createdAt.getTime() > quota.recipientSince.getTime()).length >= quota.recipientMax) return { exceeded: "RECIPIENT_DAILY" };
    if (this.invitations.filter((i) => i.emailDomainHash === data.emailDomainHash && i.createdAt.getTime() > quota.domainSince.getTime()).length >= quota.domainMax) return { exceeded: "DOMAIN_DAILY" };
    // La meme personne (meme adresse exacte, meme element) garde sa reference, revoquees comprises.
    const known = [...this.invitations]
      .filter((i) => i.targetType === data.targetType && i.targetId === data.targetId && i.deletedAt === null && i.personRef !== null && i.emailHash !== null && data.emailHashAlternatives.includes(i.emailHash))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
    if (previous) {
      previous.supersededAt = data.now;
      previous.emailEnc = null;
      previous.tokenEnc = null;
    }
    const created: ExternalInvitation = {
      id: randomUUID(),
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
      supersededAt: null,
      revokedAt: null,
      deletedAt: null,
      lastRespondedAt: null,
      mailClaimedAt: null,
      mailSentAt: null,
      mailAttempts: 0,
    };
    this.invitations.push(created);
    return { created: { ...created }, superseded: previous ? { ...previous } : null };
  }
  async findInvitationById(id: string) {
    const i = this.invitations.find((x) => x.id === id);
    return i ? { ...i } : null;
  }
  async findInvitationByHashes(hashes: string[]) {
    const i = this.invitations.find((x) => hashes.includes(x.tokenHash));
    return i ? { ...i } : null;
  }
  async replaceInvitationHash(id: string, from: string, to: string) {
    const i = this.invitations.find((x) => x.id === id && x.tokenHash === from);
    if (i) i.tokenHash = to;
  }
  async listInvitations(targetType: InvitationTarget, targetId: string) {
    return this.invitations
      .filter((i) => i.targetType === targetType && i.targetId === targetId && i.supersededAt === null && i.deletedAt === null)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((i) => ({ ...i }));
  }
  async revokeInvitation(id: string, now: Date) {
    const i = this.invitations.find((x) => x.id === id);
    if (!i || !this.isLive(i)) return null;
    i.revokedAt = now;
    i.emailEnc = null;
    i.tokenEnc = null;
    return { ...i };
  }
  async touchResponded(id: string, now: Date) {
    const i = this.invitations.find((x) => x.id === id);
    if (i) i.lastRespondedAt = now;
  }

  // --- Envois --------------------------------------------------------------------------------------------------
  async claimMail(id: string, now: Date, retryAfterMs: number) {
    const i = this.invitations.find((x) => x.id === id);
    if (!i || !this.isLive(i) || i.mailSentAt !== null || i.mailAttempts >= MAIL_MAX_ATTEMPTS) return null;
    if (i.mailClaimedAt !== null && now.getTime() - i.mailClaimedAt.getTime() < retryAfterMs) return null;
    i.mailClaimedAt = now;
    return { ...i };
  }
  async completeMail(id: string, claimedAt: Date, now: Date) {
    const i = this.invitations.find((x) => x.id === id);
    if (!i || i.mailSentAt !== null || i.mailClaimedAt?.getTime() !== claimedAt.getTime()) return false;
    i.mailSentAt = now;
    i.mailClaimedAt = null;
    i.tokenEnc = null;
    return true;
  }
  async releaseMail(id: string, claimedAt: Date, attempted: boolean) {
    const i = this.invitations.find((x) => x.id === id);
    if (i && i.mailSentAt === null && i.mailClaimedAt?.getTime() === claimedAt.getTime()) {
      i.mailClaimedAt = null;
      if (attempted) i.mailAttempts += 1;
      // Abandon : plus de jeton chiffré conservé pour un envoi qui n'aura plus lieu (état « à renvoyer »).
      if (i.mailAttempts >= MAIL_MAX_ATTEMPTS) i.tokenEnc = null;
    }
  }
  async listMailDue(now: Date, limit: number, retryAfterMs: number) {
    return this.invitations
      .filter((i) => this.isLive(i) && i.mailSentAt === null && i.mailAttempts < MAIL_MAX_ATTEMPTS && (i.mailClaimedAt === null || now.getTime() - i.mailClaimedAt.getTime() >= retryAfterMs))
      .slice(0, limit)
      .map((i) => i.id);
  }

  // --- Opposition ----------------------------------------------------------------------------------------------
  async isOptedOut(canonHash: string) {
    return this.optOuts.has(canonHash);
  }
  async optOut(canonHash: string, now: Date) {
    this.optOuts.add(canonHash);
    for (const i of this.invitations) {
      if (i.emailCanonHash === canonHash && i.deletedAt === null) {
        i.revokedAt ??= now;
        i.emailEnc = null;
        i.tokenEnc = null;
      }
    }
  }

  // --- Réponses ------------------------------------------------------------------------------------------------
  /** Invitation vivante de la personne (le depot Prisma la verrouille en lecture : ici, simple verification). */
  private hasLiveInvitation(personRef: string): boolean {
    return this.invitations.some((i) => i.personRef === personRef && this.isLive(i));
  }
  async upsertEventResponse(input: { eventId: string; personRef: string; reponse: EventResponseKind; personnes: number; now: Date }): Promise<"SAVED" | "GONE"> {
    if (!this.hasLiveInvitation(input.personRef)) return "GONE";
    const existing = this.eventResponses.find((r) => r.eventId === input.eventId && r.personRef === input.personRef);
    if (existing) {
      existing.reponse = input.reponse;
      existing.personnes = input.personnes;
      existing.respondedAt = input.now;
    } else {
      this.eventResponses.push({ eventId: input.eventId, personRef: input.personRef, reponse: input.reponse, personnes: input.personnes, respondedAt: input.now });
    }
    return "SAVED";
  }
  async findEventResponse(eventId: string, personRef: string) {
    const r = this.eventResponses.find((x) => x.eventId === eventId && x.personRef === personRef);
    return r ? { personRef: r.personRef, reponse: r.reponse, personnes: r.personnes, respondedAt: r.respondedAt } : null;
  }
  async listEventResponsesFor(eventId: string, personRefs: string[]): Promise<ExternalEventResponseRow[]> {
    return this.eventResponses.filter((r) => r.eventId === eventId && personRefs.includes(r.personRef)).map((r) => ({ personRef: r.personRef, reponse: r.reponse, personnes: r.personnes, respondedAt: r.respondedAt }));
  }
  async eventExternalTotals(eventId: string): Promise<ExternalTotals> {
    const by = new Map<string, { repondants: number; personnes: number }>();
    for (const r of this.eventResponses.filter((x) => x.eventId === eventId)) {
      const row = by.get(r.reponse) ?? { repondants: 0, personnes: 0 };
      row.repondants += 1;
      row.personnes += r.personnes;
      by.set(r.reponse, row);
    }
    for (const t of this.erasedTotals.filter((x) => x.targetType === "EVENEMENT" && x.targetId === eventId)) {
      const row = by.get(t.kind) ?? { repondants: 0, personnes: 0 };
      row.repondants += t.responders;
      row.personnes += t.persons;
      by.set(t.kind, row);
    }
    return { lignes: [...by.entries()].sort(([x], [y]) => x.localeCompare(y)).map(([kind, v]) => ({ kind: kind as ExternalTotals["lignes"][number]["kind"], ...v })) };
  }
  async savePollAnswer(input: { pollId: string; personRef: string; anonymous: boolean; lines: PollLine[]; now: Date }): Promise<PollSaveOutcome | "GONE"> {
    if (!this.hasLiveInvitation(input.personRef)) return "GONE";
    const poll = this.pollRepo.polls.find((p) => p.id === input.pollId);
    if (!poll || poll.closedAt !== null || poll.sealedAt !== null || poll.endsAt.getTime() <= input.now.getTime()) return "CLOSED";
    const existing = this.participations.find((p) => p.pollId === input.pollId && p.personRef === input.personRef);
    if (input.anonymous) {
      const id = existing?.id ?? randomUUID();
      const envelope = this.pollRepo.codec.seal(input.pollId, id, input.lines.map((l) => ({ ...l })));
      if (existing) existing.envelope = envelope;
      else this.participations.push({ id, pollId: input.pollId, personRef: input.personRef, envelope });
      return "SAVED";
    }
    this.answers = this.answers.filter((a) => !(a.pollId === input.pollId && a.personRef === input.personRef));
    for (const l of input.lines) this.answers.push({ pollId: input.pollId, personRef: input.personRef, optionId: l.optionId, value: l.value });
    if (!existing) this.participations.push({ id: randomUUID(), pollId: input.pollId, personRef: input.personRef, envelope: null });
    return "SAVED";
  }
  async findPollAnswer(input: { pollId: string; personRef: string; anonymous: boolean }) {
    const mine = this.participations.find((p) => p.pollId === input.pollId && p.personRef === input.personRef);
    if (input.anonymous) return mine?.envelope ? this.pollRepo.codec.open(mine.envelope, input.pollId, mine.id) : null;
    if (!mine) return null;
    return this.answers.filter((a) => a.pollId === input.pollId && a.personRef === input.personRef).map((a) => ({ optionId: a.optionId, value: a.value }));
  }
  async listPollParticipantsAmong(pollId: string, personRefs: string[]) {
    return this.participations.filter((p) => p.pollId === pollId && personRefs.includes(p.personRef)).map((p) => p.personRef);
  }
  async listPollAnswersFor(pollId: string, personRefs: string[]): Promise<ExternalPollAnswerRow[]> {
    return this.answers.filter((a) => a.pollId === pollId && personRefs.includes(a.personRef)).map((a) => ({ ...a }));
  }
  async pollExternalParticipantCount(pollId: string) {
    const erased = this.erasedTotals.filter((t) => t.targetType === "SONDAGE" && t.targetId === pollId && t.kind === "PARTICIPANT").reduce((n, t) => n + t.responders, 0);
    return this.participations.filter((p) => p.pollId === pollId).length + erased;
  }
  private addErased(targetType: InvitationTarget, targetId: string, kind: string, persons: number) {
    const row = this.erasedTotals.find((t) => t.targetType === targetType && t.targetId === targetId && t.kind === kind);
    if (row) {
      row.responders += 1;
      row.persons += persons;
    } else {
      this.erasedTotals.push({ targetType, targetId, kind, responders: 1, persons });
    }
  }

  // --- Effacement ----------------------------------------------------------------------------------------------
  async eraseInvitation(id: string, options: EraseOptions) {
    const i = this.invitations.find((x) => x.id === id);
    if (!i || i.deletedAt !== null) return false;
    const ref = i.personRef;
    if (ref) {
      if (i.targetType === "EVENEMENT") {
        const response = this.eventResponses.find((r) => r.eventId === i.targetId && r.personRef === ref);
        if (response && !options.deleteAnswers) this.addErased("EVENEMENT", i.targetId, response.reponse, response.personnes);
        this.eventResponses = this.eventResponses.filter((r) => !(r.eventId === i.targetId && r.personRef === ref));
      } else {
        if (this.participations.some((p) => p.pollId === i.targetId && p.personRef === ref) && !options.deleteAnswers) this.addErased("SONDAGE", i.targetId, "PARTICIPANT", 1);
        this.participations = this.participations.filter((p) => !(p.pollId === i.targetId && p.personRef === ref));
        if (options.deleteAnswers) {
          this.answers = this.answers.filter((a) => !(a.pollId === i.targetId && a.personRef === ref));
        } else {
          // Reponses conservees : un identifiant aleatoire PAR LIGNE.
          for (const a of this.answers) if (a.pollId === i.targetId && a.personRef === ref) a.personRef = randomUUID();
        }
      }
    }
    // Toutes les invitations de CETTE personne pour cet element (remplacees comprises) perdent leurs donnees.
    for (const other of this.invitations) {
      if (other.deletedAt !== null) continue;
      if (other.id !== id && !(ref !== null && other.targetType === i.targetType && other.targetId === i.targetId && other.personRef === ref)) continue;
      other.deletedAt = options.now;
      other.emailEnc = null;
      other.emailHash = null;
      other.emailCanonHash = null;
      other.emailDomainHash = null;
      other.displayName = null;
      other.personRef = null;
      other.tokenEnc = null;
    }
    return true;
  }
  async listEraseDue(now: Date, delayMs: number, limit: number) {
    return this.invitations
      .filter((i) => {
        if (i.deletedAt !== null) return false;
        const end = this.elementEnd(i.targetType, i.targetId);
        return end === null || end.getTime() + delayMs <= now.getTime();
      })
      .slice(0, limit)
      .map((i) => ({ ...i }));
  }

  async purgeOrphanResponses() {
    const referenced = (ref: string) => this.invitations.some((i) => i.deletedAt === null && i.personRef === ref);
    const before = this.eventResponses.length + this.participations.length;
    this.eventResponses = this.eventResponses.filter((r) => referenced(r.personRef));
    this.participations = this.participations.filter((p) => referenced(p.personRef));
    return before - this.eventResponses.length - this.participations.length;
  }
  async purgeStale(now: Date, retentionMs: number) {
    const cutoff = now.getTime() - retentionMs;
    const before = this.invitations.length;
    this.invitations = this.invitations.filter((i) => !(i.deletedAt !== null && i.deletedAt.getTime() < cutoff));
    const linksBefore = this.links.length;
    this.links = this.links.filter((l) => !((l.disabledAt !== null && l.disabledAt.getTime() < cutoff) || (l.expiresAt !== null && l.expiresAt.getTime() < cutoff)));
    return { invitations: before - this.invitations.length, links: linksBefore - this.links.length };
  }
}
