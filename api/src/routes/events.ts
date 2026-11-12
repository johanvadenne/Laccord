import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  cancelEventBodySchema,
  createEventBodySchema,
  errorResponseSchema,
  eventAckResponseSchema,
  eventDetailResponseSchema,
  eventParticipantsResponseSchema,
  eventResponseSchema,
  eventsListResponseSchema,
  listEventsQuerySchema,
  nextEventResponseSchema,
  refuseEventBodySchema,
  respondEventBodySchema,
  safeString,
  updateEventBodySchema,
} from "../contract";
import { deriveEventStatus, itineraryUrl, responseWindow } from "../domain/eventLifecycle";
import { effectivePersonnesMax } from "../domain/eventValidation";
import type { EventDetail, EventError, EventService, EventSummary, ParticipantsView } from "../domain/eventService";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import { createUserRateLimiter } from "../middleware/userRateLimit";
import type { CalendarEvent } from "../domain/types";
import type { AppEnv } from "../types";

const paramsWithGroupId = z.object({ groupId: safeString(1, 64) });
const paramsWithEventId = z.object({ eventId: safeString(1, 64) });

/** Table exhaustive : ajouter un code d'erreur au domaine casse la compilation tant qu'il n'a pas de statut HTTP. */
const ERROR_STATUS = {
  FORBIDDEN: 403,
  PROJECT_CLOSED: 403,
  NOT_FOUND: 404,
  INVALID_INPUT: 400,
  TOO_MANY_EVENTS: 429,
  EVENT_FULL: 409,
  RESPONSES_CLOSED: 409,
  REGISTRATION_DISABLED: 409,
  NOT_EDITABLE: 409,
  ALREADY_DECIDED: 409,
  ALREADY_CANCELLED: 409,
  NOT_PUBLISHED: 409,
} as const satisfies Record<EventError, 400 | 403 | 404 | 409 | 429>;

/** Statut HTTP d'une erreur ; le type de retour suit l'union exacte d'erreurs de l'opération (aucun cast). */
function statusForError<E extends EventError>(error: E): (typeof ERROR_STATUS)[E] {
  return ERROR_STATUS[error];
}

function errorResponse(description: string) {
  return { content: { "application/json": { schema: errorResponseSchema } }, description };
}

const iso = (d: Date | null) => d?.toISOString() ?? null;

export function toEventResponse(summary: EventSummary) {
  const e = summary.event;
  return {
    id: e.id,
    groupId: e.groupId,
    projectId: e.projectId,
    projectName: summary.projectName,
    organizerUserId: e.organizerUserId,
    organisateurNom: summary.organisateurNom,
    createdByUserId: e.createdByUserId,
    titre: e.titre,
    description: e.description,
    categorie: e.categorie,
    startsAt: e.startsAt.toISOString(),
    endsAt: iso(e.endsAt),
    lieu: e.lieu,
    itineraireUrl: summary.itineraireUrl,
    inscriptionActive: e.inscriptionActive,
    placesMax: e.placesMax,
    placesRestantes: summary.placesRestantes,
    complet: summary.complet,
    personnesMax: effectivePersonnesMax(e),
    repondreAvant: iso(e.repondreAvant),
    listeAttenteActive: e.listeAttenteActive,
    visibiliteParticipants: e.visibiliteParticipants,
    statut: e.status,
    statutAffiche: summary.status,
    // Le motif de refus n'est lu que par l'auteur et les gestionnaires (les autres ne voient pas une proposition refusée).
    motifRefus: e.motifRefus,
    motifAnnulation: e.motifAnnulation,
    annuleAt: iso(e.annuleAt),
    totaux: summary.totals,
    maReponse: summary.maReponse,
    createdAt: e.createdAt.toISOString(),
    updatedAt: e.updatedAt.toISOString(),
  };
}

/** Détail minimal d'un événement tout juste écrit, sans les agrégats (totaux, noms) : repli si la relecture échoue. */
function fallbackDetail(event: CalendarEvent, now: Date): EventDetail {
  return {
    event,
    status: deriveEventStatus(event, now),
    projectName: null,
    organisateurNom: null,
    totals: { vient: 0, peutEtre: 0, enAttente: 0, reponsesVient: 0, reponsesPeutEtre: 0, reponsesEnAttente: 0 },
    placesRestantes: event.placesMax,
    complet: false,
    maReponse: null,
    itineraireUrl: itineraryUrl(event.lieu),
    canEdit: true,
    canCancel: event.status === "PUBLIE",
    canDecide: false,
    canRespond: false,
    canWithdraw: event.status === "PROPOSE",
    canRemoveResponses: false,
    fenetreReponse: responseWindow(event, now),
    isOrganizer: true,
    canSeeParticipantNames: true,
  };
}

function toDetailResponse(detail: EventDetail) {
  return {
    ...toEventResponse(detail),
    canEdit: detail.canEdit,
    canCancel: detail.canCancel,
    canDecide: detail.canDecide,
    canRespond: detail.canRespond,
    canWithdraw: detail.canWithdraw,
    canRemoveResponses: detail.canRemoveResponses,
    fenetreReponse: detail.fenetreReponse,
    isOrganizer: detail.isOrganizer,
    canSeeParticipantNames: detail.canSeeParticipantNames,
  };
}

function toParticipantsResponse(view: ParticipantsView) {
  return {
    visibilite: view.visibilite,
    totaux: view.totals,
    vient: view.vient,
    peutEtre: view.peutEtre,
    enAttente: view.enAttente,
    neVientPas: view.neVientPas,
  };
}

/** `AAAA-MM` -> année et mois (déjà validé par le schéma). */
function parseMonth(value: string | undefined): { year: number; month: number } | undefined {
  if (value === undefined) return undefined;
  const [year, month] = value.split("-").map(Number);
  return year === undefined || month === undefined ? undefined : { year, month };
}

/** Limites de débit par utilisateur des routes d'écriture (fenêtre d'une minute). */
export interface EventRateLimits {
  /** Réponses « Je viens » / « Peut-être » / « Je ne viens pas » : un membre ne martèle pas la route. */
  respondPerMinute: number;
  /** Création, proposition, modification, annulation, validation, refus, retraits. */
  managePerMinute: number;
  now?: () => number;
}
const DEFAULT_LIMITS: EventRateLimits = { respondPerMinute: 30, managePerMinute: 30 };

export function registerEventRoutes(app: OpenAPIHono<AppEnv>, deps: { eventService: EventService; webBaseUrl?: string; limits?: EventRateLimits }) {
  const { eventService, webBaseUrl } = deps;
  const limits = deps.limits ?? DEFAULT_LIMITS;
  const respondLimiter = createUserRateLimiter({ max: limits.respondPerMinute, windowMs: 60_000, now: limits.now });
  const manageLimiter = createUserRateLimiter({ max: limits.managePerMinute, windowMs: 60_000, now: limits.now });

  async function detailOf(eventId: string, userId: string, now: Date) {
    return eventService.get({ eventId, requestingUserId: userId, now });
  }

  /**
   * Représentation d'un événement qui vient d'être écrit. Si la relecture échoue (ou ne le trouve pas) alors que l'événement
   * existe, on répond quand même 201 avec ce que l'on sait : transformer un succès en erreur ferait réessayer le client et
   * créer un doublon.
   */
  async function createdDetail(created: CalendarEvent, userId: string, now: Date) {
    try {
      const detail = await detailOf(created.id, userId, now);
      if (detail.ok) return toDetailResponse(detail.value);
    } catch (err: unknown) {
      // eslint-disable-next-line no-console
      console.error("[evenement] relecture après création impossible", err);
    }
    return toDetailResponse(fallbackDetail(created, now));
  }

  const createLikeResponses = {
    201: { content: { "application/json": { schema: eventDetailResponseSchema } }, description: "Événement créé (ou proposition enregistrée)." },
    400: errorResponse("Entrée invalide (dates, longueurs, places, caractères interdits)."),
    401: errorResponse("Session requise."),
    403: errorResponse("Droit insuffisant ; PROJECT_CLOSED si le projet de rattachement est clos."),
    404: errorResponse("Groupe ou projet introuvable dans ce groupe."),
    429: errorResponse("Trop d'événements (TOO_MANY_EVENTS) : 20 par auteur et par heure, 5 propositions de membre par heure."),
  } as const;

  app.openapi(
    createRoute({
      method: "post",
      path: "/groups/{groupId}/evenements",
      tags: ["evenements"],
      summary: "Crée et publie un événement (administrateur ou modérateur actif). Les membres actifs concernés sont notifiés",
      middleware: [requireAuth, manageLimiter] as const,
      request: { params: paramsWithGroupId, body: { content: { "application/json": { schema: createEventBodySchema } } } },
      responses: createLikeResponses,
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const body = c.req.valid("json");
      const now = new Date();
      const result = await eventService.create({
        groupId,
        requestingUserId: userId,
        titre: body.titre,
        description: body.description,
        categorie: body.categorie,
        startsAt: new Date(body.startsAt),
        endsAt: body.endsAt ? new Date(body.endsAt) : null,
        lieu: body.lieu,
        projectId: body.projectId ?? null,
        inscriptionActive: body.inscriptionActive,
        placesMax: body.placesMax,
        repondreAvant: body.repondreAvant ? new Date(body.repondreAvant) : null,
        listeAttenteActive: body.listeAttenteActive,
        visibiliteParticipants: body.visibiliteParticipants,
        personnesMax: body.personnesMax,
        now,
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(await createdDetail(result.value, userId, now), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/groups/{groupId}/evenements/propositions",
      tags: ["evenements"],
      summary:
        "Propose un événement (membre simple actif) : « En attente de validation », visible de lui et des administrateurs/modérateurs, qui sont notifiés (R-1087)",
      middleware: [requireAuth, manageLimiter] as const,
      request: { params: paramsWithGroupId, body: { content: { "application/json": { schema: createEventBodySchema } } } },
      responses: createLikeResponses,
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const body = c.req.valid("json");
      const now = new Date();
      const result = await eventService.propose({
        groupId,
        requestingUserId: userId,
        titre: body.titre,
        description: body.description,
        categorie: body.categorie,
        startsAt: new Date(body.startsAt),
        endsAt: body.endsAt ? new Date(body.endsAt) : null,
        lieu: body.lieu,
        projectId: body.projectId ?? null,
        inscriptionActive: body.inscriptionActive,
        placesMax: body.placesMax,
        repondreAvant: body.repondreAvant ? new Date(body.repondreAvant) : null,
        listeAttenteActive: body.listeAttenteActive,
        visibiliteParticipants: body.visibiliteParticipants,
        personnesMax: body.personnesMax,
        now,
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(await createdDetail(result.value, userId, now), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/groups/{groupId}/evenements",
      tags: ["evenements"],
      summary:
        "Agenda du groupe : à venir (défaut, chronologique), passés, un mois civil (vue calendrier) ou propositions (les siennes, ou toutes pour un administrateur/modérateur). Filtres projet et catégorie ; pagination bornée (50, 200 pour un mois)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId, query: listEventsQuerySchema },
      responses: {
        200: { content: { "application/json": { schema: eventsListResponseSchema } }, description: "Événements." },
        400: errorResponse("Paramètres invalides (mois obligatoire pour la section MOIS)."),
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux membres actifs du groupe."),
        404: errorResponse("Projet de filtre introuvable dans ce groupe."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const query = c.req.valid("query");
      const result = await eventService.list({
        groupId,
        requestingUserId: userId,
        section: query.section,
        month: parseMonth(query.mois),
        projectId: query.projectId,
        categorie: query.categorie,
        limit: query.limit,
        offset: query.offset,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(
        { items: result.value.items.map(toEventResponse), total: result.value.total, limit: result.value.limit, offset: result.value.offset },
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/groups/{groupId}/prochain-evenement",
      tags: ["evenements"],
      summary: "Bloc « À la une » : le prochain événement publié, en cours compris (null : la ligne n'apparaît pas)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId },
      responses: {
        200: { content: { "application/json": { schema: nextEventResponseSchema } }, description: "Prochain événement ou null." },
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux membres actifs du groupe."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const result = await eventService.nextForUne({ groupId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json({ evenement: result.value ? toEventResponse(result.value) : null }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/agenda/evenements/{eventId}",
      tags: ["evenements"],
      summary:
        "Lit un événement (statut affiché, places, ma réponse). Proposé ou refusé : visible de son auteur et des administrateurs/modérateurs seulement (404 pour les autres)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithEventId },
      responses: {
        200: { content: { "application/json": { schema: eventDetailResponseSchema } }, description: "Événement." },
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux membres actifs du groupe."),
        404: errorResponse("Événement introuvable (ou non visible)."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { eventId } = c.req.valid("param");
      const result = await detailOf(eventId, userId, new Date());
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toDetailResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "patch",
      path: "/agenda/evenements/{eventId}",
      tags: ["evenements"],
      summary:
        "Modifie un événement (administrateur, modérateur, organisateur ; l'auteur d'une proposition en attente). Un changement de date, d'heure ou de lieu notifie les « Je viens » / « Peut-être » avec le détail (R-1070) ; une hausse de limite fait avancer la liste d'attente",
      middleware: [requireAuth, manageLimiter] as const,
      request: { params: paramsWithEventId, body: { content: { "application/json": { schema: updateEventBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: eventDetailResponseSchema } }, description: "Événement modifié." },
        400: errorResponse("Entrée invalide, ou réglage incompatible avec les réponses existantes."),
        401: errorResponse("Session requise."),
        403: errorResponse("Droit insuffisant ; PROJECT_CLOSED si le projet de rattachement est clos."),
        404: errorResponse("Événement ou projet introuvable."),
        409: errorResponse("Événement annulé, refusé ou terminé (NOT_EDITABLE)."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { eventId } = c.req.valid("param");
      const body = c.req.valid("json");
      const now = new Date();
      const result = await eventService.update({
        eventId,
        requestingUserId: userId,
        titre: body.titre,
        categorie: body.categorie,
        startsAt: body.startsAt ? new Date(body.startsAt) : undefined,
        description: body.description,
        endsAt: body.endsAt === undefined ? undefined : body.endsAt === null ? null : new Date(body.endsAt),
        lieu: body.lieu,
        projectId: body.projectId,
        inscriptionActive: body.inscriptionActive,
        placesMax: body.placesMax,
        repondreAvant: body.repondreAvant === undefined ? undefined : body.repondreAvant === null ? null : new Date(body.repondreAvant),
        listeAttenteActive: body.listeAttenteActive,
        visibiliteParticipants: body.visibiliteParticipants,
        personnesMax: body.personnesMax,
        now,
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      const detail = await detailOf(eventId, userId, now);
      if (!detail.ok) return c.json({ error: detail.error, message: detail.message }, statusForError(detail.error));
      return c.json({ ...toDetailResponse(detail.value), avisNonEnvoye: result.value.noticeSuppressed }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/agenda/evenements/{eventId}/annuler",
      tags: ["evenements"],
      summary: "Annule un événement avec un motif facultatif (R-1071) : il reste visible « Annulé », les participants sont notifiés, plus de réponses ni de rappel",
      middleware: [requireAuth, manageLimiter] as const,
      request: { params: paramsWithEventId, body: { content: { "application/json": { schema: cancelEventBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: eventDetailResponseSchema } }, description: "Événement annulé." },
        400: errorResponse("Motif invalide."),
        401: errorResponse("Session requise."),
        403: errorResponse("Droit insuffisant."),
        404: errorResponse("Événement introuvable."),
        409: errorResponse("Déjà annulé (ALREADY_CANCELLED), terminé ou non publié (NOT_EDITABLE)."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { eventId } = c.req.valid("param");
      const body = c.req.valid("json");
      const now = new Date();
      const result = await eventService.cancel({ eventId, requestingUserId: userId, motif: body.motif ?? null, now });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      const detail = await detailOf(eventId, userId, now);
      if (!detail.ok) return c.json({ error: detail.error, message: detail.message }, statusForError(detail.error));
      return c.json(toDetailResponse(detail.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/agenda/evenements/{eventId}/valider",
      tags: ["evenements"],
      summary: "Valide une proposition (administrateur ou modérateur) : publiée, le proposant en devient l'organisateur (R-1089)",
      middleware: [requireAuth, manageLimiter] as const,
      request: { params: paramsWithEventId },
      responses: {
        200: { content: { "application/json": { schema: eventDetailResponseSchema } }, description: "Proposition validée." },
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux administrateurs et modérateurs actifs ; PROJECT_CLOSED si le projet est clos."),
        404: errorResponse("Événement introuvable."),
        409: errorResponse("Déjà traitée (ALREADY_DECIDED) ou déjà passée (NOT_EDITABLE)."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { eventId } = c.req.valid("param");
      const now = new Date();
      const result = await eventService.validate({ eventId, requestingUserId: userId, now });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      const detail = await detailOf(eventId, userId, now);
      if (!detail.ok) return c.json({ error: detail.error, message: detail.message }, statusForError(detail.error));
      return c.json(toDetailResponse(detail.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/agenda/evenements/{eventId}/refuser",
      tags: ["evenements"],
      summary: "Refuse une proposition avec un motif OBLIGATOIRE, envoyé à son auteur (R-1088)",
      middleware: [requireAuth, manageLimiter] as const,
      request: { params: paramsWithEventId, body: { content: { "application/json": { schema: refuseEventBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: eventDetailResponseSchema } }, description: "Proposition refusée." },
        400: errorResponse("Motif manquant ou invalide."),
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux administrateurs et modérateurs actifs."),
        404: errorResponse("Événement introuvable."),
        409: errorResponse("Déjà traitée (ALREADY_DECIDED)."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { eventId } = c.req.valid("param");
      const body = c.req.valid("json");
      const now = new Date();
      const result = await eventService.refuse({ eventId, requestingUserId: userId, motif: body.motif, now });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      const detail = await detailOf(eventId, userId, now);
      if (!detail.ok) return c.json({ error: detail.error, message: detail.message }, statusForError(detail.error));
      return c.json(toDetailResponse(detail.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "put",
      path: "/agenda/evenements/{eventId}/reponse",
      tags: ["evenements"],
      summary:
        "Répond « Je viens » / « Peut-être » / « Je ne viens pas » avec un nombre de personnes (1 à 20, 1 par défaut). Modifiable jusqu'au début (ou la date limite) ; avec limite de places, EVENT_FULL ou liste d'attente FIFO",
      middleware: [requireAuth, respondLimiter] as const,
      request: { params: paramsWithEventId, body: { content: { "application/json": { schema: respondEventBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: eventDetailResponseSchema } }, description: "Réponse enregistrée (EN_ATTENTE si placée en liste d'attente)." },
        400: errorResponse("Réponse ou nombre de personnes invalide."),
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux membres actifs du groupe."),
        404: errorResponse("Événement introuvable."),
        409: errorResponse("Complet (EVENT_FULL), réponses closes (RESPONSES_CLOSED), sans inscription (REGISTRATION_DISABLED), non publié ou annulé (NOT_PUBLISHED)."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { eventId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await eventService.respond({ eventId, requestingUserId: userId, reponse: body.reponse, personnes: body.personnes, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toDetailResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/agenda/evenements/{eventId}/participants",
      tags: ["evenements"],
      summary:
        "Participants : totaux pour tous ; noms selon la visibilité (liste : tous les membres voient inscrits et « peut-être » ; nombre seulement : AUCUN nom pour un simple membre, `null`) ; l'organisateur, les administrateurs et modérateurs voient tout, files d'attente et refus compris",
      middleware: [requireAuth] as const,
      request: { params: paramsWithEventId },
      responses: {
        200: { content: { "application/json": { schema: eventParticipantsResponseSchema } }, description: "Participants." },
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux membres actifs du groupe."),
        404: errorResponse("Événement introuvable."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { eventId } = c.req.valid("param");
      const result = await eventService.participants({ eventId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toParticipantsResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/agenda/evenements/{eventId}/calendrier.ics",
      tags: ["evenements"],
      summary: "« Ajouter à mon agenda » : fichier iCalendar (RFC 5545, text/calendar) de l'événement, UID stable",
      middleware: [requireAuth] as const,
      request: { params: paramsWithEventId },
      responses: {
        200: { content: { "text/calendar": { schema: z.string() } }, description: "Fichier .ics (pièce jointe)." },
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux membres actifs du groupe."),
        404: errorResponse("Événement introuvable."),
        409: errorResponse("Événement non publié (NOT_PUBLISHED)."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { eventId } = c.req.valid("param");
      const result = await eventService.ics({ eventId, requestingUserId: userId, now: new Date(), webBaseUrl });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      // Nom de fichier ASCII déjà assaini (icsFileName) : ni guillemet, ni séparateur, ni retour à la ligne.
      return c.body(result.value.content, 200, {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="${result.value.filename}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
    },
  );
  app.openapi(
    createRoute({
      method: "delete",
      path: "/agenda/evenements/{eventId}",
      tags: ["evenements"],
      summary: "Retire sa proposition d'événement tant qu'elle est en attente de validation (son auteur seulement)",
      middleware: [requireAuth, manageLimiter] as const,
      request: { params: paramsWithEventId },
      responses: {
        200: { content: { "application/json": { schema: eventAckResponseSchema } }, description: "Proposition retirée." },
        401: errorResponse("Session requise."),
        403: errorResponse("Seul l'auteur de la proposition peut la retirer."),
        404: errorResponse("Événement introuvable."),
        409: errorResponse("Proposition déjà traitée (ALREADY_DECIDED)."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { eventId } = c.req.valid("param");
      const result = await eventService.withdraw({ eventId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json({ ok: true as const }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "delete",
      path: "/agenda/evenements/{eventId}/reponses/{userId}",
      tags: ["evenements"],
      summary:
        "Retire la réponse d'une personne ou son rang en liste d'attente (organisateur, administrateur, modérateur) : journal, notification à la personne, la file avance",
      middleware: [requireAuth, manageLimiter] as const,
      request: { params: z.object({ eventId: safeString(1, 64), userId: safeString(1, 64) }) },
      responses: {
        200: { content: { "application/json": { schema: eventAckResponseSchema } }, description: "Réponse retirée." },
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé à l'organisateur, aux administrateurs et aux modérateurs actifs."),
        404: errorResponse("Événement introuvable, ou cette personne n'a pas répondu."),
        409: errorResponse("L'événement n'est pas publié (NOT_PUBLISHED)."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { eventId, userId: targetUserId } = c.req.valid("param");
      const result = await eventService.removeResponse({ eventId, targetUserId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json({ ok: true as const }, 200);
    },
  );

}
