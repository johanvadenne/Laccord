import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  addAvantageInconvenientBodySchema,
  addChoixOptionBodySchema,
  castChoixVoteBodySchema,
  choixAvisRapideResponseSchema,
  choixAvisRapideSummaryResponseSchema,
  choixBalanceResponseSchema,
  choixDtoSchema,
  choixItemWithCountsResponseSchema,
  choixListResponseSchema,
  choixOptionDtoSchema,
  choixOptionsListResponseSchema,
  choixVoteResultsResponseSchema,
  createChoixBodySchema,
  createChoixResponseSchema,
  errorResponseSchema,
  giveChoixAvisRapideBodySchema,
  reactToChoixItemBodySchema,
  reactionCountsResponseSchema,
} from "../contract";
import type { ChoixAvantageInconvenientWithCounts, ChoixError, ChoixService, VoteResults } from "../domain/choixService";
import type { Choix, ChoixAvisRapide, ChoixOption } from "../domain/types";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";

const paramsWithSujetId = z.object({ sujetId: z.string() });
const paramsWithChoixId = z.object({ choixId: z.string() });
const paramsWithOptionId = z.object({ optionId: z.string() });
const paramsWithItemId = z.object({ itemId: z.string() });

function toChoixResponse(choix: Choix) {
  return {
    id: choix.id,
    sujetId: choix.sujetId,
    authorUserId: choix.authorUserId,
    title: choix.title,
    detail: choix.detail,
    status: choix.status,
    voteDebutAt: choix.voteDebutAt.toISOString(),
    voteDeadlineAt: choix.voteDeadlineAt?.toISOString() ?? null,
    retainedOptionId: choix.retainedOptionId,
    closedAt: choix.closedAt?.toISOString() ?? null,
    createdAt: choix.createdAt.toISOString(),
  };
}

function toOptionResponse(option: ChoixOption) {
  return { id: option.id, choixId: option.choixId, label: option.label, ordre: option.ordre, createdAt: option.createdAt.toISOString() };
}

function toItemResponse(item: ChoixAvantageInconvenientWithCounts) {
  return {
    id: item.id,
    choixOptionId: item.choixOptionId,
    authorUserId: item.authorUserId,
    type: item.type,
    text: item.text,
    createdAt: item.createdAt.toISOString(),
    dAccordCount: item.dAccordCount,
    pasDAccordCount: item.pasDAccordCount,
    ownReaction: item.ownReaction,
  };
}

function toAvisRapideResponse(avis: ChoixAvisRapide) {
  return {
    id: avis.id,
    choixId: avis.choixId,
    userId: avis.userId,
    optionId: avis.optionId,
    jeNeSaisPas: avis.jeNeSaisPas,
    firstGivenAt: avis.firstGivenAt.toISOString(),
    updatedAt: avis.updatedAt.toISOString(),
  };
}

function toResultsResponse(results: VoteResults) {
  return {
    participantCount: results.participantCount,
    ownVote: results.ownVote,
    revealed: results.revealed,
    tally: results.tally,
    outcome: results.outcome,
  };
}

/**
 * Mappe chaque code d'erreur du domaine vers le statut HTTP exact déclaré
 * dans les `responses` OpenAPI (même approche que routes/questions.ts et
 * routes/arguments.ts, pour ne jamais recourir à un `as <code>`).
 */
function statusForError(error: ChoixError): 400 | 403 | 404 | 409 {
  if (error === "NOT_FOUND" || error === "OPTION_NOT_FOUND" || error === "ITEM_NOT_FOUND") return 404;
  // PROJECT_CLOSED (R-320) : le projet est en lecture seule, l'action est interdite (403, code explicite dans le corps).
  if (error === "FORBIDDEN" || error === "RESTRICTED" || error === "PROJECT_CLOSED") return 403;
  if (
    error === "NOT_IN_DEBAT" ||
    error === "NOT_IN_DISCUSSION" ||
    error === "NOT_IN_VOTE" ||
    error === "ALREADY_STARTED" ||
    error === "CANNOT_REACT_TO_OWN_ITEM"
  ) {
    return 409;
  }
  return 400;
}

function to403or404(status: 400 | 403 | 404 | 409): 403 | 404 {
  return status === 404 ? 404 : 403;
}

function to403or404or409(status: 400 | 403 | 404 | 409): 403 | 404 | 409 {
  if (status === 404) return 404;
  if (status === 409) return 409;
  return 403;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export function registerChoixRoutes(app: OpenAPIHono<AppEnv>, deps: { choixService: ChoixService }) {
  const { choixService } = deps;

  app.openapi(
    createRoute({
      method: "post",
      path: "/sujets/{sujetId}/choix",
      tags: ["choix"],
      summary: "Propose un Choix à faire, 2 à 4 options (R-750/751, pendant le débat uniquement)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId, body: { content: { "application/json": { schema: createChoixBodySchema } } } },
      responses: {
        201: { content: { "application/json": { schema: createChoixResponseSchema } }, description: "Choix à faire créé." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Entrée invalide (titre, 2 à 4 options)." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Le débat n'est pas ouvert." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const body = c.req.valid("json");
      const now = new Date();
      // R-750 : la date de passage au vote est affichée dès la création ; si
      // elle n'est pas fournie explicitement, un délai par défaut de 7 jours
      // est appliqué (même ordre de grandeur que le vote d'intérêt).
      const voteDebutAt = body.voteDebutAt ? new Date(body.voteDebutAt) : new Date(now.getTime() + SEVEN_DAYS_MS);
      const result = await choixService.createChoix({
        sujetId,
        requestingUserId: userId,
        title: body.title,
        detail: body.detail ?? null,
        options: body.options,
        voteDebutAt,
        now,
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json({ choix: toChoixResponse(result.value.choix), options: result.value.options.map(toOptionResponse) }, 201);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/sujets/{sujetId}/choix",
      tags: ["choix"],
      summary: "Liste les choix à faire d'un sujet",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId },
      responses: {
        200: { content: { "application/json": { schema: choixListResponseSchema } }, description: "Choix à faire." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const result = await choixService.listChoixForSujet({ sujetId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(result.value.map(toChoixResponse), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/choix/{choixId}",
      tags: ["choix"],
      summary: "Lit un choix à faire (démarrage/clôture automatiques du vote résolus ici, R-750/757)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithChoixId },
      responses: {
        200: { content: { "application/json": { schema: choixDtoSchema } }, description: "Choix à faire." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Choix à faire introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { choixId } = c.req.valid("param");
      const result = await choixService.getChoix({ choixId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(toChoixResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/choix/{choixId}/options",
      tags: ["choix"],
      summary: "Liste les options d'un choix à faire",
      middleware: [requireAuth] as const,
      request: { params: paramsWithChoixId },
      responses: {
        200: { content: { "application/json": { schema: choixOptionsListResponseSchema } }, description: "Options." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Choix à faire introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { choixId } = c.req.valid("param");
      const result = await choixService.listOptions({ choixId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(result.value.map(toOptionResponse), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/choix/{choixId}/options",
      tags: ["choix"],
      summary: "Ajoute une option pendant la discussion, limite 4 (R-756, auteur ou admin/modérateur)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithChoixId, body: { content: { "application/json": { schema: addChoixOptionBodySchema } } } },
      responses: {
        201: { content: { "application/json": { schema: choixOptionDtoSchema } }, description: "Option ajoutée." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Entrée invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à l'auteur ou à un administrateur/modérateur actif. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Choix à faire introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Discussion terminée, ou 4 options déjà atteintes." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { choixId } = c.req.valid("param");
      const { label } = c.req.valid("json");
      const result = await choixService.addOption({ choixId, requestingUserId: userId, label, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toOptionResponse(result.value), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/choix-options/{optionId}/avantages-inconvenients",
      tags: ["choix"],
      summary: "Ajoute un avantage ou un inconvénient à une option, pendant la discussion (R-752 à R-755)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithOptionId, body: { content: { "application/json": { schema: addAvantageInconvenientBodySchema } } } },
      responses: {
        201: { content: { "application/json": { schema: choixItemWithCountsResponseSchema } }, description: "Avantage/inconvénient créé." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Entrée invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Option introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "La discussion est terminée." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { optionId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await choixService.addAvantageInconvenient({
        choixOptionId: optionId,
        requestingUserId: userId,
        type: body.type,
        text: body.text,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toItemResponse({ ...result.value, dAccordCount: 0, pasDAccordCount: 0, ownReaction: null }), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/choix-items/{itemId}/react",
      tags: ["choix"],
      summary: "Réagit D'accord / Pas d'accord à un avantage/inconvénient (comme pour un Argument)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithItemId, body: { content: { "application/json": { schema: reactToChoixItemBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: reactionCountsResponseSchema } }, description: "Réaction enregistrée." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Contribution introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Impossible de réagir à sa propre contribution, ou choix clôturé." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { itemId } = c.req.valid("param");
      const { type } = c.req.valid("json");
      const result = await choixService.reactToAvantageInconvenient({ itemId, requestingUserId: userId, type, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json(result.value, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/choix/{choixId}/balance",
      tags: ["choix"],
      summary: "Balance avantages/inconvénients par option, les 3 plus soutenus au départ (réutilise la logique de la tranche 2a)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithChoixId },
      responses: {
        200: { content: { "application/json": { schema: choixBalanceResponseSchema } }, description: "Balance par option." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Choix à faire introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { choixId } = c.req.valid("param");
      const result = await choixService.getBalance({ choixId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      const response: Record<string, { avantage: ReturnType<typeof toSideResponse>; inconvenient: ReturnType<typeof toSideResponse> }> = {};
      for (const [optionId, side] of Object.entries(result.value)) {
        response[optionId] = { avantage: toSideResponse(side.avantage), inconvenient: toSideResponse(side.inconvenient) };
      }
      return c.json(response, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/choix/{choixId}/avis-rapide",
      tags: ["choix"],
      summary: "« Pour l'instant, vous penchez pour… » (facultatif, modifiable)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithChoixId, body: { content: { "application/json": { schema: giveChoixAvisRapideBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: choixAvisRapideResponseSchema } }, description: "Avis rapide enregistré." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Choisissez une option, ou « Je ne sais pas », mais pas les deux." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Choix à faire ou option introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Ce choix à faire est clôturé." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { choixId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await choixService.giveAvisRapide({
        choixId,
        requestingUserId: userId,
        optionId: body.optionId ?? null,
        jeNeSaisPas: body.jeNeSaisPas,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toAvisRapideResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/choix/{choixId}/avis-rapide",
      tags: ["choix"],
      summary: "Répartition de l'avis rapide, cachée tant qu'on n'a pas répondu (même règle que les autres avis)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithChoixId },
      responses: {
        200: { content: { "application/json": { schema: choixAvisRapideSummaryResponseSchema } }, description: "Avis rapide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Choix à faire introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { choixId } = c.req.valid("param");
      const result = await choixService.getAvisRapideSummary({ choixId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(result.value, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/choix/{choixId}/start-vote",
      tags: ["choix"],
      summary: "Démarre le vote avant la date prévue (auteur du Choix, ou administrateur/modérateur, R-750)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithChoixId },
      responses: {
        200: { content: { "application/json": { schema: choixDtoSchema } }, description: "Vote démarré." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à l'auteur ou à un administrateur/modérateur actif. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Choix à faire introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Le vote est déjà démarré, ou ce choix est clôturé." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { choixId } = c.req.valid("param");
      const result = await choixService.startVote({ choixId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json(toChoixResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/choix/{choixId}/vote",
      tags: ["choix"],
      summary: "Vote (simple à 2 options, ou par approbation à 3-4 options), modifiable jusqu'à l'échéance (R-756b/c, R-758)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithChoixId, body: { content: { "application/json": { schema: castChoixVoteBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: choixVoteResultsResponseSchema } }, description: "Vote enregistré (résultats cachés tant que le vote est ouvert, R-757)." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Vote invalide pour ce type de choix à faire." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Choix à faire ou option introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Le vote n'est pas ouvert." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { choixId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await choixService.castVote({
        choixId,
        requestingUserId: userId,
        optionIds: body.optionIds,
        lesDeuxConvient: body.lesDeuxConvient,
        aucuneConvient: body.aucuneConvient,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json(toResultsResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/choix/{choixId}/results",
      tags: ["choix"],
      summary: "Résultats du vote : participation seule pendant le vote, résultat complet révélé à la clôture (R-757)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithChoixId },
      responses: {
        200: { content: { "application/json": { schema: choixVoteResultsResponseSchema } }, description: "Résultats." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Choix à faire introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { choixId } = c.req.valid("param");
      const result = await choixService.getResults({ choixId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(toResultsResponse(result.value), 200);
    },
  );
}

function toSideResponse(side: { shown: ChoixAvantageInconvenientWithCounts[]; remainingCount: number; totalCount: number }) {
  return { shown: side.shown.map(toItemResponse), remainingCount: side.remainingCount, totalCount: side.totalCount };
}
