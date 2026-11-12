import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  closeQuestionManuallyBodySchema,
  createQuestionBodySchema,
  errorResponseSchema,
  interestResponseSchema,
  questionDtoSchema,
  questionsListResponseSchema,
  respondToQuestionBodySchema,
  responsesWithSupportListResponseSchema,
  retainResponseBodySchema,
  supportResponseSchema,
} from "../contract";
import type { QuestionError, QuestionService } from "../domain/questionService";
import type { Question } from "../domain/types";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";

const paramsWithSujetId = z.object({ sujetId: z.string() });
const paramsWithQuestionId = z.object({ questionId: z.string() });
const paramsWithResponseId = z.object({ responseId: z.string() });

function toQuestionResponse(q: Question & { interestedCount?: number; ownInterest?: boolean }) {
  return {
    id: q.id,
    sujetId: q.sujetId,
    authorUserId: q.authorUserId,
    title: q.title,
    detail: q.detail,
    status: q.status,
    retainedResponseId: q.retainedResponseId,
    closedAt: q.closedAt?.toISOString() ?? null,
    closedByUserId: q.closedByUserId,
    closureComment: q.closureComment,
    createdAt: q.createdAt.toISOString(),
    interestedCount: q.interestedCount,
    ownInterest: q.ownInterest,
  };
}

/**
 * Mappe chaque code d'erreur du domaine vers le statut HTTP exact déclaré
 * dans les `responses` OpenAPI des routes ci-dessous (voir arguments.ts
 * pour la même approche, qui évite tout `as <code>` désactivant la
 * vérification du contrat).
 */
function statusForError(error: QuestionError): 400 | 403 | 404 | 409 {
  if (error === "NOT_FOUND" || error === "RESPONSE_NOT_FOUND") return 404;
  // PROJECT_CLOSED (R-320) : le projet est en lecture seule, l'action est interdite (403, code explicite dans le corps).
  if (error === "FORBIDDEN" || error === "RESTRICTED" || error === "PROJECT_CLOSED") return 403;
  if (
    error === "CLOSED" ||
    error === "ALREADY_CLOSED" ||
    error === "NOT_IN_DEBAT" ||
    error === "NOT_INACTIVE" ||
    error === "CANNOT_SUPPORT_OWN_RESPONSE"
  ) {
    return 409;
  }
  return 400;
}

/** Restreint un statut complet (400|403|404|409) à un sous-ensemble 403|404. */
function to403or404(status: 400 | 403 | 404 | 409): 403 | 404 {
  return status === 404 ? 404 : 403;
}

/** Restreint un statut complet à un sous-ensemble 403|404|409. */
function to403or404or409(status: 400 | 403 | 404 | 409): 403 | 404 | 409 {
  if (status === 404) return 404;
  if (status === 409) return 409;
  return 403;
}

export function registerQuestionRoutes(app: OpenAPIHono<AppEnv>, deps: { questionService: QuestionService }) {
  const { questionService } = deps;

  app.openapi(
    createRoute({
      method: "post",
      path: "/sujets/{sujetId}/questions",
      tags: ["questions"],
      summary: "Pose une question pendant le débat",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithSujetId,
        body: { content: { "application/json": { schema: createQuestionBodySchema } } },
      },
      responses: {
        201: { content: { "application/json": { schema: questionDtoSchema } }, description: "Question créée." },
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
      const result = await questionService.createQuestion({
        sujetId,
        requestingUserId: userId,
        title: body.title,
        detail: body.detail ?? null,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toQuestionResponse(result.value), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/sujets/{sujetId}/questions",
      tags: ["questions"],
      summary: "Liste les questions d'un sujet (sans réponse en premier, puis les plus demandées, R-660/721)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId },
      responses: {
        200: { content: { "application/json": { schema: questionsListResponseSchema } }, description: "Questions." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const result = await questionService.listQuestionsForSujet({ sujetId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(result.value.map(toQuestionResponse), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/questions/{questionId}",
      tags: ["questions"],
      summary: "Lit une question (résout la clôture automatique par seuil de soutien si atteinte)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithQuestionId },
      responses: {
        200: { content: { "application/json": { schema: questionDtoSchema } }, description: "Question." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Question introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { questionId } = c.req.valid("param");
      const result = await questionService.getQuestion({ questionId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(toQuestionResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/questions/{questionId}/interest",
      tags: ["questions"],
      summary: "« Je me pose aussi la question » (R-720)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithQuestionId },
      responses: {
        200: { content: { "application/json": { schema: interestResponseSchema } }, description: "Intérêt enregistré." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Question introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Question déjà clôturée." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { questionId } = c.req.valid("param");
      const result = await questionService.markInterest({ questionId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json(result.value, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/questions/{questionId}/responses",
      tags: ["questions"],
      summary: "Répond à une question (R-722, lecture seule après clôture R-700)",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithQuestionId,
        body: { content: { "application/json": { schema: respondToQuestionBodySchema } } },
      },
      responses: {
        201: { content: { "application/json": { schema: z.object({ id: z.string() }) } }, description: "Réponse créée." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Entrée invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Question introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Question déjà clôturée." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { questionId } = c.req.valid("param");
      const { text } = c.req.valid("json");
      const result = await questionService.respondToQuestion({ questionId, requestingUserId: userId, text, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json({ id: result.value.id }, 201);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/questions/{questionId}/responses",
      tags: ["questions"],
      summary: "Liste les réponses triées par soutien, la retenue toujours en premier (R-724)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithQuestionId },
      responses: {
        200: { content: { "application/json": { schema: responsesWithSupportListResponseSchema } }, description: "Réponses." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Question introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { questionId } = c.req.valid("param");
      const result = await questionService.listResponsesWithSupport({ questionId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(
        result.value.map((r) => ({
          id: r.id,
          questionId: r.questionId,
          authorUserId: r.authorUserId,
          text: r.text,
          createdAt: r.createdAt.toISOString(),
          supportCount: r.supportCount,
          ownSupport: r.ownSupport,
        })),
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/responses/{responseId}/support",
      tags: ["questions"],
      summary: "« Cette réponse m'aide » (R-723, une seule fois par personne)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithResponseId },
      responses: {
        200: { content: { "application/json": { schema: supportResponseSchema } }, description: "Soutien enregistré." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réponse introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Question déjà clôturée." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { responseId } = c.req.valid("param");
      const result = await questionService.supportResponse({ responseId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json(result.value, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/questions/{questionId}/retain",
      tags: ["questions"],
      summary: "« Cette réponse me convient » : l'auteur retient une réponse, clôture Répondue (R-727)",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithQuestionId,
        body: { content: { "application/json": { schema: retainResponseBodySchema } } },
      },
      responses: {
        200: { content: { "application/json": { schema: questionDtoSchema } }, description: "Réponse retenue, question clôturée." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à l'auteur de la question. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Question ou réponse introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Question déjà clôturée." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { questionId } = c.req.valid("param");
      const { responseId } = c.req.valid("json");
      const result = await questionService.retainResponse({ questionId, responseId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json(toQuestionResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/questions/{questionId}/close",
      tags: ["questions"],
      summary: "Clôture manuelle après inactivité, issue explicite (Administrateur/Modérateur, R-780/781)",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithQuestionId,
        body: { content: { "application/json": { schema: closeQuestionManuallyBodySchema } } },
      },
      responses: {
        200: { content: { "application/json": { schema: questionDtoSchema } }, description: "Question clôturée." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Issue invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur ou modérateur. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Question ou réponse introuvable." },
        409: {
          content: { "application/json": { schema: errorResponseSchema } },
          description: "Délai d'inactivité non écoulé, ou question déjà clôturée.",
        },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { questionId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await questionService.closeManually({
        questionId,
        requestingUserId: userId,
        outcome: body.outcome,
        retainedResponseId: body.retainedResponseId ?? null,
        comment: body.comment ?? null,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toQuestionResponse(result.value), 200);
    },
  );
}
