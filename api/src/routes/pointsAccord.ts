import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { errorResponseSchema, pointAccordOthersResponseSchema, pointAccordTopResponseSchema, pointAccordViewResponseSchema } from "../contract";
import type { PointAccordError, PointAccordService, PointAccordView } from "../domain/pointAccordService";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";

const paramsWithSujetId = z.object({ sujetId: z.string() });
const paramsWithArgumentId = z.object({ argumentId: z.string() });

function toViewResponse(v: PointAccordView) {
  return {
    argumentId: v.argumentId,
    argumentOrientation: v.argumentOrientation,
    argumentText: v.argumentText,
    statut: v.statut,
    pour: v.pour,
    contre: v.contre,
    minRatio: v.minRatio,
    validatedAt: v.validatedAt?.toISOString() ?? null,
    validatedByUserId: v.validatedByUserId,
  };
}

/**
 * Mappe chaque code d'erreur du domaine vers le statut HTTP exact déclaré
 * dans les `responses` OpenAPI (même approche que les autres routes de
 * cette tranche, pour ne jamais recourir à un `as <code>`).
 */
function statusForError(error: PointAccordError): 403 | 404 | 409 {
  if (error === "NOT_FOUND") return 404;
  // PROJECT_CLOSED (R-320) : le projet est en lecture seule, l'action est interdite (403, code explicite dans le corps).
  if (error === "FORBIDDEN" || error === "PROJECT_CLOSED") return 403;
  return 409; // NOT_EN_COURS
}

function to403or404(status: 403 | 404 | 409): 403 | 404 {
  return status === 404 ? 404 : 403;
}

export function registerPointAccordRoutes(app: OpenAPIHono<AppEnv>, deps: { pointAccordService: PointAccordService }) {
  const { pointAccordService } = deps;

  app.openapi(
    createRoute({
      method: "get",
      path: "/sujets/{sujetId}/points-accord",
      tags: ["points-accord"],
      summary: "Jusqu'à 3 points d'accord les plus consensuels (R-641, n'apparaît que si au moins un argument remplit les conditions, R-642)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId },
      responses: {
        200: { content: { "application/json": { schema: pointAccordTopResponseSchema } }, description: "Points d'accord." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const result = await pointAccordService.listTopForSujet({ sujetId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json({ top: result.value.top.map(toViewResponse), othersCount: result.value.othersCount }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/sujets/{sujetId}/points-accord/autres",
      tags: ["points-accord"],
      summary: "Les points d'accord au-delà des 3 premiers (R-641)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithSujetId },
      responses: {
        200: { content: { "application/json": { schema: pointAccordOthersResponseSchema } }, description: "Autres points d'accord." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Sujet introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sujetId } = c.req.valid("param");
      const result = await pointAccordService.listOthersForSujet({ sujetId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403or404(statusForError(result.error)));
      return c.json(result.value.map(toViewResponse), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/arguments/{argumentId}/point-accord/valider",
      tags: ["points-accord"],
      summary: "Valide manuellement un point d'accord « En cours » (Administrateur/Modérateur, R-645) ; figé une fois Validé",
      middleware: [requireAuth] as const,
      request: { params: paramsWithArgumentId },
      responses: {
        200: { content: { "application/json": { schema: pointAccordViewResponseSchema } }, description: "Point d'accord validé." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un administrateur ou modérateur actif. Code PROJECT_CLOSED si le projet est clos (lecture seule)." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Contribution ou sujet introuvable." },
        409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Ce point d'accord n'est pas (ou plus) « En cours »." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { argumentId } = c.req.valid("param");
      const result = await pointAccordService.validate({ argumentId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toViewResponse(result.value), 200);
    },
  );
}
