import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  closeProblemeManuallyBodySchema,
  createProblemeBodySchema,
  createSolutionBodySchema,
  errorResponseSchema,
  giveProblemeAvisBodySchema,
  problemeAvisSummaryResponseSchema,
  problemeDtoSchema,
  problemesListResponseSchema,
  proposeImprovementBodySchema,
  replyToSolutionBodySchema,
  solutionRepliesListResponseSchema,
  solutionWithCountsResponseSchema,
  solutionsListResponseSchema,
  supportResponseSchema,
} from "../contract";
import type { ProblemeError, ProblemeService, SolutionWithCounts } from "../domain/problemeService";
import type { Probleme, ProblemeAvisValeur } from "../domain/types";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";

const paramsWithSujetId = z.object({ sujetId: z.string() });
const paramsWithProblemeId = z.object({ problemeId: z.string() });
const paramsWithSolutionId = z.object({ solutionId: z.string() });

function toProblemeResponse(p: Probleme & { ownAvis?: ProblemeAvisValeur | null }) {
  return {
    id: p.id,
    sujetId: p.sujetId,
    authorUserId: p.authorUserId,
    title: p.title,
    detail: p.detail,
    status: p.status,
    retainedSolutionId: p.retainedSolutionId,
    closedAt: p.closedAt?.toISOString() ?? null,
    closedByUserId: p.closedByUserId,
    closureComment: p.closureComment,
    createdAt: p.createdAt.toISOString(),
    ownAvis: p.ownAvis,
  };
}

function toSolutionResponse(s: SolutionWithCounts) {
  return {
    id: s.id,
    problemeId: s.problemeId,
    authorUserId: s.authorUserId,
    title: s.title,
    detail: s.detail,
    parentSolutionId: s.parentSolutionId,
    createdAt: s.createdAt.toISOString(),
    supportCount: s.supportCount,
    ownSupport: s.ownSupport,
    replyCount: s.replyCount,
    improvedByIds: s.improvedByIds,
    remainingForRetention: s.remainingForRetention,
  };
}

/**
 * Mappe chaque code d'erreur du domaine vers le statut HTTP exact déclaré
 * dans les `responses` OpenAPI (même approche que routes/questions.ts et
 * routes/arguments.ts, pour ne jamais recourir à un `as <code>`).
 */
function statusForError(error: ProblemeError): 400 | 403 | 404 | 409 {
  if (error === "NOT_FOUND" || error === "SOLUTION_NOT_FOUND") return 404;
  // PROJECT_CLOSED (R-320) : le projet est en lecture seule, l'action est interdite (403, code explicite dans le corps).
  if (error === "FORBIDDEN" || error === "RESTRICTED" || error === "PROJECT_CLOSED") return 403;
  if (
    error === "CLOSED" ||
    error === "ALREADY_CLOSED" ||
    error === "NOT_IN_DEBAT" ||
    error === "NOT_INACTIVE" ||
    error === "CANNOT_SUPPORT_OWN_SOLUTION"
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

export function registerProblemeRoutes(app: OpenAPIHono<AppEnv>, deps: { problemeService: ProblemeService }) {
  const { problemeService } = deps;

  app.openapi(
    createRoute({
      method: "post",
      path: "/sujets/{sujetId}/problemes",
      tags: ["problemes"],
      summary: "Signale un Problème à résoudre (pendant le débat uniquement)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId, body: { content: { "application/json": { schema: createProblemeBodySchema } } } },
      responses: {
        201: { content: { "application/json": { schema: problemeDtoSchema } }, description: "Problème créé." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Entrée invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Le débat n'est pas ouvert." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await problemeService.createProbleme({
        sujetId,
        requestingUserId: userId,
        title: body.title,
        detail: body.detail ?? null,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toProblemeResponse(result.value), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/sujets/{sujetId}/problemes",
      tags: ["problemes"],
      summary: "Liste les problèmes d'un sujet",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId },
      responses: {
        200: { content: { "application/json": { schema: problemesListResponseSchema } }, description: "Problèmes." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const result = await problemeService.listProblemesForSujet({ sujetId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(result.value.map((p) => toProblemeResponse(p)), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/problemes/{problemeId}",
      tags: ["problemes"],
      summary: "Lit un problème (résout la clôture automatique par seuil de soutien si atteinte)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithProblemeId },
      responses: {
        200: { content: { "application/json": { schema: problemeDtoSchema } }, description: "Problème." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Problème introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { problemeId } = c.req.valid("param");
      const result = await problemeService.getProbleme({ problemeId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(toProblemeResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/problemes/{problemeId}/avis",
      tags: ["problemes"],
      summary: "« Est-ce un vrai problème selon vous ? » Oui/Non/Je ne sais pas (facultatif, modifiable, R-710 à R-713)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithProblemeId, body: { content: { "application/json": { schema: giveProblemeAvisBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: problemeAvisSummaryResponseSchema } }, description: "Avis enregistré." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Problème introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Problème déjà clôturé." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { problemeId } = c.req.valid("param");
      const { valeur } = c.req.valid("json");
      const result = await problemeService.giveAvis({ problemeId, requestingUserId: userId, valeur, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json(result.value, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/problemes/{problemeId}/avis",
      tags: ["problemes"],
      summary: "Répartition de l'avis « vrai problème », cachée tant qu'on n'a pas donné le sien (R-712/632)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithProblemeId },
      responses: {
        200: { content: { "application/json": { schema: problemeAvisSummaryResponseSchema } }, description: "Avis." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Problème introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { problemeId } = c.req.valid("param");
      const result = await problemeService.getAvisSummary({ problemeId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(result.value, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/problemes/{problemeId}/solutions",
      tags: ["problemes"],
      summary: "Propose une solution (R-740)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithProblemeId, body: { content: { "application/json": { schema: createSolutionBodySchema } } } },
      responses: {
        201: { content: { "application/json": { schema: solutionWithCountsResponseSchema } }, description: "Solution créée." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Entrée invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Problème introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Problème déjà clôturé." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { problemeId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await problemeService.createSolution({
        problemeId,
        requestingUserId: userId,
        title: body.title,
        detail: body.detail ?? null,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toSolutionResponse({ ...result.value, supportCount: 0, ownSupport: false, replyCount: 0, improvedByIds: [], remainingForRetention: 0 }), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/problemes/{problemeId}/solutions",
      tags: ["problemes"],
      summary: "Liste les solutions, la plus soutenue en premier (R-743)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithProblemeId },
      responses: {
        200: { content: { "application/json": { schema: solutionsListResponseSchema } }, description: "Solutions." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Problème introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { problemeId } = c.req.valid("param");
      const result = await problemeService.listSolutions({ problemeId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(result.value.map(toSolutionResponse), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/solutions/{solutionId}/support",
      tags: ["problemes"],
      summary: "« Me convient » (R-741, un soutien par membre et par solution)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSolutionId },
      responses: {
        200: { content: { "application/json": { schema: supportResponseSchema } }, description: "Soutien enregistré." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Solution introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Impossible de soutenir sa propre solution, ou problème clôturé." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { solutionId } = c.req.valid("param");
      const result = await problemeService.supportSolution({ solutionId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json(result.value, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/solutions/{solutionId}/improvements",
      tags: ["problemes"],
      summary: "Propose une amélioration d'une solution existante : nouvelle solution liée (R-745/746)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSolutionId, body: { content: { "application/json": { schema: proposeImprovementBodySchema } } } },
      responses: {
        201: { content: { "application/json": { schema: solutionWithCountsResponseSchema } }, description: "Amélioration créée." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Entrée invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Solution introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Problème déjà clôturé." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { solutionId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await problemeService.proposeImprovement({
        solutionId,
        requestingUserId: userId,
        title: body.title,
        detail: body.detail ?? null,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toSolutionResponse({ ...result.value, supportCount: 0, ownSupport: false, replyCount: 0, improvedByIds: [], remainingForRetention: 0 }), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/solutions/{solutionId}/replies",
      tags: ["problemes"],
      summary: "Répond à une solution, un seul niveau (R-744)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSolutionId, body: { content: { "application/json": { schema: replyToSolutionBodySchema } } } },
      responses: {
        201: { content: { "application/json": { schema: z.object({ id: z.string() }) } }, description: "Réponse créée." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Entrée invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Solution introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Problème déjà clôturé." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { solutionId } = c.req.valid("param");
      const { text } = c.req.valid("json");
      const result = await problemeService.replyToSolution({ solutionId, requestingUserId: userId, text, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json({ id: result.value.id }, 201);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/solutions/{solutionId}/replies",
      tags: ["problemes"],
      summary: "Liste les réponses à une solution",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSolutionId },
      responses: {
        200: { content: { "application/json": { schema: solutionRepliesListResponseSchema } }, description: "Réponses." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Solution introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { solutionId } = c.req.valid("param");
      const result = await problemeService.listSolutionReplies({ solutionId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(
        result.value.map((r) => ({ id: r.id, authorUserId: r.authorUserId, text: r.text, createdAt: r.createdAt.toISOString() })),
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/problemes/{problemeId}/close",
      tags: ["problemes"],
      summary: "Clôture manuelle après inactivité, issue explicite (Administrateur/Modérateur uniquement)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithProblemeId, body: { content: { "application/json": { schema: closeProblemeManuallyBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: problemeDtoSchema } }, description: "Problème clôturé." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Issue invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur ou modérateur actif. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Problème ou solution introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Délai d'inactivité non écoulé, ou problème déjà clôturé." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { problemeId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await problemeService.closeManually({
        problemeId,
        requestingUserId: userId,
        outcome: body.outcome,
        retainedSolutionId: body.retainedSolutionId ?? null,
        comment: body.comment ?? null,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toProblemeResponse(result.value), 200);
    },
  );
}
