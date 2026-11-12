import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  argumentOrientationSchema,
  argumentRepliesListResponseSchema,
  argumentWithCountsResponseSchema,
  balanceResponseSchema,
  createArgumentBodySchema,
  editArgumentBodySchema,
  errorResponseSchema,
  preciseArgumentBodySchema,
  reactToArgumentBodySchema,
  reactionCountsResponseSchema,
  replyToArgumentBodySchema,
} from "../contract";
import type { ArgumentError, ArgumentService, ArgumentWithCounts } from "../domain/argumentService";
import type { ArgumentContribution } from "../domain/types";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";

const paramsWithSujetId = z.object({ sujetId: z.string() });
const paramsWithArgumentId = z.object({ argumentId: z.string() });
const sideQuery = z.object({ orientation: argumentOrientationSchema });

function toArgumentResponse(a: ArgumentWithCounts) {
  return {
    id: a.id,
    sujetId: a.sujetId,
    // Jamais l'id réel d'un auteur anonyme pour qui que ce soit d'autre que
    // lui-même : `displayAuthorUserId` est déjà la valeur rédigée (R-120).
    authorUserId: a.displayAuthorUserId,
    orientation: a.orientation,
    text: a.text,
    detail: a.detail,
    linkedFromArgumentId: a.linkedFromArgumentId,
    withdrawnAt: a.withdrawnAt?.toISOString() ?? null,
    withdrawnTextCleared: a.withdrawnTextCleared,
    createdAt: a.createdAt.toISOString(),
    dAccordCount: a.dAccordCount,
    pasDAccordCount: a.pasDAccordCount,
    replyCount: a.replyCount,
    locked: a.locked,
    precisedByArgumentId: a.precisedByArgumentId,
    ownReaction: a.ownReaction,
    estAnonyme: a.estAnonyme,
    displayAuthorUserId: a.displayAuthorUserId,
    pseudonymeNumero: a.pseudonymeNumero,
    isOwnContribution: a.isOwnContribution,
    isMasked: a.isMasked,
    maskedReason: a.maskedReason,
  };
}

function toBareArgumentResponse(a: ArgumentContribution, pseudonymeNumero: number | null = null) {
  return toArgumentResponse({
    ...a,
    dAccordCount: 0,
    pasDAccordCount: 0,
    replyCount: 0,
    locked: false,
    precisedByArgumentId: null,
    // Ces routes (créer/modifier/préciser) renvoient toujours la contribution
    // de son propre auteur, qui ne peut pas réagir à sa propre contribution.
    ownReaction: null,
    displayAuthorUserId: a.authorUserId,
    pseudonymeNumero,
    isOwnContribution: true,
    isMasked: a.masqueAt !== null,
    maskedReason: null,
  });
}

/**
 * Mappe chaque code d'erreur du domaine vers le statut HTTP exact déclaré
 * dans les `responses` OpenAPI des routes ci-dessous. Le type de retour
 * restreint (au lieu de `number`) permet aux appels `c.json(..., status)`
 * de rester vérifiés par le contrat sans jamais recourir à un `as <code>`
 * qui désactiverait cette vérification (cf. revue sécurité, point 4).
 */
function statusForError(error: ArgumentError): 400 | 403 | 404 | 409 {
  if (error === "NOT_FOUND") return 404;
  // PROJECT_CLOSED (R-320) : le projet est en lecture seule, l'action est interdite (403, code explicite dans le corps).
  if (error === "FORBIDDEN" || error === "RESTRICTED" || error === "PROJECT_CLOSED") return 403;
  if (
    error === "LOCKED" ||
    error === "NOT_LOCKED" ||
    error === "NOT_IN_DEBAT" ||
    error === "ALREADY_WITHDRAWN" ||
    error === "CANNOT_REACT_TO_OWN_ARGUMENT" ||
    error === "HAS_PENDING_REPORT"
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

export function registerArgumentRoutes(app: OpenAPIHono<AppEnv>, deps: { argumentService: ArgumentService }) {
  const { argumentService } = deps;

  app.openapi(
    createRoute({
      method: "post",
      path: "/sujets/{sujetId}/arguments",
      tags: ["arguments"],
      summary: "Donne une raison d'être Pour ou Contre (R-620/621, pendant le débat uniquement)",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithSujetId,
        body: { content: { "application/json": { schema: createArgumentBodySchema } } },
      },
      responses: {
        201: { content: { "application/json": { schema: argumentWithCountsResponseSchema } }, description: "Contribution créée." },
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
      const result = await argumentService.createArgument({
        sujetId,
        requestingUserId: userId,
        orientation: body.orientation,
        text: body.text,
        detail: body.detail ?? null,
        estAnonyme: body.estAnonyme ?? false,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toBareArgumentResponse(result.value), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/sujets/{sujetId}/balance",
      tags: ["arguments"],
      summary: "Balance Pour/Contre : les 3 plus soutenus de chaque côté au départ (R-650/651)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId },
      responses: {
        200: { content: { "application/json": { schema: balanceResponseSchema } }, description: "Balance." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const result = await argumentService.getBalance({ sujetId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(
        {
          pour: {
            shown: result.value.pour.shown.map(toArgumentResponse),
            remainingCount: result.value.pour.remainingCount,
            totalCount: result.value.pour.totalCount,
          },
          contre: {
            shown: result.value.contre.shown.map(toArgumentResponse),
            remainingCount: result.value.contre.remainingCount,
            totalCount: result.value.contre.totalCount,
          },
        },
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/sujets/{sujetId}/arguments",
      tags: ["arguments"],
      summary: "Liste complète d'un côté de la balance (« voir les X autres », R-651)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId, query: sideQuery },
      responses: {
        200: { content: { "application/json": { schema: z.array(argumentWithCountsResponseSchema) } }, description: "Contributions du côté demandé." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const { orientation } = c.req.valid("query");
      const result = await argumentService.listArgumentsBySide({ sujetId, requestingUserId: userId, orientation, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(result.value.map(toArgumentResponse), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/arguments/{argumentId}/react",
      tags: ["arguments"],
      summary: "Réagit D'accord / Pas d'accord (binaire, une seule réaction par personne, R-652/653)",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithArgumentId,
        body: { content: { "application/json": { schema: reactToArgumentBodySchema } } },
      },
      responses: {
        200: { content: { "application/json": { schema: reactionCountsResponseSchema } }, description: "Réaction enregistrée." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Contribution introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Contribution retirée." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { argumentId } = c.req.valid("param");
      const { type } = c.req.valid("json");
      const result = await argumentService.reactToArgument({ argumentId, requestingUserId: userId, type, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      return c.json({ dAccord: result.value.dAccord, pasDAccord: result.value.pasDAccord }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/arguments/{argumentId}/replies",
      tags: ["arguments"],
      summary: "Répond à une contribution, un seul niveau (R-655)",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithArgumentId,
        body: { content: { "application/json": { schema: replyToArgumentBodySchema } } },
      },
      responses: {
        201: { content: { "application/json": { schema: z.object({ id: z.string() }) } }, description: "Réponse créée." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Entrée invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Contribution introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Contribution retirée." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { argumentId } = c.req.valid("param");
      const { text } = c.req.valid("json");
      const result = await argumentService.replyToArgument({ argumentId, requestingUserId: userId, text, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json({ id: result.value.id }, 201);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/arguments/{argumentId}/replies",
      tags: ["arguments"],
      summary: "Liste les réponses à une contribution",
      middleware: [requireAuth] as const,
      request: { params: paramsWithArgumentId },
      responses: {
        200: { content: { "application/json": { schema: argumentRepliesListResponseSchema } }, description: "Réponses." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Contribution introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { argumentId } = c.req.valid("param");
      const result = await argumentService.listReplies({ argumentId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(
        result.value.map((r) => ({ id: r.id, authorUserId: r.authorUserId, text: r.text, createdAt: r.createdAt.toISOString() })),
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "patch",
      path: "/arguments/{argumentId}",
      tags: ["arguments"],
      summary: "Modifie une contribution tant qu'elle n'a reçu ni réaction ni réponse (R-656/657)",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithArgumentId,
        body: { content: { "application/json": { schema: editArgumentBodySchema } } },
      },
      responses: {
        200: { content: { "application/json": { schema: argumentWithCountsResponseSchema } }, description: "Contribution modifiée." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Entrée invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à l'auteur. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Contribution introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Contribution verrouillée." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { argumentId } = c.req.valid("param");
      const body = c.req.valid("json");
      const result = await argumentService.editArgument({
        argumentId,
        requestingUserId: userId,
        text: body.text,
        detail: body.detail ?? null,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toBareArgumentResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/arguments/{argumentId}/withdraw",
      tags: ["arguments"],
      summary: "Retire une contribution : supprimée si aucune réaction/réponse, sinon conservée avec texte masqué (R-659)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithArgumentId },
      responses: {
        200: { content: { "application/json": { schema: z.object({ deleted: z.boolean() }) } }, description: "Contribution retirée." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à l'auteur. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Contribution introuvable." },
        409: {
          content: { "application/json": { schema: errorResponseSchema } },
          description: "Contribution déjà retirée, ou un signalement est encore en attente de traitement (HAS_PENDING_REPORT).",
        },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { argumentId } = c.req.valid("param");
      const result = await argumentService.withdrawArgument({ argumentId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404or409(statusForError(result.error)));
      const deleted = "deleted" in result.value && result.value.deleted === true;
      return c.json({ deleted }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/arguments/{argumentId}/precise",
      tags: ["arguments"],
      summary: "Précise une contribution verrouillée : crée une nouvelle contribution liée (R-658)",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithArgumentId,
        body: { content: { "application/json": { schema: preciseArgumentBodySchema } } },
      },
      responses: {
        201: { content: { "application/json": { schema: argumentWithCountsResponseSchema } }, description: "Précision créée." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Entrée invalide." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à l'auteur. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Contribution introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Contribution pas encore verrouillée." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { argumentId } = c.req.valid("param");
      const { text } = c.req.valid("json");
      const result = await argumentService.preciseArgument({ argumentId, requestingUserId: userId, text, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toBareArgumentResponse(result.value), 201);
    },
  );
}
