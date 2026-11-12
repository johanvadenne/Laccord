import { randomUUID } from "node:crypto";
import { claimAndDeliver, sweepEach } from "./deliveryEngine";
import { deriveEventStatus, responseWindow } from "./eventLifecycle";
import { effectivePersonnesMax, validatePersonnes } from "./eventValidation";
import type {
  ExternalAccessRepository,
  ExternalInvitation,
  ExternalTotals,
  InvitationMailState,
  InvitationQuotaExceeded,
  InvitationStatus,
  InvitationTarget,
  PublicLink,
  PublicLinkStatus,
  PublicLinkTarget,
} from "./externalAccess";
import {
  canInviteToEvent,
  canInviteToPoll,
  canManagePublicLinks,
  cleanDisplayName,
  ERASE_DELAY_MS,
  eraseDueAt,
  EXTERNAL_PERSONNES_MAX,
  INVITATION_QUOTA_WINDOWS,
  INVITATIONS_MAX_ACTIVE_PER_ELEMENT,
  INVITATIONS_MAX_PER_ACCOUNT_PER_DAY,
  INVITATIONS_MAX_PER_DOMAIN_PER_DAY,
  INVITATIONS_MAX_PER_GROUP_PER_DAY,
  INVITATIONS_MAX_PER_INVITER_PER_HOUR,
  INVITATIONS_MAX_PER_RECIPIENT_PER_DAY,
  invitationStatus,
  isEraseDue,
  isOldEnough,
  JOIN_REQUESTS_MAX_PER_GROUP_PER_HOUR,
  linkStatus,
  LINKS_MAX_ACTIVE_PER_TARGET,
  MAIL_CLAIM_RETRY_MS,
  mailState,
  STALE_RETENTION_MS,
  validateLinkExpiry,
} from "./externalAccessLifecycle";
import { neutralMailError, renderInvitationEmail, type ExternalAccessSchedulerPort, type ExternalMailSender } from "./externalMail";
import { invitationEndOf, isInvitable, isPubliclyVisible, loadElement, type ElementRepos, type LoadedElement } from "./externalTargets";
import { listActiveMemberships } from "./groupRecipients";
import type { NotificationService } from "./notificationService";
import { isActiveMember, isProjectClosed, PROJECT_CLOSED_MESSAGE } from "./permissions";
import { validateAnswer, type AnswerEntry } from "./pollValidation";
import type { AuthRepository, GroupRepository, ModerationRepository, ProjectRepository } from "./repositories";
import {
  decryptEmail,
  decryptPendingToken,
  emailHashes,
  encryptEmail,
  encryptPendingToken,
  generateToken as defaultGenerateToken,
  hashEmail,
  hashToken,
  isWellFormedToken,
  normalizeEmail,
  tokenHashes,
  type TokenKeys,
} from "../lib/publicToken";
import { hashCanonicalEmail, hashEmailDomain, issueOptOutToken, readOptOutToken } from "../lib/emailCanonical";
import { SlidingWindows } from "../lib/slidingWindows";
import {
  fail,
  ok,
  type AnnouncementLevel,
  type EventCategory,
  type EventDisplayStatus,
  type EventResponseKind,
  type Group,
  type Membership,
  type PollFormat,
  type PollLine,
  type PollOption,
  type Result,
} from "./types";

/**
 * Tranche 12 : accès des personnes extérieures (liens publics en lecture seule et invitations personnelles).
 *
 * Décisions (gan-harness/generator-state.md) :
 *  - AUCUN jeton en clair en base : empreintes HMAC (clé PUBLIC_TOKEN_KEY) ; le jeton d'invitation n'existe chiffré que le temps de l'envoi ;
 *  - toute résolution d'un jeton inconnu / expiré / désactivé / remplacé / mal formé donne la MÊME issue neutre `UNAVAILABLE` ;
 *  - les droits de l'organisateur sont relus à chaque action ET à l'envoi différé ;
 *  - les réponses des invités portent `personRef` (jamais l'invitation) ; pour un sondage anonyme, la participation référence la
 *    personne et le bulletin n'a aucune clé vers elle (HMAC avec la clé des bulletins, scellement à la clôture : tranche 11) ;
 *  - une réponse d'événement d'un invité est INFORMATIVE : elle n'occupe aucune place (places et liste d'attente restent ceux des membres).
 */

export const UNAVAILABLE = "UNAVAILABLE" as const;

export type LinkManageError = "FORBIDDEN" | "NOT_FOUND";
export type CreateLinkError = LinkManageError | "INVALID_INPUT" | "TOO_MANY_LINKS";
export type DisableLinkError = LinkManageError | "ALREADY_DISABLED";
export type InviteError = LinkManageError | "INVALID_INPUT" | "PROJECT_CLOSED" | "ELEMENT_ENDED" | "TOO_MANY_INVITATIONS" | "REFUSED" | "TOO_NEW";
export type RevokeInvitationError = LinkManageError | "ALREADY_REVOKED";
export type RespondInvitationError = typeof UNAVAILABLE | "INVALID_INPUT" | "PROJECT_CLOSED" | "RESPONSES_CLOSED" | "OPTION_NOT_FOUND" | "MULTIPLE_NOT_ALLOWED";
export type JoinFromLinkError = typeof UNAVAILABLE | "SUSPENDED" | "EXCLUDED" | "REQUEST_REFUSED" | "TOO_MANY_REQUESTS";

export interface PublicLinkSummary {
  id: string;
  targetType: PublicLinkTarget;
  targetId: string;
  statut: PublicLinkStatus;
  expiresAt: Date | null;
  createdAt: Date;
  disabledAt: Date | null;
}

/** Ce que voit une personne SANS compte par un lien public : l'élément, rien d'autre (aucun nom, aucun compteur, aucune interaction). */
export interface PublicLinkView {
  kind: PublicLinkTarget;
  groupName: string;
  titre: string;
  texte: string | null;
  niveau: AnnouncementLevel | null;
  publishedAt: Date | null;
  categorie: EventCategory | null;
  startsAt: Date | null;
  endsAt: Date | null;
  lieu: string | null;
  statut: EventDisplayStatus | null;
}

export interface InvitationSummary {
  id: string;
  targetType: InvitationTarget;
  targetId: string;
  /** Adresse en clair, réservée aux organisateurs de l'élément ; `null` si révoquée (l'adresse est alors effacée). */
  email: string | null;
  displayName: string | null;
  statut: InvitationStatus;
  mail: InvitationMailState;
  createdAt: Date;
  expiresAt: Date;
  aRepondu: boolean;
  /** Événement : la réponse. */
  reponse: { reponse: EventResponseKind; personnes: number } | null;
  /** Sondage NOMINATIF : les choix. Jamais pour un sondage anonyme (pas de lien entre une personne et son bulletin). */
  choix: PollLine[] | null;
}

export interface InvitationView {
  kind: InvitationTarget;
  groupName: string;
  inviterName: string | null;
  recipientName: string | null;
  event: {
    titre: string;
    description: string | null;
    categorie: EventCategory;
    startsAt: Date;
    endsAt: Date | null;
    lieu: string | null;
    statut: EventDisplayStatus;
    canRespond: boolean;
    closesAt: Date;
    personnesMax: number;
    reponse: { reponse: EventResponseKind; personnes: number } | null;
  } | null;
  poll: {
    question: string;
    format: PollFormat;
    multiple: boolean;
    anonyme: boolean;
    endsAt: Date;
    options: PollOption[];
    canRespond: boolean;
    aRepondu: boolean;
    /** Nominatif : ses choix. Anonyme : ses choix tant que le sondage n'est pas scellé (sinon `null` : « vous aviez répondu »). */
    reponses: PollLine[] | null;
  } | null;
}

export interface ExternalAccessService {
  // --- Organisateurs (authentifiés) ---
  createLink(input: { requestingUserId: string; targetType: PublicLinkTarget; targetId: string; expiresAt?: Date | null; now: Date }): Promise<Result<{ link: PublicLinkSummary; token: string; url: string }, CreateLinkError>>;
  listLinks(input: { requestingUserId: string; targetType: PublicLinkTarget; targetId: string; now: Date }): Promise<Result<PublicLinkSummary[], LinkManageError>>;
  disableLink(input: { requestingUserId: string; linkId: string; now: Date }): Promise<Result<PublicLinkSummary, DisableLinkError>>;
  invite(input: { requestingUserId: string; targetType: InvitationTarget; targetId: string; email: string; displayName?: string | null; now: Date }): Promise<Result<InvitationSummary, InviteError>>;
  listInvitations(input: { requestingUserId: string; targetType: InvitationTarget; targetId: string; now: Date }): Promise<Result<InvitationSummary[], LinkManageError>>;
  revokeInvitation(input: { requestingUserId: string; invitationId: string; now: Date }): Promise<Result<InvitationSummary, RevokeInvitationError>>;
  resendInvitation(input: { requestingUserId: string; invitationId: string; now: Date }): Promise<Result<InvitationSummary, InviteError>>;
  // --- Personnes extérieures (sans compte) ---
  readPublicLink(input: { token: string; now: Date }): Promise<Result<PublicLinkView, typeof UNAVAILABLE>>;
  readInvitation(input: { token: string; now: Date }): Promise<Result<InvitationView, typeof UNAVAILABLE>>;
  respond(input: { token: string; now: Date; event?: { reponse: EventResponseKind; personnes?: number }; poll?: AnswerEntry[] }): Promise<Result<InvitationView, RespondInvitationError>>;
  /** « Supprimer mes données » : répond TOUJOURS pareil (aucun oracle) ; n'a d'effet que si le jeton désigne une invitation non effacée (même expirée ou révoquée). */
  eraseMyData(input: { token: string; now: Date }): Promise<{ erased: true }>;
  /** « Ne plus m'écrire » : jeton d'opposition dédié (sans durée) ou jeton d'invitation ; répond TOUJOURS pareil. */
  optOut(input: { token: string; now: Date }): Promise<{ done: true }>;
  /** Totaux des invités extérieurs d'un élément (vivants + totaux anonymes conservés après l'effacement). */
  externalTotals(input: { requestingUserId: string; targetType: InvitationTarget; targetId: string; now: Date }): Promise<Result<ExternalTotals, LinkManageError>>;
  // --- Authentifié : demande d'adhésion depuis un lien public ---
  joinFromPublicLink(input: { token: string; userId: string; now: Date }): Promise<Result<{ groupName: string; statut: Membership["status"] }, JoinFromLinkError>>;
  // --- Tâches ---
  deliverInvitationMail(input: { invitationId: string; now: Date }): Promise<{ delivered: boolean }>;
  eraseIfDue(input: { invitationId: string; now: Date }): Promise<{ erased: boolean }>;
  sweep(input: { now: Date; limit?: number }): Promise<{ mails: number; erased: number; linksLogged: number; purged: number }>;
}

export interface ExternalAccessDeps extends ElementRepos {
  repo: ExternalAccessRepository;
  groupRepo: GroupRepository;
  projectRepo: Pick<ProjectRepository, "findProjectById">;
  authRepo: Pick<AuthRepository, "findUsersByIds">;
  moderationRepo?: Pick<ModerationRepository, "addJournalEntry" | "listSanctionsForGroup">;
  /** Notification des organisateurs quand une personne invitée répond (regroupée, sans adresse). */
  notificationService?: Pick<NotificationService, "emit">;
  pollOptions: { listOptions(pollId: string): Promise<PollOption[]> };
  keys: TokenKeys;
  /** Clé DÉDIÉE de l'opposition (EMAIL_OPTOUT_KEY), jamais tournée : empreintes canoniques et jetons « ne plus m'écrire ». */
  optOutKey: string;
  /** Adresse publique de l'API (en-têtes List-Unsubscribe de l'e-mail) ; défaut : celle du site. */
  apiBaseUrl?: string;
  mailSender: ExternalMailSender;
  scheduler: ExternalAccessSchedulerPort;
  groupJoin: { requestToJoin(input: { groupId: string; userId: string; now: Date }): Promise<Result<Membership, "SUSPENDED" | "EXCLUDED" | "REQUEST_REFUSED">> };
  webBaseUrl: string;
  /** Tirage des jetons (injectable pour les tests). */
  generateToken?: () => string;
}

const neutral = () => fail(UNAVAILABLE, "Ce lien n'est pas disponible.");

export function createExternalAccessService(deps: ExternalAccessDeps): ExternalAccessService {
  const { repo, groupRepo, projectRepo, authRepo, keys, optOutKey } = deps;
  // Demandes d'adhésion par lien public, par groupe et par heure (en mémoire du processus, comme les autres limiteurs).
  const joinWindows = new SlidingWindows(60 * 60 * 1000, 5_000);
  const newToken = deps.generateToken ?? defaultGenerateToken;
  const repos: ElementRepos = { announcementRepo: deps.announcementRepo, eventRepo: deps.eventRepo, pollRepo: deps.pollRepo };

  async function activeMembership(groupId: string, userId: string, now: Date): Promise<Membership | null> {
    const m = await groupRepo.findMembership(userId, groupId, now);
    return isActiveMember(m) ? m : null;
  }

  async function journal(groupId: string, type: Parameters<NonNullable<ExternalAccessDeps["moderationRepo"]>["addJournalEntry"]>[0]["type"], authorUserId: string, resumeJson: Record<string, unknown>, now: Date): Promise<void> {
    await deps.moderationRepo?.addJournalEntry({ groupId, type, authorUserId, resumeJson, now });
  }

  async function projectClosed(projectId: string | null): Promise<boolean> {
    if (!projectId) return false;
    const project = await projectRepo.findProjectById(projectId);
    return project !== null && isProjectClosed(project);
  }

  /**
   * Prévient les organisateurs (l'invitant et l'organisateur / l'auteur, s'ils sont toujours habilités à cet instant) qu'une
   * personne extérieure a répondu : « Invité extérieur : nouvelle réponse à « X » ». Regroupée : une notification par élément et
   * par heure. JAMAIS d'adresse, de nom ni de contenu de réponse. Un échec n'annule pas la réponse.
   */
  async function notifyOrganizers(element: LoadedElement, inviterId: string | null, now: Date): Promise<void> {
    if (!deps.notificationService || element.kind === "ANNONCE") return;
    try {
      const members = await listActiveMemberships(groupRepo, deps.moderationRepo, element.groupId, now);
      const wanted = new Set([...(inviterId ? [inviterId] : []), element.kind === "EVENEMENT" ? element.event.organizerUserId : element.poll.createdByUserId]);
      const recipients = members
        .filter((m) => wanted.has(m.userId) && (element.kind === "EVENEMENT" ? canInviteToEvent(m, element.event) : canInviteToPoll(m)))
        .map((m) => m.userId);
      if (recipients.length === 0) return;
      const id = element.kind === "EVENEMENT" ? element.event.id : element.poll.id;
      await deps.notificationService.emit({
        type: "REPONSE_INVITE_EXTERIEUR",
        actorUserId: null,
        recipientUserIds: recipients,
        groupId: element.groupId,
        lienUrl: `/groupes/${element.groupId}/${element.kind === "EVENEMENT" ? "evenements" : "sondages"}/${id}/invites`,
        important: false,
        dedupKey: `REPONSE_INVITE_EXTERIEUR:${id}:${Math.floor(now.getTime() / 3_600_000)}`,
        groupable: false,
        context: { inviteElementTitre: element.kind === "EVENEMENT" ? element.event.titre : element.poll.question },
        now,
      });
    } catch (err: unknown) {
      // eslint-disable-next-line no-console
      console.error(`[acces-exterieur] notification des organisateurs impossible (${element.kind})`, err instanceof Error ? err.message : "erreur");
    }
  }

  // --- Droits ---------------------------------------------------------------------------------------------------

  /**
   * Droit de partager (lien public) ou d'inviter : relu à CHAQUE appel. Un non-membre ne voit jamais l'élément (même réponse qu'un
   * élément absent). Un LIEN PUBLIC est réservé aux administrateurs et modérateurs (jamais à un simple organisateur d'événement) ;
   * une INVITATION nominative est ouverte aussi à l'organisateur de l'événement.
   */
  async function authorize(element: LoadedElement, userId: string, now: Date, purpose: "link" | "invite"): Promise<Result<Membership, LinkManageError>> {
    const membership = await activeMembership(element.groupId, userId, now);
    if (!membership) return fail("NOT_FOUND", "Élément introuvable.");
    const allowed =
      purpose === "link" || element.kind === "ANNONCE" ? canManagePublicLinks(membership) : element.kind === "EVENEMENT" ? canInviteToEvent(membership, element.event) : canInviteToPoll(membership);
    if (!allowed) {
      return fail("FORBIDDEN", purpose === "link" ? "Seul un administrateur ou un modérateur actif peut gérer les liens publics." : "Seul un administrateur ou un modérateur actif (ou l'organisateur de l'événement) peut inviter des personnes extérieures.");
    }
    return ok(membership);
  }

  function linkSummary(link: PublicLink, now: Date): PublicLinkSummary {
    return { id: link.id, targetType: link.targetType, targetId: link.targetId, statut: linkStatus(link, now), expiresAt: link.expiresAt, createdAt: link.createdAt, disabledAt: link.disabledAt };
  }

  // --- Invitations : résumé pour les organisateurs ----------------------------------------------------------------

  async function summarize(list: ExternalInvitation[], element: LoadedElement, now: Date): Promise<InvitationSummary[]> {
    const end = invitationEndOf(element);
    // Les requêtes portent sur les personnes de LA LISTE (bornée), jamais sur « les 500 premières » d'une table : aucun plafond silencieux.
    const refs = list.flatMap((inv) => (inv.personRef ? [inv.personRef] : []));
    const eventResponses = element.kind === "EVENEMENT" ? await repo.listEventResponsesFor(element.event.id, refs) : [];
    const participants = element.kind === "SONDAGE" ? new Set(await repo.listPollParticipantsAmong(element.poll.id, refs)) : new Set<string>();
    const answers = element.kind === "SONDAGE" && !element.poll.anonyme ? await repo.listPollAnswersFor(element.poll.id, refs) : [];
    return list.map((inv) => {
      const ref = inv.personRef;
      const event = ref ? eventResponses.find((r) => r.personRef === ref) : undefined;
      const choix = ref && element.kind === "SONDAGE" && !element.poll.anonyme ? answers.filter((a) => a.personRef === ref).map((a) => ({ optionId: a.optionId, value: a.value })) : null;
      return {
        id: inv.id,
        targetType: inv.targetType,
        targetId: inv.targetId,
        email: inv.emailEnc ? decryptEmail(inv.emailEnc, keys) : null,
        displayName: inv.displayName,
        statut: invitationStatus(inv, end ?? inv.expiresAt, now),
        mail: mailState(inv),
        createdAt: inv.createdAt,
        expiresAt: end ?? inv.expiresAt,
        aRepondu: !!ref && (event !== undefined || participants.has(ref)),
        reponse: event ? { reponse: event.reponse, personnes: event.personnes } : null,
        choix: choix && choix.length > 0 ? choix : null,
      };
    });
  }

  async function groupName(groupId: string): Promise<string> {
    const group: Group | null = await groupRepo.findGroupById(groupId);
    return group?.name ?? "";
  }

  // --- Création d'une invitation (inviter et renvoyer) --------------------------------------------------------------

  async function createInvitation(input: { requestingUserId: string; element: LoadedElement; email: string; displayName: string | null; now: Date }): Promise<Result<InvitationSummary, InviteError>> {
    const { element, now } = input;
    if (element.kind === "ANNONCE") return fail("INVALID_INPUT", "On n'invite à répondre que pour un événement ou un sondage.");
    const address = normalizeEmail(input.email);
    if (!address.ok) return fail("INVALID_INPUT", "L'adresse e-mail n'est pas valide.");
    if (!isInvitable(element, now)) return fail("ELEMENT_ENDED", element.kind === "EVENEMENT" ? "Cet événement n'est plus ouvert aux invitations (terminé, annulé ou non publié)." : "Ce sondage est terminé : on ne peut plus inviter.");
    if (element.kind === "EVENEMENT" && responseWindow(element.event, now) !== "OUVERTE") {
      return fail("ELEMENT_ENDED", "Les réponses à cet événement sont closes (inscriptions désactivées ou date limite passée).");
    }
    if (await projectClosed(element.projectId)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
    const end = invitationEndOf(element);
    if (!end) return fail("INVALID_INPUT", "Élément non invitable.");

    // Ancienneté minimale (anti-relais de spam : un compte ou un groupe créé pour l'occasion ne peut pas écrire à des inconnus).
    const [inviter] = await authRepo.findUsersByIds([input.requestingUserId]);
    const group = await groupRepo.findGroupById(element.groupId);
    if (!inviter || !group || !isOldEnough(inviter.createdAt, now) || !isOldEnough(group.createdAt, now)) {
      return fail("TOO_NEW", "Les invitations de personnes extérieures sont ouvertes aux comptes et aux groupes créés depuis plus de 24 heures.");
    }

    const token = newToken();
    const outcome = await repo.createInvitation(
      {
        groupId: element.groupId,
        targetType: element.kind,
        targetId: element.kind === "EVENEMENT" ? element.event.id : element.poll.id,
        emailHash: hashEmail(address.value, keys.current),
        emailHashAlternatives: emailHashes(address.value, keys),
        emailEnc: encryptEmail(address.value, keys.current),
        emailCanonHash: hashCanonicalEmail(address.value, optOutKey),
        emailDomainHash: hashEmailDomain(address.value, optOutKey),
        displayName: input.displayName,
        tokenHash: hashToken(token, keys.current),
        tokenEnc: encryptPendingToken(token, keys.current),
        invitedByUserId: input.requestingUserId,
        expiresAt: end,
        now,
      },
      {
        elementMax: INVITATIONS_MAX_ACTIVE_PER_ELEMENT,
        inviterMax: INVITATIONS_MAX_PER_INVITER_PER_HOUR,
        inviterSince: new Date(now.getTime() - INVITATION_QUOTA_WINDOWS.hourMs),
        inviterDayMax: INVITATIONS_MAX_PER_ACCOUNT_PER_DAY,
        inviterDaySince: new Date(now.getTime() - INVITATION_QUOTA_WINDOWS.dayMs),
        groupMax: INVITATIONS_MAX_PER_GROUP_PER_DAY,
        groupSince: new Date(now.getTime() - INVITATION_QUOTA_WINDOWS.dayMs),
        recipientMax: INVITATIONS_MAX_PER_RECIPIENT_PER_DAY,
        recipientSince: new Date(now.getTime() - INVITATION_QUOTA_WINDOWS.dayMs),
        domainMax: INVITATIONS_MAX_PER_DOMAIN_PER_DAY,
        domainSince: new Date(now.getTime() - INVITATION_QUOTA_WINDOWS.dayMs),
      },
    );
    if ("exceeded" in outcome) {
      // Refus qui parlent du DESTINATAIRE (opposition, plafond par adresse ou par domaine, tous groupes confondus) : l'organisateur reçoit
      // la même réponse « 201 » que pour une invitation envoyée, sans rien créer ni envoyer. Il ne peut donc pas sonder la liste
      // d'opposition ni les invitations que d'autres groupes ont adressées à cette personne.
      if (outcome.exceeded === "OPTED_OUT" || outcome.exceeded === "RECIPIENT_DAILY" || outcome.exceeded === "DOMAIN_DAILY") {
        return ok(decoySummary(element, address.value, input.displayName, end, now));
      }
      return fail(...refusal(outcome.exceeded));
    }
    const created = outcome.created;
    await journal(created.groupId, "INVITATION_EXTERIEURE_ENVOYEE", input.requestingUserId, { cible: created.targetType, cibleId: created.targetId }, now);
    // Un échec de planification n'annule pas l'invitation : le balayage reprend les envois en attente.
    try {
      await deps.scheduler.enqueueMail(created.id);
      await deps.scheduler.scheduleErase(created.id, eraseDueAt(end));
    } catch (err: unknown) {
      // eslint-disable-next-line no-console
      console.error(`[acces-exterieur] planification impossible pour l'invitation ${created.id}`, err instanceof Error ? err.message : "erreur");
    }
    const [summary] = await summarize([created], element, now);
    if (!summary) throw new Error("summarize doit renvoyer un élément par invitation");
    return ok(summary);
  }

  /** Résumé d'apparence identique à celui d'une invitation créée, pour un refus qui ne doit rien révéler du destinataire. N'existe nulle part en base. */
  function decoySummary(element: Exclude<LoadedElement, { kind: "ANNONCE" }>, email: string, displayName: string | null, end: Date, now: Date): InvitationSummary {
    return {
      id: randomUUID(),
      targetType: element.kind,
      targetId: element.kind === "EVENEMENT" ? element.event.id : element.poll.id,
      email,
      displayName,
      statut: "ACTIVE",
      mail: "EN_ATTENTE",
      createdAt: now,
      expiresAt: end,
      aRepondu: false,
      reponse: null,
      choix: null,
    };
  }

  /** Refus qui ne concernent PAS le destinataire (plafonds de l'élément, de l'invitant, du groupe) : message explicite. */
  function refusal(exceeded: InvitationQuotaExceeded): ["TOO_MANY_INVITATIONS" | "REFUSED", string] {
    switch (exceeded) {
      case "ELEMENT":
        return ["TOO_MANY_INVITATIONS", `Cet élément a déjà ${INVITATIONS_MAX_ACTIVE_PER_ELEMENT} invitations actives. Révoquez-en avant d'en envoyer d'autres.`];
      case "INVITER_HOURLY":
        return ["TOO_MANY_INVITATIONS", `Vous avez déjà envoyé ${INVITATIONS_MAX_PER_INVITER_PER_HOUR} invitations dans l'heure. Réessayez un peu plus tard.`];
      case "INVITER_DAILY":
        return ["TOO_MANY_INVITATIONS", `Vous avez déjà envoyé ${INVITATIONS_MAX_PER_ACCOUNT_PER_DAY} invitations dans la journée (tous groupes confondus). Réessayez demain.`];
      case "GROUP_DAILY":
        return ["TOO_MANY_INVITATIONS", `Le groupe a déjà envoyé ${INVITATIONS_MAX_PER_GROUP_PER_DAY} invitations dans la journée. Réessayez demain.`];
      case "RECIPIENT_DAILY":
      case "DOMAIN_DAILY":
      case "OPTED_OUT":
        // Inatteignable depuis createInvitation (réponse identique à un succès) ; message neutre par sécurité.
        return ["REFUSED", "Cette adresse ne peut pas recevoir d'invitation pour le moment."];
    }
  }

  // --- Résolution d'un jeton d'invitation -------------------------------------------------------------------------

  interface Resolved {
    inv: ExternalInvitation;
    element: LoadedElement;
    end: Date;
    status: InvitationStatus;
  }

  /**
   * L'invitation doit être ACTIVE (ni remplacée, ni révoquée, ni expirée, ni effacée) : toute autre issue = `null` (réponse
   * neutre, la même pour un jeton inconnu). Lecture, réponse, effacement et opposition suivent la MÊME règle : aucun point d'accès ne
   * distingue un jeton expiré ou révoqué d'un jeton inconnu. Après la fin de l'élément, les données sont effacées automatiquement
   * (J+30, voir sweep / eraseIfDue). La recherche est toujours faite, même pour un jeton mal formé (temps comparable).
   */
  async function resolveInvitation(token: unknown, now: Date): Promise<Resolved | null> {
    const probe = typeof token === "string" ? token.slice(0, 512) : "";
    const hashes = tokenHashes(probe, keys);
    const inv = await repo.findInvitationByHashes(hashes);
    if (!inv || !isWellFormedToken(token)) return null;
    if (inv.tokenHash !== hashes[0]) await repo.replaceInvitationHash(inv.id, inv.tokenHash, hashes[0] ?? inv.tokenHash).catch(() => undefined);
    const element = await loadElement(repos, inv.targetType, inv.targetId);
    if (!element || element.groupId !== inv.groupId || element.kind === "ANNONCE") return null;
    const end = invitationEndOf(element);
    if (!end) return null;
    const status = invitationStatus(inv, end, now);
    if (status !== "ACTIVE") return null;
    if (element.kind === "EVENEMENT" && element.event.status !== "PUBLIE") return null;
    // Droits de l'invitant relus aussi à la LECTURE (pas seulement à l'envoi) : rétrogradé, exclu ou suspendu, ses invitations NON
    // répondues sont révoquées (une personne qui a déjà répondu garde la main sur sa réponse jusqu'à la fin).
    if (!(await inviterStillAllowed(inv, element, now)) && !(await hasAnswered(inv, element))) {
      await repo.revokeInvitation(inv.id, now).catch(() => undefined);
      return null;
    }
    return { inv, element, end, status };
  }

  async function inviterStillAllowed(inv: ExternalInvitation, element: LoadedElement, now: Date): Promise<boolean> {
    if (!inv.invitedByUserId || element.kind === "ANNONCE") return false;
    const membership = await activeMembership(inv.groupId, inv.invitedByUserId, now);
    return membership !== null && (element.kind === "EVENEMENT" ? canInviteToEvent(membership, element.event) : canInviteToPoll(membership));
  }

  async function hasAnswered(inv: ExternalInvitation, element: LoadedElement): Promise<boolean> {
    const ref = inv.personRef;
    if (!ref) return false;
    if (element.kind === "EVENEMENT") return (await repo.findEventResponse(element.event.id, ref)) !== null;
    if (element.kind === "SONDAGE") return (await repo.listPollParticipantsAmong(element.poll.id, [ref])).length > 0;
    return false;
  }

  interface ResolvedLink {
    link: PublicLink;
    element: LoadedElement;
  }

  /**
   * Lien public utilisable : jeton bien formé et connu, actif, élément visible, ET créateur toujours administrateur ou modérateur actif
   * (sinon le lien est désactivé et répond comme un lien inconnu). L'empreinte est réécrite avec la clé COURANTE à la première lecture
   * après une rotation (comme pour les invitations) : voir PUBLIC_TOKEN_KEY_PREVIOUS dans .env.prod.example.
   */
  async function resolveLink(token: unknown, now: Date): Promise<ResolvedLink | null> {
    const probe = typeof token === "string" ? token.slice(0, 512) : "";
    const hashes = tokenHashes(probe, keys);
    const link = await repo.findLinkByHashes(hashes);
    if (!link || !isWellFormedToken(token)) return null;
    if (link.tokenHash !== hashes[0]) await repo.replaceLinkHash(link.id, link.tokenHash, hashes[0] ?? link.tokenHash).catch(() => undefined);
    if (linkStatus(link, now) !== "ACTIF") return null;
    const element = await loadElement(repos, link.targetType, link.targetId);
    if (!element || element.groupId !== link.groupId || !isPubliclyVisible(element, now)) return null;
    const creator = await activeMembership(link.groupId, link.createdByUserId, now);
    if (!canManagePublicLinks(creator)) {
      const disabled = await repo.disableLink(link.id, null, now).catch(() => null);
      if (disabled) await journal(link.groupId, "LIEN_PUBLIC_DESACTIVE", link.createdByUserId, { linkId: link.id, cible: link.targetType, cibleId: link.targetId, motif: "DROITS_PERDUS" }, now).catch(() => undefined);
      return null;
    }
    return { link, element };
  }

  async function personName(userId: string): Promise<string | null> {
    const [user] = await authRepo.findUsersByIds([userId]);
    return user?.name ?? null;
  }

  async function buildInvitationView(r: Resolved, now: Date): Promise<InvitationView> {
    const { inv, element } = r;
    const ref = inv.personRef;
    const closedProject = await projectClosed(element.projectId);
    const base = { groupName: await groupName(inv.groupId), inviterName: inv.invitedByUserId ? await personName(inv.invitedByUserId) : null, recipientName: inv.displayName };
    if (element.kind === "EVENEMENT") {
      const e = element.event;
      const own = ref ? await repo.findEventResponse(e.id, ref) : null;
      return {
        kind: "EVENEMENT",
        ...base,
        event: {
          titre: e.titre,
          description: e.description,
          categorie: e.categorie,
          startsAt: e.startsAt,
          endsAt: e.endsAt,
          lieu: e.lieu,
          statut: deriveEventStatus(e, now),
          canRespond: !closedProject && responseWindow(e, now) === "OUVERTE",
          closesAt: e.repondreAvant ?? e.startsAt,
          personnesMax: Math.min(effectivePersonnesMax(e), EXTERNAL_PERSONNES_MAX),
          reponse: own ? { reponse: own.reponse, personnes: own.personnes } : null,
        },
        poll: null,
      };
    }
    if (element.kind !== "SONDAGE") throw new Error("invitation vers une annonce");
    const p = element.poll;
    const options = await deps.pollOptions.listOptions(p.id);
    const reponses = ref ? await repo.findPollAnswer({ pollId: p.id, personRef: ref, anonymous: p.anonyme }) : null;
    const participated = ref ? (await repo.listPollParticipantsAmong(p.id, [ref])).length > 0 : false;
    return {
      kind: "SONDAGE",
      ...base,
      event: null,
      poll: { question: p.question, format: p.format, multiple: p.multiple, anonyme: p.anonyme, endsAt: p.endsAt, options, canRespond: !closedProject, aRepondu: participated || reponses !== null, reponses },
    };
  }

  // --- Effacement -------------------------------------------------------------------------------------------------

  async function erase(inv: ExternalInvitation, element: LoadedElement | null, now: Date): Promise<boolean> {
    const end = element ? invitationEndOf(element) : null;
    const running = end !== null && end.getTime() > now.getTime();
    return repo.eraseInvitation(inv.id, { deleteAnswers: running, now });
  }

  return {
    // =================================================================== Liens publics
    async createLink({ requestingUserId, targetType, targetId, expiresAt, now }) {
      const element = await loadElement(repos, targetType, targetId);
      if (!element) return fail("NOT_FOUND", "Élément introuvable.");
      const allowed = await authorize(element, requestingUserId, now, "link");
      if (!allowed.ok) return allowed;
      if (!isPubliclyVisible(element, now)) {
        return fail("INVALID_INPUT", element.kind === "ANNONCE" ? "Seule une annonce en cours peut avoir un lien public (pas une annonce programmée, retirée ou archivée)." : "Seul un événement publié ou annulé peut avoir un lien public.");
      }
      const expiry = validateLinkExpiry(expiresAt, now);
      if (!expiry.ok) return expiry;
      const token = newToken();
      const created = await repo.createLinkWithinQuota(
        { groupId: element.groupId, targetType, targetId, tokenHash: hashToken(token, keys.current), createdByUserId: requestingUserId, expiresAt: expiry.value, now },
        LINKS_MAX_ACTIVE_PER_TARGET,
      );
      if ("exceeded" in created) return fail("TOO_MANY_LINKS", `Cet élément a déjà ${LINKS_MAX_ACTIVE_PER_TARGET} liens publics actifs. Désactivez-en avant d'en créer d'autres.`);
      // Journal : la cible et l'échéance, JAMAIS le jeton.
      await journal(element.groupId, "LIEN_PUBLIC_CREE", requestingUserId, { linkId: created.id, cible: targetType, cibleId: targetId, expiresAt: expiry.value?.toISOString() ?? null }, now);
      return ok({ link: linkSummary(created, now), token, url: `${deps.webBaseUrl}/p/${token}` });
    },

    async listLinks({ requestingUserId, targetType, targetId, now }) {
      const element = await loadElement(repos, targetType, targetId);
      if (!element) return fail("NOT_FOUND", "Élément introuvable.");
      const allowed = await authorize(element, requestingUserId, now, "link");
      if (!allowed.ok) return allowed;
      const links = await repo.listLinks(targetType, targetId);
      return ok(links.map((l) => linkSummary(l, now)));
    },

    async disableLink({ requestingUserId, linkId, now }) {
      const link = await repo.findLinkById(linkId);
      if (!link) return fail("NOT_FOUND", "Lien introuvable.");
      const element = await loadElement(repos, link.targetType, link.targetId);
      // Élément disparu : on vérifie quand même l'appartenance au groupe du lien.
      const membership = await activeMembership(link.groupId, requestingUserId, now);
      if (!membership) return fail("NOT_FOUND", "Lien introuvable.");
      const allowed = element ? await authorize(element, requestingUserId, now, "link") : canManagePublicLinks(membership) ? ok(membership) : fail("FORBIDDEN", "Seul un administrateur ou un modérateur actif peut désactiver ce lien.");
      if (!allowed.ok) return allowed;
      const disabled = await repo.disableLink(link.id, requestingUserId, now);
      if (!disabled) return fail("ALREADY_DISABLED", "Ce lien est déjà désactivé.");
      await journal(link.groupId, "LIEN_PUBLIC_DESACTIVE", requestingUserId, { linkId: link.id, cible: link.targetType, cibleId: link.targetId }, now);
      return ok(linkSummary(disabled, now));
    },

    async readPublicLink({ token, now }) {
      const resolved = await resolveLink(token, now);
      if (!resolved) return neutral();
      const { link, element } = resolved;
      const group = await groupName(link.groupId);
      if (element.kind === "ANNONCE") {
        const a = element.announcement;
        return ok({ kind: "ANNONCE", groupName: group, titre: a.titre, texte: a.texte, niveau: a.niveau, publishedAt: a.publishAt, categorie: null, startsAt: null, endsAt: null, lieu: null, statut: null });
      }
      if (element.kind !== "EVENEMENT") return neutral();
      const e = element.event;
      return ok({
        kind: "EVENEMENT",
        groupName: group,
        titre: e.titre,
        texte: e.description,
        niveau: null,
        publishedAt: null,
        categorie: e.categorie,
        startsAt: e.startsAt,
        endsAt: e.endsAt,
        lieu: e.lieu,
        statut: deriveEventStatus(e, now),
      });
    },

    async joinFromPublicLink({ token, userId, now }) {
      const resolved = await resolveLink(token, now);
      if (!resolved) return neutral();
      const { link } = resolved;
      // Au plus N demandes par groupe et par heure par ce chemin (anti-spam de notifications aux administrateurs).
      if (joinWindows.take(link.groupId, JOIN_REQUESTS_MAX_PER_GROUP_PER_HOUR, now.getTime()) > 0) {
        return fail("TOO_MANY_REQUESTS", "Beaucoup de demandes d'adhésion arrivent à ce groupe en ce moment. Réessayez dans une heure.");
      }
      const joined = await deps.groupJoin.requestToJoin({ groupId: link.groupId, userId, now });
      if (!joined.ok) return joined;
      return ok({ groupName: await groupName(link.groupId), statut: joined.value.status });
    },

    // =================================================================== Invitations (organisateurs)
    async invite({ requestingUserId, targetType, targetId, email, displayName, now }) {
      const element = await loadElement(repos, targetType, targetId);
      if (!element) return fail("NOT_FOUND", "Élément introuvable.");
      const allowed = await authorize(element, requestingUserId, now, "invite");
      if (!allowed.ok) return allowed;
      const name = cleanDisplayName(displayName);
      if (!name.ok) return name;
      return createInvitation({ requestingUserId, element, email, displayName: name.value, now });
    },

    async listInvitations({ requestingUserId, targetType, targetId, now }) {
      const element = await loadElement(repos, targetType, targetId);
      if (!element) return fail("NOT_FOUND", "Élément introuvable.");
      const allowed = await authorize(element, requestingUserId, now, "invite");
      if (!allowed.ok) return allowed;
      return ok(await summarize(await repo.listInvitations(targetType, targetId), element, now));
    },

    async revokeInvitation({ requestingUserId, invitationId, now }) {
      const inv = await repo.findInvitationById(invitationId);
      if (!inv) return fail("NOT_FOUND", "Invitation introuvable.");
      const element = await loadElement(repos, inv.targetType, inv.targetId);
      if (!element) return fail("NOT_FOUND", "Invitation introuvable.");
      const allowed = await authorize(element, requestingUserId, now, "invite");
      if (!allowed.ok) return allowed;
      const revoked = await repo.revokeInvitation(inv.id, now);
      if (!revoked) return fail("ALREADY_REVOKED", "Cette invitation n'est plus active.");
      await journal(inv.groupId, "INVITATION_EXTERIEURE_REVOQUEE", requestingUserId, { cible: inv.targetType, cibleId: inv.targetId }, now);
      const [summary] = await summarize([revoked], element, now);
      if (!summary) throw new Error("summarize doit renvoyer un élément par invitation");
      return ok(summary);
    },

    async resendInvitation({ requestingUserId, invitationId, now }) {
      const inv = await repo.findInvitationById(invitationId);
      if (!inv) return fail("NOT_FOUND", "Invitation introuvable.");
      const element = await loadElement(repos, inv.targetType, inv.targetId);
      if (!element) return fail("NOT_FOUND", "Invitation introuvable.");
      const allowed = await authorize(element, requestingUserId, now, "invite");
      if (!allowed.ok) return allowed;
      const email = inv.emailEnc && inv.supersededAt === null && inv.revokedAt === null && inv.deletedAt === null ? decryptEmail(inv.emailEnc, keys) : null;
      if (!email) return fail("INVALID_INPUT", "Cette invitation ne peut plus être renvoyée : invitez de nouveau la personne.");
      // Renvoyer = nouvelle invitation qui REMPLACE l'ancienne (le jeton d'origine n'est pas conservé en clair).
      return createInvitation({ requestingUserId, element, email, displayName: inv.displayName, now });
    },

    // =================================================================== Personnes extérieures
    async readInvitation({ token, now }) {
      const resolved = await resolveInvitation(token, now);
      if (!resolved) return neutral();
      return ok(await buildInvitationView(resolved, now));
    },

    async respond({ token, now, event, poll }) {
      const resolved = await resolveInvitation(token, now);
      if (!resolved || !resolved.inv.personRef) return neutral();
      const { inv, element } = resolved;
      const personRef = inv.personRef as string;
      if (await projectClosed(element.projectId)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);

      if (element.kind === "EVENEMENT") {
        if (!event) return fail("INVALID_INPUT", "Indiquez votre réponse.");
        if (responseWindow(element.event, now) !== "OUVERTE") {
          return fail("RESPONSES_CLOSED", "Les réponses à cet événement sont closes.");
        }
        if (event.reponse !== "VIENT" && event.reponse !== "PEUT_ETRE" && event.reponse !== "NE_VIENT_PAS") return fail("INVALID_INPUT", "Réponse inconnue.");
        let personnes = 1;
        if (event.reponse !== "NE_VIENT_PAS") {
          const n = validatePersonnes(event.personnes ?? 1, Math.min(effectivePersonnesMax(element.event), EXTERNAL_PERSONNES_MAX));
          if (!n.ok) return n;
          personnes = n.value;
        }
        // L'écriture se fait sous un verrou de lecture de l'invitation vivante : une suppression concurrente l'emporte proprement.
        if ((await repo.upsertEventResponse({ eventId: element.event.id, personRef, reponse: event.reponse, personnes, now })) === "GONE") return neutral();
        await repo.touchResponded(inv.id, now);
      } else if (element.kind === "SONDAGE") {
        if (!poll) return fail("INVALID_INPUT", "Indiquez votre réponse.");
        const options = await deps.pollOptions.listOptions(element.poll.id);
        const lines = validateAnswer({ format: element.poll.format, multiple: element.poll.multiple, options, reponses: poll });
        if (!lines.ok) return lines;
        const saved = await repo.savePollAnswer({ pollId: element.poll.id, personRef, anonymous: element.poll.anonyme, lines: lines.value, now });
        if (saved === "CLOSED" || saved === "GONE") return neutral();
        // Sondage anonyme : AUCUN horodatage sur l'invitation (comme la participation, il ne doit rien rapprocher d'un bulletin).
        if (!element.poll.anonyme) await repo.touchResponded(inv.id, now);
      } else {
        return neutral();
      }
      await notifyOrganizers(element, inv.invitedByUserId, now);
      return ok(await buildInvitationView(resolved, now));
    },

    async eraseMyData({ token, now }) {
      // Aucun oracle : la réponse est la même pour tout jeton. L'effacement vaut pour toute invitation NON EFFACÉE désignée par le jeton,
      // y compris expirée, révoquée ou remplacée (le droit de faire supprimer ses données ne s'éteint pas avec le lien).
      if (isWellFormedToken(token)) {
        const inv = await repo.findInvitationByHashes(tokenHashes(token, keys));
        if (inv && inv.deletedAt === null) await erase(inv, await loadElement(repos, inv.targetType, inv.targetId), now);
      }
      return { erased: true as const };
    },

    async optOut({ token, now }) {
      // Jeton d'opposition dédié (dans chaque e-mail, sans durée) : l'empreinte canonique qu'il porte rejoint la liste d'opposition.
      const canon = readOptOutToken(token, optOutKey);
      if (canon) {
        await repo.optOut(canon, now);
        return { done: true as const };
      }
      // Jeton d'invitation (anciens e-mails, page de réponse) : même effet, même après expiration, révocation ou remplacement.
      if (isWellFormedToken(token)) {
        const inv = await repo.findInvitationByHashes(tokenHashes(token, keys));
        if (inv && inv.deletedAt === null && inv.emailCanonHash) {
          await repo.optOut(inv.emailCanonHash, now);
          const fresh = await repo.findInvitationById(inv.id);
          if (fresh && fresh.deletedAt === null) await erase(fresh, await loadElement(repos, fresh.targetType, fresh.targetId), now);
        }
      }
      return { done: true as const };
    },

    async externalTotals({ requestingUserId, targetType, targetId, now }) {
      const element = await loadElement(repos, targetType, targetId);
      if (!element) return fail("NOT_FOUND", "Élément introuvable.");
      const allowed = await authorize(element, requestingUserId, now, "invite");
      if (!allowed.ok) return allowed;
      if (element.kind === "EVENEMENT") return ok(await repo.eventExternalTotals(element.event.id));
      const n = element.kind === "SONDAGE" ? await repo.pollExternalParticipantCount(element.poll.id) : 0;
      return ok({ lignes: [{ kind: "PARTICIPANT" as const, repondants: n, personnes: n }] });
    },

    // =================================================================== Tâches
    async deliverInvitationMail({ invitationId, now }) {
      // `attempted` : l'envoi a vraiment été tenté (seule une tentative réelle compte comme un échec).
      let attempted = false;
      return claimAndDeliver({
        label: "acces-exterieur",
        detail: "invitation",
        partial: "release",
        claim: () => repo.claimMail(invitationId, now, MAIL_CLAIM_RETRY_MS),
        release: (claimed) => repo.releaseMail(claimed.id, now, attempted),
        run: async (claimed) => {
        const element = await loadElement(repos, claimed.targetType, claimed.targetId);
        if (!element || element.kind === "ANNONCE") {
          await repo.revokeInvitation(claimed.id, now);
          return "abandon";
        }
        // Droits relus À L'ENVOI : l'invitant est-il toujours habilité ? Sinon l'invitation est révoquée, rien ne part.
        if (!(await inviterStillAllowed(claimed, element, now)) || !isInvitable(element, now) || (await projectClosed(element.projectId))) {
          await repo.revokeInvitation(claimed.id, now);
          return "abandon";
        }
        const end = invitationEndOf(element);
        if (!end || invitationStatus(claimed, end, now) !== "ACTIVE") {
          return "release";
        }
        const address = claimed.emailEnc ? decryptEmail(claimed.emailEnc, keys) : null;
        const token = claimed.tokenEnc ? decryptPendingToken(claimed.tokenEnc, keys) : null;
        if (!address || !token || !claimed.emailHash) {
          // Rien à envoyer (clé changée sans rotation ou données effacées) : l'invitation reste « à renvoyer ».
          return "release";
        }
        // Opposition posée depuis l'invitation : plus rien ne part (empreinte canonique, clé jamais tournée).
        const canon = claimed.emailCanonHash ?? hashCanonicalEmail(address, optOutKey);
        if (await repo.isOptedOut(canon)) {
          await repo.revokeInvitation(claimed.id, now);
          return "abandon";
        }
        const optToken = issueOptOutToken(canon, optOutKey);
        const mail = renderInvitationEmail({
          targetType: element.kind,
          title: element.kind === "EVENEMENT" ? element.event.titre : element.poll.question,
          when: element.kind === "EVENEMENT" ? element.event.startsAt : element.poll.endsAt,
          lieu: element.kind === "EVENEMENT" ? element.event.lieu : null,
          groupName: await groupName(claimed.groupId),
          inviterName: claimed.invitedByUserId ? await personName(claimed.invitedByUserId) : null,
          recipientName: claimed.displayName,
          anonymous: element.kind === "SONDAGE" && element.poll.anonyme,
          responseUrl: `${deps.webBaseUrl}/i/${token}`,
          optOutUrl: `${deps.webBaseUrl}/ne-plus-ecrire/${optToken}`,
          unsubscribeUrl: `${deps.apiBaseUrl ?? deps.webBaseUrl}/public/opposition/un-clic/${optToken}`,
          eraseUrl: `${deps.webBaseUrl}/i/${token}/supprimer`,
        });
        attempted = true;
        try {
          await deps.mailSender.send({ to: address, ...mail });
        } catch (err: unknown) {
          // L'erreur du transport contient l'adresse : on ne relance qu'un code (voir neutralMailError).
          throw neutralMailError(err);
        }
        return "done";
        },
        // Le jeton chiffré disparaît avec la marque d'envoi (une seule requête). Distribution « au moins une fois » : un arrêt entre
        // l'envoi et cette marque fait renvoyer l'e-mail à la reprise (doublon possible, jamais de perte).
        complete: (claimed) => repo.completeMail(claimed.id, claimed.mailClaimedAt ?? now, now),
      });
    },

    async eraseIfDue({ invitationId, now }) {
      const inv = await repo.findInvitationById(invitationId);
      if (!inv || inv.deletedAt !== null) return { erased: false };
      const element = await loadElement(repos, inv.targetType, inv.targetId);
      const end = element ? invitationEndOf(element) : null;
      if (end && !isEraseDue(end, now)) return { erased: false };
      return { erased: await erase(inv, element, now) };
    },

    async sweep({ now, limit = 50 }) {
      // Chaque élément est traité dans son propre try/catch : une ligne qui échoue (« ligne poison ») ne bloque jamais les suivantes.
      const msg = (err: unknown) => (err instanceof Error ? err.message : "erreur");
      const mails = await sweepEach(
        "acces-exterieur",
        await repo.listMailDue(now, limit, MAIL_CLAIM_RETRY_MS),
        (id) => id,
        async (id) => (await this.deliverInvitationMail({ invitationId: id, now })).delivered,
        (id, err) => `[acces-exterieur] envoi impossible pour l'invitation ${id} ${msg(err)}`,
      );
      const erased = await sweepEach(
        "acces-exterieur",
        await repo.listEraseDue(now, ERASE_DELAY_MS, limit),
        (inv) => inv.id,
        async (inv) => (await this.eraseIfDue({ invitationId: inv.id, now })).erased,
        (inv, err) => `[acces-exterieur] effacement impossible pour l'invitation ${inv.id} ${msg(err)}`,
      );
      let linksLogged = 0;
      for (const link of await repo.listExpiredLinksToLog(now, limit)) {
        try {
          // Journal d'abord, marque ensuite : un journal qui échoue sera réessayé au balayage suivant (jamais perdu).
          await deps.moderationRepo?.addJournalEntry({ groupId: link.groupId, type: "LIEN_PUBLIC_EXPIRE", authorUserId: link.createdByUserId, resumeJson: { linkId: link.id, cible: link.targetType, cibleId: link.targetId, expiresAt: link.expiresAt?.toISOString() ?? null }, now });
          if (await repo.markLinkExpiryLogged(link.id, now)) linksLogged++;
        } catch (err: unknown) {
          // eslint-disable-next-line no-console
          console.error(`[acces-exterieur] journal d'expiration impossible pour le lien ${link.id}`, err instanceof Error ? err.message : "erreur");
        }
      }
      let purged = 0;
      try {
        purged += await repo.purgeOrphanResponses();
        const stale = await repo.purgeStale(now, STALE_RETENTION_MS);
        purged += stale.invitations + stale.links;
      } catch (err: unknown) {
        // eslint-disable-next-line no-console
        console.error("[acces-exterieur] purge impossible", err instanceof Error ? err.message : "erreur");
      }
      return { mails, erased, linksLogged, purged };
    },
  };
}
