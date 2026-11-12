import { resolveMemberNames } from "./memberNames";
import { buildEventIcs, icsFileName } from "./eventIcs";
import {
  canCreateEvent,
  canDecideEvent,
  canEditEvent,
  canManageEvent,
  canProposeEvent,
  canSeeParticipantNames,
  computeRappelAt,
  defaultVisibility,
  deriveEventStatus,
  detectEventChanges,
  eventEnd,
  isEventVisibleTo,
  itineraryUrl,
  responseWindow,
  type ResponseWindow,
} from "./eventLifecycle";
import { eventLink, NOTICE_MAX_PER_HOUR, NOTICE_QUIET_MS, type EventNotifier } from "./eventNotifier";
import { planResponse, promoteFromQueue, queuePosition, seatsTaken, waitingQueue, type RequestedKind, type SeatRow } from "./eventSeats";
import {
  cleanDescription,
  cleanLieu,
  cleanMotif,
  cleanTitle,
  effectivePersonnesMax,
  EVENT_PERSONNES_DEFAULT_MAX,
  validateEventFields,
  validatePersonnes,
  type EventFields,
} from "./eventValidation";
import type { HomeInvalidator } from "./homeInvalidation";
import { parisMonthRange } from "./parisTime";
import { isActiveMember, isProjectClosed, PROJECT_CLOSED_MESSAGE } from "./permissions";
import type {
  AuthRepository,
  EventListSection,
  EventPatch,
  EventRepository,
  EventSeatTotals,
  GroupRepository,
  ModerationRepository,
  ProjectRepository,
} from "./repositories";
import {
  fail,
  ok,
  type CalendarEvent,
  type CalendarEventResponse,
  type EventCategory,
  type EventDisplayStatus,
  type EventParticipantsVisibility,
  type EventResponseKind,
  type Membership,
  type Result,
} from "./types";

/**
 * Tranche 10 : événements et agenda (doc/annonces-evenements-sondages.md §4).
 *
 * Décisions documentées (gan-harness/generator-state.md) :
 *  - fuseau du groupe : Europe/Paris ; `now` est toujours injecté (jamais `new Date()` ici) ;
 *  - créer/modifier/annuler/valider : administrateur ou modérateur actif ; l'organisateur gère le sien ; un membre
 *    simple PROPOSE (statut « en attente de validation », visible de lui et des gestionnaires) ;
 *  - répondre : membre actif, événement publié avec inscription, strictement avant la date limite (ou le début) ;
 *  - places : seules les réponses « Je viens » occupent des places (en personnes), liste d'attente FIFO « first-fit » (une entrée trop grande pour la place libre est sautée) ;
 *    tout ce qui touche aux réponses et aux limites s'écrit sous le verrou consultatif de l'événement ;
 *  - un projet clos refuse la création, la proposition et la modification d'un événement rattaché ; répondre,
 *    annuler et lire restent possibles ;
 *  - les noms des participants ne sont jamais calculés pour un simple membre quand la visibilité est `NOMBRE`.
 */

export type EventError =
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID_INPUT"
  | "PROJECT_CLOSED"
  | "TOO_MANY_EVENTS"
  | "EVENT_FULL"
  | "RESPONSES_CLOSED"
  | "REGISTRATION_DISABLED"
  | "NOT_EDITABLE"
  | "ALREADY_DECIDED"
  | "ALREADY_CANCELLED"
  | "NOT_PUBLISHED";

export type EventAccessError = "FORBIDDEN" | "NOT_FOUND";
export type EventCreateError = EventAccessError | "INVALID_INPUT" | "PROJECT_CLOSED" | "TOO_MANY_EVENTS";
export type EventUpdateError = EventAccessError | "INVALID_INPUT" | "PROJECT_CLOSED" | "NOT_EDITABLE";
export type EventCancelError = EventAccessError | "INVALID_INPUT" | "ALREADY_CANCELLED" | "NOT_EDITABLE";
export type EventValidateError = EventAccessError | "PROJECT_CLOSED" | "ALREADY_DECIDED" | "NOT_EDITABLE";
export type EventRefuseError = EventValidateError | "INVALID_INPUT";
export type EventRespondError = EventAccessError | "INVALID_INPUT" | "EVENT_FULL" | "RESPONSES_CLOSED" | "REGISTRATION_DISABLED" | "NOT_PUBLISHED";
export type EventWithdrawError = EventAccessError | "ALREADY_DECIDED";
export type EventRemoveResponseError = EventAccessError | "NOT_PUBLISHED";
export type EventListError = EventAccessError | "INVALID_INPUT";
export type EventIcsError = EventAccessError | "NOT_PUBLISHED";

/** Plafonds de débit (fenêtres glissantes, horloge injectée). */
export const EVENTS_MAX_PER_AUTHOR_PER_HOUR = 20;
export const PROPOSALS_MAX_PER_AUTHOR_PER_HOUR = 5;
/** Propositions simultanément en attente de validation, par auteur. */
export const PROPOSALS_MAX_OPEN_PER_AUTHOR = 10;
export const LIST_DEFAULT_LIMIT = 20;
export const LIST_MAX_LIMIT = 50;
/** La vue calendrier mensuel lit tout le mois en une page : borne plus haute, toujours bornée. */
export const MONTH_DEFAULT_LIMIT = 100;
export const MONTH_MAX_LIMIT = 200;
const HOUR_MS = 60 * 60 * 1000;

export interface EventSummary {
  event: CalendarEvent;
  status: EventDisplayStatus;
  projectName: string | null;
  organisateurNom: string | null;
  totals: EventSeatTotals;
  /** `null` = places illimitées. */
  placesRestantes: number | null;
  complet: boolean;
  maReponse: { reponse: EventResponseKind; personnes: number; positionAttente: number | null } | null;
  itineraireUrl: string | null;
}

export interface EventDetail extends EventSummary {
  canEdit: boolean;
  canCancel: boolean;
  /** Valider ou refuser une proposition en attente. */
  canDecide: boolean;
  canRespond: boolean;
  /** L'auteur d'une proposition en attente peut la retirer. */
  canWithdraw: boolean;
  /** Retirer une réponse ou une entrée de la liste d'attente (organisateur, administrateur, modérateur). */
  canRemoveResponses: boolean;
  fenetreReponse: ResponseWindow;
  isOrganizer: boolean;
  canSeeParticipantNames: boolean;
}

export interface ParticipantsView {
  visibilite: EventParticipantsVisibility;
  /** Personnes inscrites, « peut-être » et en attente (en personnes). */
  totals: EventSeatTotals;
  /** `null` : l'appelant n'a pas le droit de voir les noms (mode `NOMBRE`), jamais une liste vide trompeuse. */
  vient: ParticipantEntry[] | null;
  peutEtre: ParticipantEntry[] | null;
  /** Organisateurs seulement. */
  enAttente: ParticipantEntry[] | null;
  neVientPas: ParticipantEntry[] | null;
}

export interface ParticipantEntry {
  userId: string;
  nom: string;
  personnes: number;
}

export interface EventFieldsInput {
  titre: string;
  description?: string | null;
  categorie: EventCategory;
  startsAt: Date;
  endsAt?: Date | null;
  lieu?: string | null;
  projectId?: string | null;
  inscriptionActive?: boolean;
  placesMax?: number | null;
  repondreAvant?: Date | null;
  listeAttenteActive?: boolean;
  visibiliteParticipants?: EventParticipantsVisibility;
  /** Personnes maximum par réponse (défaut : 5, au plus le nombre de places). */
  personnesMax?: number;
  /** Passerelle sondage -> événement : clé d'idempotence (l'événement déjà créé pour ce sondage est renvoyé). */
  sourcePollId?: string;
}

export interface UpdateEventInput {
  eventId: string;
  requestingUserId: string;
  titre?: string;
  description?: string | null;
  categorie?: EventCategory;
  startsAt?: Date;
  endsAt?: Date | null;
  lieu?: string | null;
  projectId?: string | null;
  inscriptionActive?: boolean;
  placesMax?: number | null;
  repondreAvant?: Date | null;
  listeAttenteActive?: boolean;
  visibiliteParticipants?: EventParticipantsVisibility;
  personnesMax?: number;
  now: Date;
}

export interface ListEventsInput {
  groupId: string;
  requestingUserId: string;
  section?: EventListSection;
  /** Section MOIS : année et mois (1 à 12) à Paris. */
  month?: { year: number; month: number };
  projectId?: string;
  categorie?: EventCategory;
  limit?: number;
  offset?: number;
  now: Date;
}

export interface EventService {
  create(input: EventFieldsInput & { groupId: string; requestingUserId: string; now: Date }): Promise<Result<CalendarEvent, EventCreateError>>;
  propose(input: EventFieldsInput & { groupId: string; requestingUserId: string; now: Date }): Promise<Result<CalendarEvent, EventCreateError>>;
  /** `noticeSuppressed` : modification enregistrée SANS nouvel avis (plafond d'avis par heure atteint). */
  update(input: UpdateEventInput): Promise<Result<CalendarEvent & { noticeSuppressed: boolean }, EventUpdateError>>;
  cancel(input: { eventId: string; requestingUserId: string; motif?: string | null; now: Date }): Promise<Result<CalendarEvent, EventCancelError>>;
  validate(input: { eventId: string; requestingUserId: string; now: Date }): Promise<Result<CalendarEvent, EventValidateError>>;
  refuse(input: { eventId: string; requestingUserId: string; motif: string; now: Date }): Promise<Result<CalendarEvent, EventRefuseError>>;
  /** L'auteur retire sa proposition tant qu'elle est en attente de validation. */
  withdraw(input: { eventId: string; requestingUserId: string; now: Date }): Promise<Result<null, EventWithdrawError>>;
  /**
   * Un membre quitte le groupe, en est exclu ou suspendu : ses réponses aux événements à venir sont supprimées et la
   * liste d'attente avance (sous verrou). Idempotent. Ses réponses ne sont PAS retrouvées s'il revient : il répond de nouveau.
   */
  releaseSeatsOf(input: { groupId: string; userId: string; now: Date }): Promise<void>;
  /** Filet périodique : libère les places des membres devenus inactifs sans que le service de départ ait pu être appelé. */
  sweepInactiveSeats(input: { now: Date; limit?: number }): Promise<number>;
  /** L'organisateur, un administrateur ou un modérateur retire une réponse ou une entrée de la liste d'attente (journal + notification). */
  removeResponse(input: { eventId: string; targetUserId: string; requestingUserId: string; now: Date }): Promise<Result<null, EventRemoveResponseError>>;
  get(input: { eventId: string; requestingUserId: string; now: Date }): Promise<Result<EventDetail, EventAccessError>>;
  list(input: ListEventsInput): Promise<Result<{ items: EventSummary[]; total: number; limit: number; offset: number }, EventListError>>;
  /** « À la une » : le prochain événement publié, `null` s'il n'y en a pas. */
  nextForUne(input: { groupId: string; requestingUserId: string; now: Date }): Promise<Result<EventSummary | null, "FORBIDDEN">>;
  respond(input: {
    eventId: string;
    requestingUserId: string;
    reponse: RequestedKind;
    personnes?: number;
    now: Date;
  }): Promise<Result<EventDetail, EventRespondError>>;
  participants(input: { eventId: string; requestingUserId: string; now: Date }): Promise<Result<ParticipantsView, EventAccessError>>;
  ics(input: { eventId: string; requestingUserId: string; now: Date; webBaseUrl?: string }): Promise<Result<{ filename: string; content: string }, EventIcsError>>;
}

export function createEventService(deps: {
  groupRepo: GroupRepository;
  projectRepo: ProjectRepository;
  eventRepo: EventRepository;
  authRepo: Pick<AuthRepository, "findUsersByIds">;
  notifier: EventNotifier;
  homeInvalidator?: HomeInvalidator;
  /** Journal de modération (retrait d'une réponse). */
  moderationRepo?: Pick<ModerationRepository, "addJournalEntry">;
  /** Base absolue de l'application (lien `URL` du `.ics`). */
  webBaseUrl?: string;
}): EventService {
  const { groupRepo, projectRepo, eventRepo, authRepo, notifier, homeInvalidator, moderationRepo, webBaseUrl } = deps;

  /** Supprime la réponse de `userId` à un événement et fait avancer la liste d'attente (sous verrou) ; notifie les promus. */
  async function releaseOne(eventId: string, userId: string, now: Date): Promise<boolean> {
    type Outcome = { event: CalendarEvent; promoted: CalendarEventResponse[] } | null;
    const outcome = await eventRepo.withSeatLock<Outcome>(eventId, async (tx) => {
      const fresh = await tx.findEvent();
      if (!fresh || fresh.status !== "PUBLIE") return null;
      const removed = await tx.deleteResponse(userId);
      if (!removed) return null;
      const rows = toSeatRows(await tx.listResponses());
      const promoted: CalendarEventResponse[] = [];
      for (const promotedId of promoteFromQueue(fresh.placesMax, rows).promoted) {
        const row = rows.find((r) => r.userId === promotedId);
        if (!row) continue;
        promoted.push(await tx.upsertResponse({ userId: promotedId, reponse: "VIENT", personnes: row.personnes, respondedAt: row.respondedAt, promotedAt: now }));
      }
      return { event: fresh, promoted };
    });
    if (!outcome) return false;
    await notifier.notifyPromotions({ event: outcome.event, promoted: outcome.promoted, now });
    await homeInvalidator?.invalidate({ groupId: outcome.event.groupId, onlyUserIds: outcome.promoted.map((p) => p.userId) });
    return true;
  }

  async function journalRemoval(event: CalendarEvent, removed: CalendarEventResponse, actorUserId: string, now: Date): Promise<void> {
    try {
      const [user] = await authRepo.findUsersByIds([removed.userId]);
      await moderationRepo?.addJournalEntry({
        groupId: event.groupId,
        type: "EVENEMENT_REPONSE_RETIREE",
        authorUserId: actorUserId,
        resumeJson: { eventId: event.id, titre: event.titre, userId: removed.userId, nom: user?.name ?? null, etat: removed.reponse, personnes: removed.personnes },
        now,
      });
    } catch (err: unknown) {
      // Le retrait est fait : un journal indisponible ne l'annule pas.
      // eslint-disable-next-line no-console
      console.error("[evenement] journal du retrait de réponse indisponible", err);
    }
  }

  const isManagerRole = (m: Membership | null) => isActiveMember(m) && (m.role === "ADMINISTRATEUR" || m.role === "MODERATEUR");

  async function requireMember(groupId: string, userId: string, now: Date, message = "Seul un membre actif du groupe peut consulter son agenda."): Promise<Result<Membership, "FORBIDDEN">> {
    const membership = await groupRepo.findMembership(userId, groupId, now);
    if (!isActiveMember(membership)) return fail("FORBIDDEN", message);
    return ok(membership);
  }

  /** 404 si inconnu OU invisible pour lui (proposé/refusé d'un autre), 403 si non membre. */
  async function loadVisible(eventId: string, userId: string, now: Date): Promise<Result<{ event: CalendarEvent; membership: Membership }, EventAccessError>> {
    const event = await eventRepo.findById(eventId);
    if (!event) return fail("NOT_FOUND", "Événement introuvable.");
    const member = await requireMember(event.groupId, userId, now);
    if (!member.ok) return member;
    if (!isEventVisibleTo(event, { userId, isManager: isManagerRole(member.value) })) return fail("NOT_FOUND", "Événement introuvable.");
    return ok({ event, membership: member.value });
  }

  async function checkProject(groupId: string, projectId: string | null): Promise<Result<null, "NOT_FOUND" | "PROJECT_CLOSED">> {
    if (projectId === null) return ok(null);
    const project = await projectRepo.findProjectById(projectId);
    // Un projet d'un autre groupe est indiscernable d'un projet inexistant (aucune fuite).
    if (!project || project.groupId !== groupId) return fail("NOT_FOUND", "Projet introuvable dans ce groupe.");
    if (isProjectClosed(project)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
    return ok(null);
  }

  function toSeatRows(responses: CalendarEventResponse[]): SeatRow[] {
    return responses.map((r) => ({ userId: r.userId, reponse: r.reponse, personnes: r.personnes, respondedAt: r.respondedAt }));
  }

  /** Résumés d'une liste d'événements en un nombre CONSTANT de requêtes (totaux, réponses de l'appelant, noms, projets). */
  async function summarize(events: CalendarEvent[], groupId: string, userId: string, now: Date): Promise<EventSummary[]> {
    if (events.length === 0) return [];
    const ids = events.map((e) => e.id);
    const usedProjectIds = Array.from(new Set(events.flatMap((e) => (e.projectId === null ? [] : [e.projectId]))));
    const [totals, mine, organizers, projects] = await Promise.all([
      eventRepo.totalsFor(ids),
      eventRepo.findResponsesOfUser(ids, userId),
      resolveMemberNames({ authRepo, groupRepo }, groupId, events.map((e) => e.organizerUserId)),
      // Seuls les projets réellement rattachés à ces événements sont chargés (pas tous les projets du groupe).
      usedProjectIds.length > 0 ? projectRepo.findProjectsByIds(groupId, usedProjectIds) : Promise.resolve([]),
    ]);
    const organizerName = new Map([...organizers].map(([id, entry]) => [id, entry.name]));
    const projectName = new Map(projects.map((p) => [p.id, p.name]));
    return events.map((event) => {
      const t = totals.get(event.id) ?? { vient: 0, peutEtre: 0, enAttente: 0, reponsesVient: 0, reponsesPeutEtre: 0, reponsesEnAttente: 0 };
      const response = mine.get(event.id) ?? null;
      const remaining = event.placesMax === null ? null : Math.max(event.placesMax - t.vient, 0);
      return {
        event,
        status: deriveEventStatus(event, now),
        projectName: event.projectId ? (projectName.get(event.projectId) ?? null) : null,
        organisateurNom: organizerName.get(event.organizerUserId) ?? null,
        totals: t,
        placesRestantes: remaining,
        complet: event.placesMax !== null && t.vient >= event.placesMax,
        maReponse: response ? { reponse: response.reponse, personnes: response.personnes, positionAttente: null } : null,
        itineraireUrl: itineraryUrl(event.lieu),
      };
    });
  }

  async function buildDetail(event: CalendarEvent, membership: Membership, userId: string, now: Date): Promise<EventDetail> {
    const [summary] = await summarize([event], event.groupId, userId, now);
    if (!summary) throw new Error("summarize doit renvoyer un élément par événement");
    let maReponse = summary.maReponse;
    if (maReponse?.reponse === "EN_ATTENTE") {
      const rows = toSeatRows(await eventRepo.listResponses(event.id));
      maReponse = { ...maReponse, positionAttente: queuePosition(rows, userId) };
    }
    const window = responseWindow(event, now);
    const displayStatus = summary.status;
    return {
      ...summary,
      maReponse,
      canEdit: canEditEvent(membership, event) && displayStatus !== "TERMINE",
      canCancel: canManageEvent(membership, event) && event.status === "PUBLIE" && displayStatus !== "TERMINE",
      canDecide: event.status === "PROPOSE" && canDecideEvent(membership),
      canRespond: window === "OUVERTE",
      canWithdraw: event.status === "PROPOSE" && event.createdByUserId === userId,
      canRemoveResponses: event.status === "PUBLIE" && displayStatus !== "TERMINE" && canManageEvent(membership, event),
      fenetreReponse: window,
      isOrganizer: event.organizerUserId === userId,
      canSeeParticipantNames: canSeeParticipantNames(membership, event),
    };
  }

  /** Droit de modifier, indépendamment de l'état : un événement annulé ou refusé répond ensuite NOT_EDITABLE (409), pas FORBIDDEN. */
  function mayEdit(membership: Membership, event: CalendarEvent): boolean {
    return event.status === "PROPOSE" ? canEditEvent(membership, event) : canManageEvent(membership, event);
  }

  /** Fusionne un correctif sur l'événement courant ; `changed` dit si au moins un champ diffère. */
  function mergeFields(current: CalendarEvent, input: UpdateEventInput, text: { titre: string; description: string | null; lieu: string | null }): { fields: EventFields; patch: EventPatch } {
    const patch: EventPatch = {};
    // « Le même instant » à la seconde près : un client qui renvoie la date sans les millisecondes ne la modifie pas.
    const second = (d: Date) => Math.floor(d.getTime() / 1000);
    const sameDate = (a: Date | null, b: Date | null) => (a === null || b === null ? a === b : second(a) === second(b));
    const fields: EventFields = {
      titre: current.titre,
      description: current.description,
      categorie: current.categorie,
      startsAt: current.startsAt,
      endsAt: current.endsAt,
      lieu: current.lieu,
      inscriptionActive: current.inscriptionActive,
      placesMax: current.placesMax,
      repondreAvant: current.repondreAvant,
      listeAttenteActive: current.listeAttenteActive,
      visibiliteParticipants: current.visibiliteParticipants,
      personnesMax: current.personnesMax,
    };
    if (input.titre !== undefined && text.titre !== current.titre) {
      fields.titre = text.titre;
      patch.titre = text.titre;
    }
    if (input.description !== undefined && text.description !== current.description) {
      fields.description = text.description;
      patch.description = text.description;
    }
    if (input.lieu !== undefined && text.lieu !== current.lieu) {
      fields.lieu = text.lieu;
      patch.lieu = text.lieu;
    }
    if (input.categorie !== undefined && input.categorie !== current.categorie) {
      fields.categorie = input.categorie;
      patch.categorie = input.categorie;
    }
    if (input.startsAt !== undefined && !sameDate(input.startsAt, current.startsAt)) {
      fields.startsAt = input.startsAt;
      patch.startsAt = input.startsAt;
    }
    if (input.endsAt !== undefined && !sameDate(input.endsAt, current.endsAt)) {
      fields.endsAt = input.endsAt;
      patch.endsAt = input.endsAt;
    }
    if (input.inscriptionActive !== undefined && input.inscriptionActive !== current.inscriptionActive) {
      fields.inscriptionActive = input.inscriptionActive;
      patch.inscriptionActive = input.inscriptionActive;
    }
    if (input.placesMax !== undefined && input.placesMax !== current.placesMax) {
      fields.placesMax = input.placesMax;
      patch.placesMax = input.placesMax;
    }
    if (input.repondreAvant !== undefined && !sameDate(input.repondreAvant, current.repondreAvant)) {
      fields.repondreAvant = input.repondreAvant;
      patch.repondreAvant = input.repondreAvant;
    }
    if (input.listeAttenteActive !== undefined && input.listeAttenteActive !== current.listeAttenteActive) {
      fields.listeAttenteActive = input.listeAttenteActive;
      patch.listeAttenteActive = input.listeAttenteActive;
    }
    if (input.visibiliteParticipants !== undefined && input.visibiliteParticipants !== current.visibiliteParticipants) {
      fields.visibiliteParticipants = input.visibiliteParticipants;
      patch.visibiliteParticipants = input.visibiliteParticipants;
    }
    if (input.personnesMax !== undefined && input.personnesMax !== current.personnesMax) {
      fields.personnesMax = input.personnesMax;
      patch.personnesMax = input.personnesMax;
    }
    // Moins de places que le plafond de personnes : le plafond suit (sauf s'il est réglé explicitement dans la même requête).
    if (input.personnesMax === undefined && fields.placesMax !== null && fields.personnesMax > fields.placesMax) {
      fields.personnesMax = fields.placesMax;
      patch.personnesMax = fields.placesMax;
    }
    return { fields, patch };
  }

  async function createInternal(
    kind: "PUBLIE" | "PROPOSE",
    input: EventFieldsInput & { groupId: string; requestingUserId: string; now: Date },
  ): Promise<Result<CalendarEvent, EventCreateError>> {
    const { groupId, requestingUserId, now } = input;
    const member = await requireMember(groupId, requestingUserId, now, "Seul un membre actif du groupe peut créer ou proposer un événement.");
    if (!member.ok) return member;
    if (kind === "PUBLIE" && !canCreateEvent(member.value)) {
      return fail("FORBIDDEN", "Seul un administrateur ou un modérateur actif peut créer un événement. Vous pouvez en proposer un.");
    }
    if (kind === "PROPOSE" && !canProposeEvent(member.value)) {
      return fail("FORBIDDEN", "Un administrateur ou un modérateur publie directement ses événements.");
    }
    const titre = cleanTitle(input.titre);
    if (!titre.ok) return titre;
    const description = cleanDescription(input.description);
    if (!description.ok) return description;
    const lieu = cleanLieu(input.lieu);
    if (!lieu.ok) return lieu;

    const fields: EventFields = {
      titre: titre.value,
      description: description.value,
      categorie: input.categorie,
      startsAt: input.startsAt,
      endsAt: input.endsAt ?? null,
      lieu: lieu.value,
      inscriptionActive: input.inscriptionActive ?? true,
      placesMax: input.placesMax ?? null,
      repondreAvant: input.repondreAvant ?? null,
      listeAttenteActive: input.listeAttenteActive ?? false,
      visibiliteParticipants: input.visibiliteParticipants ?? defaultVisibility(input.categorie),
      personnesMax: input.personnesMax ?? Math.min(EVENT_PERSONNES_DEFAULT_MAX, input.placesMax ?? EVENT_PERSONNES_DEFAULT_MAX),
    };
    const valid = validateEventFields(fields, { now, requireFutureStart: true, requireFutureDeadline: true });
    if (!valid.ok) return valid;

    const projectId = input.projectId ?? null;
    const project = await checkProject(groupId, projectId);
    if (!project.ok) return project;

    // Plafond de débit par auteur (fenêtre glissante d'une heure) : plus strict pour les propositions de membres, qui
    // sont aussi bornées en nombre de propositions OUVERTES. Contrôlé ET écrit sous verrou consultatif (atomique).
    const limit = kind === "PROPOSE" ? PROPOSALS_MAX_PER_AUTHOR_PER_HOUR : EVENTS_MAX_PER_AUTHOR_PER_HOUR;
    const outcome = await eventRepo.createWithinQuota({
      groupId,
      projectId,
      organizerUserId: requestingUserId,
      createdByUserId: requestingUserId,
      ...fields,
      status: kind,
      rappelAt: kind === "PUBLIE" ? computeRappelAt(fields.startsAt, now) : null,
      ...(input.sourcePollId ? { sourcePollId: input.sourcePollId } : {}),
      now,
    }, {
      since: new Date(now.getTime() - HOUR_MS),
      max: limit,
      maxOpenProposals: kind === "PROPOSE" ? PROPOSALS_MAX_OPEN_PER_AUTHOR : undefined,
    });
    if ("exceeded" in outcome) {
      if (outcome.exceeded === "OPEN_PROPOSALS") {
        return fail("TOO_MANY_EVENTS", `Vous avez déjà ${PROPOSALS_MAX_OPEN_PER_AUTHOR} propositions en attente de validation. Attendez qu'elles soient traitées.`);
      }
      return fail(
        "TOO_MANY_EVENTS",
        kind === "PROPOSE"
          ? `Vous avez déjà proposé ${limit} événements dans l'heure. Réessayez un peu plus tard.`
          : `Vous avez déjà créé ${limit} événements dans l'heure. Réessayez un peu plus tard.`,
      );
    }
    const created = outcome.created;
    await notifier.scheduleReminder(created);
    await notifier.deliverNoticeAfterWrite({ eventId: created.id, now });
    return ok(created);
  }

  return {
    create: (input) => createInternal("PUBLIE", input),
    propose: (input) => createInternal("PROPOSE", input),

    async update(input) {
      const { eventId, requestingUserId, now } = input;
      const loaded = await loadVisible(eventId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      const { membership } = loaded.value;
      if (!mayEdit(membership, loaded.value.event)) {
        return fail("FORBIDDEN", "Seul un administrateur, un modérateur ou l'organisateur peut modifier cet événement.");
      }
      const titre = input.titre !== undefined ? cleanTitle(input.titre) : ok(loaded.value.event.titre);
      if (!titre.ok) return titre;
      const description = input.description !== undefined ? cleanDescription(input.description) : ok(loaded.value.event.description);
      if (!description.ok) return description;
      const lieu = input.lieu !== undefined ? cleanLieu(input.lieu) : ok(loaded.value.event.lieu);
      if (!lieu.ok) return lieu;
      // Modifier un événement d'un projet clos est une écriture sur ce projet : refusée, y compris pour l'en SORTIR (projectId: null).
      const currentProject = await checkProject(loaded.value.event.groupId, loaded.value.event.projectId);
      if (!currentProject.ok) return currentProject;
      if (input.projectId !== undefined && input.projectId !== loaded.value.event.projectId) {
        const project = await checkProject(loaded.value.event.groupId, input.projectId);
        if (!project.ok) return project;
      }

      type Outcome = Result<{ event: CalendarEvent; promoted: CalendarEventResponse[]; noticed: boolean; rescheduled: boolean; noticeSuppressed: boolean }, EventUpdateError>;
      const outcome = await eventRepo.withSeatLock<Outcome>(eventId, async (tx) => {
        const fresh = await tx.findEvent();
        if (!fresh) return fail("NOT_FOUND", "Événement introuvable.");
        if (!mayEdit(membership, fresh)) return fail("FORBIDDEN", "Seul un administrateur, un modérateur ou l'organisateur peut modifier cet événement.");
        if (fresh.status !== "PUBLIE" && fresh.status !== "PROPOSE") {
          return fail("NOT_EDITABLE", fresh.status === "ANNULE" ? "Cet événement est annulé : il ne peut plus être modifié." : "Cette proposition a été refusée : elle ne peut plus être modifiée.");
        }
        if (fresh.status === "PUBLIE" && now.getTime() >= eventEnd(fresh).getTime()) {
          return fail("NOT_EDITABLE", "Cet événement est terminé : il ne peut plus être modifié.");
        }
        const merged = mergeFields(fresh, input, { titre: titre.value, description: description.value, lieu: lieu.value });
        const projectChanged = input.projectId !== undefined && input.projectId !== fresh.projectId;
        if (projectChanged) merged.patch.projectId = input.projectId ?? null;
        if (Object.keys(merged.patch).length === 0) return ok({ event: fresh, promoted: [], noticed: false, rescheduled: false, noticeSuppressed: false });

        const valid = validateEventFields(merged.fields, {
          now,
          requireFutureStart: merged.patch.startsAt !== undefined,
          requireFutureDeadline: merged.patch.repondreAvant !== undefined && merged.patch.repondreAvant !== null,
        });
        if (!valid.ok) return valid;

        const rows = toSeatRows(await tx.listResponses());
        if (merged.fields.placesMax !== null) {
          const taken = seatsTaken(rows);
          if (merged.fields.placesMax < taken) {
            return fail("INVALID_INPUT", `${taken} personne${taken > 1 ? "s sont" : " est"} déjà inscrite${taken > 1 ? "s" : ""} : la limite ne peut pas descendre en dessous.`);
          }
          const biggestWaiting = Math.max(0, ...waitingQueue(rows).map((r) => r.personnes));
          if (merged.fields.placesMax < biggestWaiting) {
            return fail("INVALID_INPUT", "Une réponse en liste d'attente demande plus de places que cette limite.");
          }
          if (!merged.fields.listeAttenteActive && waitingQueue(rows).length > 0) {
            return fail("INVALID_INPUT", "La liste d'attente n'est pas vide : elle ne peut pas être désactivée.");
          }
        }
        // Les participants ont répondu en sachant que leur nom restait caché : on ne rend pas la liste visible après coup.
        if (merged.patch.visibiliteParticipants === "LISTE" && fresh.visibiliteParticipants === "NOMBRE" && rows.length > 0) {
          return fail("INVALID_INPUT", "Des personnes ont déjà répondu en sachant que seul le nombre de participants était affiché : la liste des noms ne peut plus être rendue visible.");
        }
        if (!merged.fields.inscriptionActive && rows.length > 0) {
          return fail("INVALID_INPUT", "Des réponses existent déjà : l'inscription ne peut pas être désactivée.");
        }

        let rescheduled = false;
        let noticed = false;
        let noticeSuppressed = false;
        if (fresh.status === "PUBLIE") {
          if (merged.patch.startsAt !== undefined) {
            merged.patch.rappelAt = computeRappelAt(merged.fields.startsAt, now);
            rescheduled = true;
          }
          const pendingNotice = fresh.noticedRevision < fresh.noticeRevision;
          if (pendingNotice && fresh.noticeKind !== "MODIFIE") {
            // Publication (ou autre avis) pas encore diffusée : elle décrira l'état COURANT, qui est déjà à jour. On ne la
            // transforme surtout pas en « modifié » (les membres n'ont jamais vu l'événement d'origine).
          } else {
            // Base de comparaison : l'état au dernier avis diffusé (conservé tant qu'un avis de modification est en attente).
            const stored = pendingNotice ? fresh.noticeDetail?.baseline : undefined;
            const baseline = stored
              ? { startsAt: new Date(stored.startsAt), endsAt: stored.endsAt ? new Date(stored.endsAt) : null, lieu: stored.lieu }
              : { startsAt: fresh.startsAt, endsAt: fresh.endsAt, lieu: fresh.lieu };
            const changes = detectEventChanges(baseline, { startsAt: merged.fields.startsAt, endsAt: merged.fields.endsAt, lieu: merged.fields.lieu });
            const baselineJson = { startsAt: baseline.startsAt.toISOString(), endsAt: baseline.endsAt ? baseline.endsAt.toISOString() : null, lieu: baseline.lieu };
            if (pendingNotice) {
              // Avis de modification en attente : fusion (les changements des deux modifications), sans consommer de nouvel avis ;
              // si tout est revenu à l'état d'origine, l'avis est vide et ne part pas.
              merged.patch.notice = { kind: "MODIFIE", detail: { changes, baseline: baselineJson, actorUserId: requestingUserId } };
              merged.patch.noticeDueAt = new Date(now.getTime() + NOTICE_QUIET_MS);
              noticed = true;
            } else if (changes.length > 0) {
              // Plafond horaire d'avis par événement (SEC-M2) : au-delà, la modification est enregistrée sans nouvel avis.
              const windowOpen = fresh.noticeBudgetSince !== null && now.getTime() - fresh.noticeBudgetSince.getTime() < HOUR_MS;
              const used = windowOpen ? fresh.noticeBudgetCount : 0;
              if (used >= NOTICE_MAX_PER_HOUR) {
                noticeSuppressed = true;
              } else {
                merged.patch.notice = { kind: "MODIFIE", detail: { changes, baseline: baselineJson, actorUserId: requestingUserId } };
                merged.patch.noticeDueAt = new Date(now.getTime() + NOTICE_QUIET_MS);
                merged.patch.noticeBudget = { since: windowOpen && fresh.noticeBudgetSince ? fresh.noticeBudgetSince : now, count: used + 1 };
                noticed = true;
              }
            }
          }
        }
        const updated = await tx.updateIfStatus([fresh.status], merged.patch, now);
        if (!updated) return fail("NOT_EDITABLE", "Cet événement vient de changer : rechargez la page.");

        // Hausse de limite (ou fin de limite) : la liste d'attente avance, dans la même transaction.
        const promoted: CalendarEventResponse[] = [];
        if (updated.status === "PUBLIE") {
          for (const userId of promoteFromQueue(updated.placesMax, rows).promoted) {
            const row = rows.find((r) => r.userId === userId);
            if (!row) continue;
            promoted.push(await tx.upsertResponse({ userId, reponse: "VIENT", personnes: row.personnes, respondedAt: row.respondedAt, promotedAt: now }));
          }
        }
        return ok({ event: updated, promoted, noticed, rescheduled, noticeSuppressed });
      });
      if (!outcome.ok) return outcome;
      const { event, promoted, noticed, rescheduled, noticeSuppressed } = outcome.value;
      if (rescheduled) await notifier.scheduleReminder(event);
      if (noticed) await notifier.deliverNoticeAfterWrite({ eventId: event.id, now });
      await notifier.notifyPromotions({ event, promoted, now });
      if (!noticed) await homeInvalidator?.invalidate({ groupId: event.groupId });
      return ok({ ...event, noticeSuppressed });
    },

    async cancel({ eventId, requestingUserId, motif, now }) {
      const loaded = await loadVisible(eventId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      const { membership } = loaded.value;
      if (!canManageEvent(membership, loaded.value.event)) {
        return fail("FORBIDDEN", "Seul un administrateur, un modérateur ou l'organisateur peut annuler cet événement.");
      }
      const cleaned = cleanMotif(motif, false);
      if (!cleaned.ok) return cleaned;
      // Sous le verrou de l'événement : une réponse concurrente est enregistrée AVANT l'annulation (donc prévenue) ou refusée APRÈS.
      const outcome = await eventRepo.withSeatLock<Result<CalendarEvent, EventCancelError>>(eventId, async (tx) => {
        const event = await tx.findEvent();
        if (!event) return fail("NOT_FOUND", "Événement introuvable.");
        if (!canManageEvent(membership, event)) {
          return fail("FORBIDDEN", "Seul un administrateur, un modérateur ou l'organisateur peut annuler cet événement.");
        }
        if (event.status === "ANNULE") return fail("ALREADY_CANCELLED", "Cet événement est déjà annulé.");
        if (event.status !== "PUBLIE") return fail("NOT_EDITABLE", "Seul un événement publié peut être annulé.");
        if (now.getTime() >= eventEnd(event).getTime()) return fail("NOT_EDITABLE", "Cet événement est terminé : il ne peut plus être annulé.");
        const updated = await tx.updateIfStatus(
          ["PUBLIE"],
          {
            status: "ANNULE",
            motifAnnulation: cleaned.value,
            annuleAt: now,
            // Annulé : plus de rappel.
            rappelAt: null,
            notice: { kind: "ANNULE", detail: { actorUserId: requestingUserId } },
          },
          now,
        );
        if (!updated) return fail("ALREADY_CANCELLED", "Cet événement est déjà annulé ou vient de changer.");
        return ok(updated);
      });
      if (!outcome.ok) return outcome;
      await notifier.deliverNoticeAfterWrite({ eventId, now });
      return outcome;
    },

    async validate({ eventId, requestingUserId, now }) {
      const loaded = await loadVisible(eventId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      const { membership } = loaded.value;
      if (!canDecideEvent(membership)) return fail("FORBIDDEN", "Seul un administrateur ou un modérateur peut valider une proposition.");
      const outcome = await eventRepo.withSeatLock<Result<CalendarEvent, EventValidateError>>(eventId, async (tx) => {
        const event = await tx.findEvent();
        if (!event) return fail("NOT_FOUND", "Événement introuvable.");
        if (event.status !== "PROPOSE") return fail("ALREADY_DECIDED", "Cette proposition a déjà été traitée.");
        if (now.getTime() >= eventEnd(event).getTime()) return fail("NOT_EDITABLE", "Cet événement est déjà passé : il ne peut plus être validé.");
        const project = await checkProject(event.groupId, event.projectId);
        if (!project.ok) return project;
        // R-1089 : le proposant devient l'organisateur (sauf s'il a quitté le groupe entre-temps).
        const proposer = await groupRepo.findMembership(event.createdByUserId, event.groupId, now);
        const organizerUserId = isActiveMember(proposer) ? event.createdByUserId : requestingUserId;
        const updated = await tx.updateIfStatus(
          ["PROPOSE"],
          {
            status: "PUBLIE",
            organizerUserId,
            rappelAt: computeRappelAt(event.startsAt, now),
            notice: { kind: "PUBLIE", detail: { fromProposal: true, actorUserId: requestingUserId } },
          },
          now,
        );
        if (!updated) return fail("ALREADY_DECIDED", "Cette proposition a déjà été traitée.");
        return ok(updated);
      });
      if (!outcome.ok) return outcome;
      await notifier.scheduleReminder(outcome.value);
      await notifier.deliverNoticeAfterWrite({ eventId, now });
      return outcome;
    },

    async refuse({ eventId, requestingUserId, motif, now }) {
      const loaded = await loadVisible(eventId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      const { membership } = loaded.value;
      if (!canDecideEvent(membership)) return fail("FORBIDDEN", "Seul un administrateur ou un modérateur peut refuser une proposition.");
      const cleaned = cleanMotif(motif, true);
      if (!cleaned.ok) return cleaned;
      const outcome = await eventRepo.withSeatLock<Result<CalendarEvent, EventRefuseError>>(eventId, async (tx) => {
        const event = await tx.findEvent();
        if (!event) return fail("NOT_FOUND", "Événement introuvable.");
        if (event.status !== "PROPOSE") return fail("ALREADY_DECIDED", "Cette proposition a déjà été traitée.");
        const updated = await tx.updateIfStatus(
          ["PROPOSE"],
          { status: "REFUSE", motifRefus: cleaned.value, notice: { kind: "REFUSE", detail: { actorUserId: requestingUserId } } },
          now,
        );
        if (!updated) return fail("ALREADY_DECIDED", "Cette proposition a déjà été traitée.");
        return ok(updated);
      });
      if (!outcome.ok) return outcome;
      await notifier.deliverNoticeAfterWrite({ eventId, now });
      return outcome;
    },

    async withdraw({ eventId, requestingUserId, now }) {
      const loaded = await loadVisible(eventId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      const { event } = loaded.value;
      if (event.createdByUserId !== requestingUserId) return fail("FORBIDDEN", "Seul l'auteur d'une proposition peut la retirer.");
      if (event.status !== "PROPOSE") return fail("ALREADY_DECIDED", "Cette proposition a déjà été traitée : elle ne peut plus être retirée.");
      const deleted = await eventRepo.deleteProposalIfPending(eventId);
      if (!deleted) return fail("ALREADY_DECIDED", "Cette proposition a déjà été traitée : elle ne peut plus être retirée.");
      await homeInvalidator?.invalidate({ groupId: event.groupId, audience: "MANAGERS" });
      return ok(null);
    },

    async releaseSeatsOf({ groupId, userId, now }) {
      for (const eventId of await eventRepo.listUpcomingEventIdsWithResponseOf(groupId, userId, now)) {
        await releaseOne(eventId, userId, now);
      }
    },

    async sweepInactiveSeats({ now, limit = 100 }) {
      const rows = await eventRepo.listInactiveResponders(now, limit);
      let released = 0;
      for (const row of rows) {
        if (await releaseOne(row.eventId, row.userId, now)) released += 1;
      }
      return released;
    },

    async removeResponse({ eventId, targetUserId, requestingUserId, now }) {
      const loaded = await loadVisible(eventId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      const { membership } = loaded.value;
      if (!canManageEvent(membership, loaded.value.event)) {
        return fail("FORBIDDEN", "Seul un administrateur, un modérateur ou l'organisateur peut retirer une réponse.");
      }
      type Outcome = Result<{ event: CalendarEvent; removed: CalendarEventResponse; promoted: CalendarEventResponse[] }, EventRemoveResponseError>;
      const outcome = await eventRepo.withSeatLock<Outcome>(eventId, async (tx) => {
        const fresh = await tx.findEvent();
        if (!fresh) return fail("NOT_FOUND", "Événement introuvable.");
        if (fresh.status !== "PUBLIE") return fail("NOT_PUBLISHED", "Seule une réponse à un événement publié peut être retirée.");
        const removed = await tx.deleteResponse(targetUserId);
        if (!removed) return fail("NOT_FOUND", "Cette personne n'a pas répondu à cet événement.");
        // La place libérée (ou la file raccourcie) fait avancer la liste d'attente, dans la même transaction.
        const rows = toSeatRows(await tx.listResponses());
        const promoted: CalendarEventResponse[] = [];
        for (const userId of promoteFromQueue(fresh.placesMax, rows).promoted) {
          const row = rows.find((r) => r.userId === userId);
          if (!row) continue;
          promoted.push(await tx.upsertResponse({ userId, reponse: "VIENT", personnes: row.personnes, respondedAt: row.respondedAt, promotedAt: now }));
        }
        return ok({ event: fresh, removed, promoted });
      });
      if (!outcome.ok) return outcome;
      const { event, removed, promoted } = outcome.value;
      await journalRemoval(event, removed, requestingUserId, now);
      await notifier.notifyResponseRemoved({ event, userId: removed.userId, actorUserId: requestingUserId, state: removed.reponse, now });
      await notifier.notifyPromotions({ event, promoted, now });
      await homeInvalidator?.invalidate({ groupId: event.groupId, onlyUserIds: [removed.userId, ...promoted.map((p) => p.userId)] });
      return ok(null);
    },

    async get({ eventId, requestingUserId, now }) {
      const loaded = await loadVisible(eventId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      return ok(await buildDetail(loaded.value.event, loaded.value.membership, requestingUserId, now));
    },

    async list(input) {
      const { groupId, requestingUserId, now } = input;
      const member = await requireMember(groupId, requestingUserId, now);
      if (!member.ok) return member;
      const section = input.section ?? "A_VENIR";
      let month: { from: Date; to: Date } | undefined;
      if (section === "MOIS") {
        if (!input.month) return fail("INVALID_INPUT", "Le mois (année et numéro) est obligatoire pour la vue calendrier.");
        const { year, month: m } = input.month;
        if (!Number.isInteger(year) || !Number.isInteger(m) || m < 1 || m > 12 || year < 2000 || year > 2100) {
          return fail("INVALID_INPUT", "Mois invalide.");
        }
        month = parisMonthRange(year, m);
      }
      const maxLimit = section === "MOIS" ? MONTH_MAX_LIMIT : LIST_MAX_LIMIT;
      const limit = Math.min(Math.max(Math.trunc(input.limit ?? (section === "MOIS" ? MONTH_DEFAULT_LIMIT : LIST_DEFAULT_LIMIT)), 1), maxLimit);
      const offset = Math.max(Math.trunc(input.offset ?? 0), 0);
      if (input.projectId !== undefined) {
        const project = await projectRepo.findProjectById(input.projectId);
        if (!project || project.groupId !== groupId) return fail("NOT_FOUND", "Projet introuvable dans ce groupe.");
      }
      const { items, total } = await eventRepo.list({
        groupId,
        section,
        month,
        projectId: input.projectId,
        categorie: input.categorie,
        viewer: { userId: requestingUserId, isManager: isManagerRole(member.value) },
        now,
        limit,
        offset,
      });
      return ok({ items: await summarize(items, groupId, requestingUserId, now), total, limit, offset });
    },

    async nextForUne({ groupId, requestingUserId, now }) {
      const member = await requireMember(groupId, requestingUserId, now);
      if (!member.ok) return member;
      const next = await eventRepo.nextForGroup(groupId, now);
      if (!next) return ok(null);
      const [summary] = await summarize([next], groupId, requestingUserId, now);
      return ok(summary ?? null);
    },

    async respond({ eventId, requestingUserId, reponse, personnes, now }) {
      const loaded = await loadVisible(eventId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      const { membership } = loaded.value;
      if (reponse !== "VIENT" && reponse !== "PEUT_ETRE" && reponse !== "NE_VIENT_PAS") return fail("INVALID_INPUT", "Réponse inconnue.");
      const count = validatePersonnes(personnes ?? 1);
      if (!count.ok) return count;
      const wantsSeats = reponse !== "NE_VIENT_PAS";

      type Outcome = Result<{ event: CalendarEvent; promoted: CalendarEventResponse[] }, EventRespondError>;
      const outcome = await eventRepo.withSeatLock<Outcome>(eventId, async (tx) => {
        const fresh = await tx.findEvent();
        if (!fresh) return fail("NOT_FOUND", "Événement introuvable.");
        const window = responseWindow(fresh, now);
        if (window === "NON_PUBLIE") {
          return fail("NOT_PUBLISHED", fresh.status === "ANNULE" ? "Cet événement est annulé : on ne peut plus y répondre." : "Cet événement n'est pas publié.");
        }
        if (window === "SANS_INSCRIPTION") return fail("REGISTRATION_DISABLED", "Cet événement ne demande pas d'inscription.");
        if (window === "FERMEE") {
          return fail("RESPONSES_CLOSED", fresh.repondreAvant ? "La date limite de réponse est dépassée." : "L'événement a commencé : on ne peut plus y répondre.");
        }
        // Plafond de personnes par réponse (relu sous le verrou : l'organisateur a pu le changer). « Ne vient pas » n'occupe rien.
        if (wantsSeats) {
          const capped = validatePersonnes(count.value, effectivePersonnesMax(fresh));
          if (!capped.ok) return capped;
        }
        const rows = toSeatRows(await tx.listResponses());
        const plan = planResponse({ placesMax: fresh.placesMax, listeAttenteActive: fresh.listeAttenteActive }, rows, requestingUserId, { reponse, personnes: count.value }, now);
        if (!plan.ok) return fail("EVENT_FULL", plan.message);
        const promoted: CalendarEventResponse[] = [];
        // Une seule écriture pour la personne ; les promus (autres personnes) sont écrits avec `promuAt`.
        await tx.upsertResponse({
          userId: requestingUserId,
          reponse: plan.self.reponse,
          personnes: plan.self.personnes,
          respondedAt: plan.self.respondedAt,
          // Entrée directe depuis la file : pas de notification (la personne sait ce qu'elle vient de faire).
        });
        for (const userId of plan.promoted) {
          const row = plan.rows.find((r) => r.userId === userId);
          if (!row) continue;
          promoted.push(await tx.upsertResponse({ userId, reponse: "VIENT", personnes: row.personnes, respondedAt: row.respondedAt, promotedAt: now }));
        }
        return ok({ event: fresh, promoted });
      });
      if (!outcome.ok) return outcome;
      await notifier.notifyPromotions({ event: outcome.value.event, promoted: outcome.value.promoted, now });
      await homeInvalidator?.invalidate({ groupId: outcome.value.event.groupId, onlyUserIds: [requestingUserId] });
      const event = (await eventRepo.findById(eventId)) ?? outcome.value.event;
      return ok(await buildDetail(event, membership, requestingUserId, now));
    },

    async participants({ eventId, requestingUserId, now }) {
      const loaded = await loadVisible(eventId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      const { event, membership } = loaded.value;
      const [totalsMap, responses] = await Promise.all([eventRepo.totalsFor([eventId]), eventRepo.listResponses(eventId)]);
      const totals = totalsMap.get(eventId) ?? { vient: 0, peutEtre: 0, enAttente: 0, reponsesVient: 0, reponsesPeutEtre: 0, reponsesEnAttente: 0 };
      // Mode « nombre seulement » : les noms ne sont même pas lus pour un simple membre.
      if (!canSeeParticipantNames(membership, event)) {
        return ok({ visibilite: event.visibiliteParticipants, totals, vient: null, peutEtre: null, enAttente: null, neVientPas: null });
      }
      const organizerView = canManageEvent(membership, event);
      const resolved = await resolveMemberNames({ authRepo, groupRepo }, event.groupId, responses.map((r) => r.userId));
      const names = new Map([...resolved].map(([id, entry]) => [id, entry.name]));
      const entries = (kind: EventResponseKind): ParticipantEntry[] =>
        responses
          .filter((r) => r.reponse === kind)
          .sort((a, b) => a.respondedAt.getTime() - b.respondedAt.getTime() || (a.userId < b.userId ? -1 : 1))
          .map((r) => ({ userId: r.userId, nom: names.get(r.userId) ?? "Membre sans nom", personnes: r.personnes }));
      return ok({
        visibilite: event.visibiliteParticipants,
        totals,
        vient: entries("VIENT"),
        peutEtre: entries("PEUT_ETRE"),
        enAttente: organizerView ? entries("EN_ATTENTE") : null,
        neVientPas: organizerView ? entries("NE_VIENT_PAS") : null,
      });
    },

    async ics({ eventId, requestingUserId, now, webBaseUrl: baseUrl }) {
      const loaded = await loadVisible(eventId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      const { event } = loaded.value;
      if (event.status !== "PUBLIE" && event.status !== "ANNULE") return fail("NOT_PUBLISHED", "Seul un événement publié peut être ajouté à un agenda.");
      const base = baseUrl ?? webBaseUrl;
      const content = buildEventIcs({ event, now, url: base ? `${base}${eventLink(event)}` : undefined });
      return ok({ filename: icsFileName(event.titre), content });
    },
  };
}
