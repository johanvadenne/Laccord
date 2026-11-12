import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  createPollBodySchema,
  createPollDebateBodySchema,
  createPollEventBodySchema,
  errorResponseSchema,
  listPollsQuerySchema,
  pollDebateResponseSchema,
  pollDetailResponseSchema,
  pollEventResponseSchema,
  pollForUneResponseSchema,
  pollParticipantsResponseSchema,
  pollResultsResponseSchema,
  pollSettingsResponseSchema,
  pollsListResponseSchema,
  respondPollBodySchema,
  safeString,
  updatePollSettingsBodySchema,
} from "../contract";
import { ANON_MIN_RESPONDENTS } from "../domain/pollLifecycle";
import type { PollDetail, PollError, PollResultsOutcome, PollService, PollSummary } from "../domain/pollService";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import { createUserRateLimiter } from "../middleware/userRateLimit";
import type { AppEnv } from "../types";

/** Délai conseillé (secondes) avant de réessayer quand le scellement d'un sondage anonyme est bloqué. */
const SEALING_RETRY_AFTER_SECONDS = 60;

const paramsWithGroupId = z.object({ groupId: safeString(1, 64) });
const paramsWithPollId = z.object({ pollId: safeString(1, 64) });

/** Table exhaustive : ajouter un code d'erreur au domaine casse la compilation tant qu'il n'a pas de statut HTTP. */
const ERROR_STATUS = {
  FORBIDDEN: 403,
  PROJECT_CLOSED: 403,
  RESULTS_HIDDEN: 403,
  NOT_FOUND: 404,
  OPTION_NOT_FOUND: 404,
  INVALID_INPUT: 400,
  MULTIPLE_NOT_ALLOWED: 400,
  TOO_MANY_POLLS: 429,
  TOO_MANY_EVENTS: 429,
  POLL_CLOSED: 409,
  ALREADY_CLOSED: 409,
  SEALING_PENDING: 503,
  NOT_FINISHED: 409,
  NO_DISAGREEMENT: 409,
  NOT_DATES: 409,
  NO_BEST_DATE: 409,
  NOT_NOMINATIVE: 409,
} as const satisfies Record<PollError, 400 | 403 | 404 | 409 | 429 | 503>;

/** Statut HTTP d'une erreur ; le type de retour suit l'union exacte d'erreurs de l'opération (aucun cast). */
function statusForError<E extends PollError>(error: E): (typeof ERROR_STATUS)[E] {
  return ERROR_STATUS[error];
}

function errorResponse(description: string) {
  return { content: { "application/json": { schema: errorResponseSchema } }, description };
}

const iso = (d: Date | null) => d?.toISOString() ?? null;

export function toPollResponse(summary: PollSummary) {
  const p = summary.poll;
  return {
    id: p.id,
    groupId: p.groupId,
    projectId: p.projectId,
    projectName: summary.projectName,
    createdByUserId: p.createdByUserId,
    auteurNom: summary.auteurNom,
    question: p.question,
    format: p.format,
    multiple: p.multiple,
    anonyme: p.anonyme,
    resultatsApresReponse: p.resultatsApresReponse,
    endsAt: p.endsAt.toISOString(),
    closedAt: iso(p.closedAt),
    statut: summary.status,
    participantCount: summary.participantCount,
    aRepondu: summary.aRepondu,
    debatSujetId: p.debatSujetId,
    evenementId: p.evenementId,
    options: summary.options.map((o) => ({ id: o.id, position: o.position, label: o.label, startsAt: iso(o.startsAt), endsAt: iso(o.endsAt) })),
    createdAt: p.createdAt.toISOString(),
  };
}

export function toPollDetailResponse(detail: PollDetail) {
  return {
    ...toPollResponse(detail),
    monChoix: detail.monChoix ? detail.monChoix.map((l) => ({ optionId: l.optionId, valeur: l.value })) : null,
    canRespond: detail.canRespond,
    canClose: detail.canClose,
    resultatsVisibles: detail.acces.visible,
    resultatsMasquesRaison: detail.acces.visible ? null : detail.acces.reason,
    seuilAnonymeMin: detail.seuilAnonymeMin,
    canSeeNames: detail.canSeeNames,
    desaccord: detail.desaccord,
    seuilDebatPct: detail.seuilDebatPct,
    canCreateDebate: detail.canCreateDebate,
    canCreateEvent: detail.canCreateEvent,
  };
}

export function toPollResultsResponse(outcome: PollResultsOutcome) {
  const view = outcome.view;
  return {
    visible: outcome.acces.visible,
    raison: outcome.acces.visible ? null : outcome.acces.reason,
    participantCount: outcome.participantCount,
    seuilAnonymeMin: outcome.seuilAnonymeMin,
    seuilDebatPct: outcome.seuilDebatPct,
    // Accès refusé : la clé `resultats` vaut null, aucun total n'existe dans la réponse.
    resultats: view
      ? {
          repondants: view.respondents,
          options: view.options.map((o) => ({
            optionId: o.optionId,
            position: o.position,
            nombre: o.count,
            siBesoin: o.siBesoin,
            non: o.non,
            pourcentage: o.pourcentage,
            pourcentageSiBesoin: o.pourcentageSiBesoin,
            meilleure: o.isBest,
          })),
          meilleuresOptions: view.bestOptionIds,
          enTete: view.leaderOptionIds,
        }
      : null,
    desaccord: outcome.desaccord,
  };
}

/** Limites de débit par utilisateur des routes d'écriture (fenêtre d'une minute). */
export interface PollRateLimits {
  /** Réponses : un membre ne martèle pas la route. */
  respondPerMinute: number;
  /** Création, clôture, passerelles, paramètres. */
  managePerMinute: number;
  now?: () => number;
}
const DEFAULT_LIMITS: PollRateLimits = { respondPerMinute: 30, managePerMinute: 30 };

export function registerPollRoutes(app: OpenAPIHono<AppEnv>, deps: { pollService: PollService; limits?: PollRateLimits }) {
  const { pollService } = deps;
  const limits = deps.limits ?? DEFAULT_LIMITS;
  const respondLimiter = createUserRateLimiter({ max: limits.respondPerMinute, windowMs: 60_000, now: limits.now });
  const manageLimiter = createUserRateLimiter({ max: limits.managePerMinute, windowMs: 60_000, now: limits.now });

  app.openapi(
    createRoute({
      method: "post",
      path: "/groups/{groupId}/sondages",
      tags: ["sondages"],
      summary:
        "Crée un sondage INDICATIF (administrateur ou modérateur actif) : question à choix (2 à 10 réponses) ou sondage de dates (2 à 10 créneaux). Les membres actifs sont notifiés ; un sondage anonyme n'affiche ses résultats qu'à la fin",
      middleware: [requireAuth, manageLimiter] as const,
      request: { params: paramsWithGroupId, body: { content: { "application/json": { schema: createPollBodySchema } } } },
      responses: {
        201: { content: { "application/json": { schema: pollDetailResponseSchema } }, description: "Sondage créé." },
        400: errorResponse("Entrée invalide (nombre de réponses, doublons, dates, durée, caractères interdits, anonymat et résultats incompatibles)."),
        401: errorResponse("Session requise."),
        403: errorResponse("Droit insuffisant ; PROJECT_CLOSED si le projet de rattachement est clos."),
        404: errorResponse("Groupe ou projet introuvable dans ce groupe."),
        429: errorResponse("Trop de sondages (TOO_MANY_POLLS) : 20 par auteur et par heure."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await pollService.create({
        groupId,
        requestingUserId: userId,
        question: body.question,
        format: body.format,
        options: body.options,
        dates: body.dates?.map((d) => ({ startsAt: new Date(d.startsAt), endsAt: d.endsAt ? new Date(d.endsAt) : null })),
        multiple: body.multiple,
        anonyme: body.anonyme,
        resultatsApresReponse: body.resultatsApresReponse,
        dureeJours: body.dureeJours,
        endsAt: body.endsAt ? new Date(body.endsAt) : undefined,
        projectId: body.projectId ?? null,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toPollDetailResponse(result.value), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/groups/{groupId}/sondages",
      tags: ["sondages"],
      summary: "Liste les sondages du groupe (en cours ou terminés ; filtres projet et format ; pagination bornée à 50)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId, query: listPollsQuerySchema },
      responses: {
        200: { content: { "application/json": { schema: pollsListResponseSchema } }, description: "Page de sondages." },
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux membres actifs du groupe."),
        404: errorResponse("Groupe introuvable."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const query = c.req.valid("query");
      const result = await pollService.list({
        groupId,
        requestingUserId: userId,
        section: query.section,
        projectId: query.projectId,
        format: query.format,
        limit: query.limit,
        offset: query.offset,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json({ items: result.value.items.map(toPollResponse), total: result.value.total, limit: result.value.limit, offset: result.value.offset }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/groups/{groupId}/sondage-a-la-une",
      tags: ["sondages"],
      summary: "Ligne 📊 de « À la une » : le sondage en cours auquel je n'ai pas répondu, sinon le plus récent ; `null` s'il n'y en a pas",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId },
      responses: {
        200: { content: { "application/json": { schema: pollForUneResponseSchema } }, description: "Sondage ou `null`." },
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux membres actifs du groupe."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const result = await pollService.forUne({ groupId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json({ sondage: result.value ? toPollResponse(result.value) : null }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/groups/{groupId}/sondages/parametres",
      tags: ["sondages"],
      summary: "Paramètres des sondages du groupe : durée par défaut (3 jours) et seuil de suggestion de débat (60 %)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId },
      responses: {
        200: { content: { "application/json": { schema: pollSettingsResponseSchema } }, description: "Paramètres." },
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux membres actifs du groupe."),
        404: errorResponse("Groupe introuvable."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const result = await pollService.getSettings({ groupId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(result.value, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "patch",
      path: "/groups/{groupId}/sondages/parametres",
      tags: ["sondages"],
      summary: "Modifie les paramètres des sondages du groupe (administrateur)",
      middleware: [requireAuth, manageLimiter] as const,
      request: { params: paramsWithGroupId, body: { content: { "application/json": { schema: updatePollSettingsBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: pollSettingsResponseSchema } }, description: "Paramètres modifiés." },
        400: errorResponse("Valeur hors bornes (durée 1 à 90 jours, seuil 50 à 99 %)."),
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux administrateurs actifs."),
        404: errorResponse("Groupe introuvable."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const patch = c.req.valid("json");
      const result = await pollService.updateSettings({ groupId, requestingUserId: userId, patch, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(result.value, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/sondages/{pollId}",
      tags: ["sondages"],
      summary: "Lit un sondage : mention « sondage indicatif », mode d'anonymat (affiché avant de répondre), statut dérivé, ma réponse. Aucun résultat tant que la visibilité ne l'autorise pas",
      middleware: [requireAuth] as const,
      request: { params: paramsWithPollId },
      responses: {
        200: { content: { "application/json": { schema: pollDetailResponseSchema } }, description: "Sondage." },
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux membres actifs du groupe."),
        404: errorResponse("Sondage introuvable."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { pollId } = c.req.valid("param");
      const result = await pollService.get({ pollId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toPollDetailResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "put",
      path: "/sondages/{pollId}/reponse",
      tags: ["sondages"],
      summary: "Répond (ou modifie sa réponse) jusqu'à la clôture : PUT idempotent. Question à choix : les options cochées ; dates : Oui / Si besoin / Non pour CHAQUE date",
      middleware: [requireAuth, respondLimiter] as const,
      request: { params: paramsWithPollId, body: { content: { "application/json": { schema: respondPollBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: pollDetailResponseSchema } }, description: "Réponse enregistrée." },
        400: errorResponse("Réponse invalide (aucune réponse, doublon, plusieurs réponses sur un choix unique : MULTIPLE_NOT_ALLOWED, date manquante)."),
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux membres actifs du groupe."),
        404: errorResponse("Sondage ou réponse (OPTION_NOT_FOUND) introuvable."),
        409: errorResponse("Sondage terminé (POLL_CLOSED), y compris un sondage anonyme clos dont le scellement est encore en attente (jamais de 500)."),
        429: errorResponse("Trop de réponses en peu de temps."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { pollId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await pollService.respond({ pollId, requestingUserId: userId, reponses: body.reponses, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toPollDetailResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/sondages/{pollId}/resultats",
      tags: ["sondages"],
      summary:
        "Résultats : barres, nombre de personnes, pourcentages, meilleure date. Selon la visibilité choisie ; un sondage anonyme n'en montre jamais avant la fin ni sous 3 répondants. Accès refusé : `resultats` vaut null, aucun total n'est renvoyé",
      middleware: [requireAuth] as const,
      request: { params: paramsWithPollId },
      responses: {
        200: { content: { "application/json": { schema: pollResultsResponseSchema } }, description: "Résultats (ou raison du masquage)." },
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux membres actifs du groupe."),
        404: errorResponse("Sondage introuvable."),
        503: errorResponse("SEALING_PENDING : sondage anonyme terminé dont les réponses ne sont pas encore mises sous scellé (enveloppe illisible, reprise automatique). En-tête Retry-After en secondes."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { pollId } = c.req.valid("param");
      const result = await pollService.results({ pollId, requestingUserId: userId, now: new Date() });
      if (!result.ok) {
        if (result.error === "SEALING_PENDING") c.header("Retry-After", String(SEALING_RETRY_AFTER_SECONDS));
        return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      }
      return c.json(toPollResultsResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/sondages/{pollId}/cloturer",
      tags: ["sondages"],
      summary: "Clôture un sondage avant son échéance (administrateur ou modérateur actif) : les résultats sont notifiés une fois",
      middleware: [requireAuth, manageLimiter] as const,
      request: { params: paramsWithPollId },
      responses: {
        200: { content: { "application/json": { schema: pollDetailResponseSchema } }, description: "Sondage clôturé." },
        401: errorResponse("Session requise."),
        403: errorResponse("Droit insuffisant."),
        404: errorResponse("Sondage introuvable."),
        409: errorResponse("Déjà terminé (ALREADY_CLOSED)."),
        503: errorResponse("SEALING_PENDING : le sondage anonyme est clos mais ses réponses ne sont pas encore mises sous scellé (enveloppe illisible, reprise automatique) ; résultats et notification suivront. En-tête Retry-After en secondes."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { pollId } = c.req.valid("param");
      const result = await pollService.close({ pollId, requestingUserId: userId, now: new Date() });
      if (!result.ok) {
        if (result.error === "SEALING_PENDING") c.header("Retry-After", String(SEALING_RETRY_AFTER_SECONDS));
        return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      }
      return c.json(toPollDetailResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/sondages/{pollId}/participants-nominatifs",
      tags: ["sondages"],
      summary: "Qui a répondu quoi (administrateur ou modérateur, sondage NOMINATIF seulement, selon la règle de visibilité des résultats). Jamais pour un sondage anonyme",
      middleware: [requireAuth] as const,
      request: { params: paramsWithPollId },
      responses: {
        200: { content: { "application/json": { schema: pollParticipantsResponseSchema } }, description: "Réponses nominatives." },
        401: errorResponse("Session requise."),
        403: errorResponse("Réservé aux administrateurs et modérateurs actifs ; RESULTS_HIDDEN tant que les résultats ne sont pas visibles."),
        404: errorResponse("Sondage introuvable."),
        409: errorResponse("Sondage anonyme (NOT_NOMINATIVE)."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { pollId } = c.req.valid("param");
      const result = await pollService.participants({ pollId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json({ participants: result.value.participants.map((p) => ({ userId: p.userId, nom: p.nom, reponses: p.reponses.map((l) => ({ optionId: l.optionId, valeur: l.value })) })) }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/sondages/{pollId}/sujet",
      tags: ["sondages"],
      summary:
        "Passerelle vers le débat (administrateur ou modérateur) : « Ce sondage montre un désaccord. En faire un sujet de débat ? » Crée un sujet dans le projet choisi, avec la question et le résumé des réponses (une seule fois)",
      middleware: [requireAuth, manageLimiter] as const,
      request: { params: paramsWithPollId, body: { content: { "application/json": { schema: createPollDebateBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: pollDebateResponseSchema } }, description: "Sujet déjà créé depuis ce sondage (created = false) ou créé maintenant (created = true)." },
        400: errorResponse("Entrée invalide."),
        401: errorResponse("Session requise."),
        403: errorResponse("Droit insuffisant ; PROJECT_CLOSED si le projet est clos ; RESULTS_HIDDEN si trop peu de réponses."),
        404: errorResponse("Sondage ou projet introuvable."),
        409: errorResponse("Sondage pas terminé (NOT_FINISHED) ou sans désaccord (NO_DISAGREEMENT)."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { pollId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await pollService.createDebate({ pollId, requestingUserId: userId, projectId: body.projectId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(result.value, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/sondages/{pollId}/evenement",
      tags: ["sondages"],
      summary: "« Créer l'événement » depuis un sondage de dates terminé (administrateur ou modérateur) : événement à la date retenue, rattaché au même groupe ou projet (une seule fois)",
      middleware: [requireAuth, manageLimiter] as const,
      request: { params: paramsWithPollId, body: { content: { "application/json": { schema: createPollEventBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: pollEventResponseSchema } }, description: "Événement déjà créé (created = false) ou créé maintenant (created = true)." },
        400: errorResponse("Date non retenue, ou événement invalide (date passée)."),
        401: errorResponse("Session requise."),
        403: errorResponse("Droit insuffisant ; PROJECT_CLOSED si le projet est clos ; RESULTS_HIDDEN si trop peu de réponses."),
        404: errorResponse("Sondage introuvable."),
        409: errorResponse("Sondage pas terminé (NOT_FINISHED), pas un sondage de dates (NOT_DATES) ou sans date retenable (NO_BEST_DATE)."),
        429: errorResponse("Trop d'événements créés (TOO_MANY_EVENTS)."),
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { pollId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await pollService.createEvent({ pollId, requestingUserId: userId, optionId: body.optionId, categorie: body.categorie, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(result.value, 200);
    },
  );
}

