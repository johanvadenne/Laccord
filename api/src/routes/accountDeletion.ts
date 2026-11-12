import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { deletionStatusResponseSchema, errorResponseSchema, lastAdminErrorResponseSchema, requestDeletionBodySchema } from "../contract";
import type { AccountDeletionService, DeletionStatus, RequestDeletionError } from "../domain/accountDeletionService";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";

function requestStatus(error: Exclude<RequestDeletionError, "LAST_ADMIN">): 400 | 404 {
  return error === "CONFIRMATION_MISMATCH" ? 400 : 404;
}

export function toDeletionDto(s: DeletionStatus | null) {
  return { suppression: s ? { requestedAt: s.requestedAt.toISOString(), scheduledFor: s.scheduledFor.toISOString() } : null };
}

export function registerAccountDeletionRoutes(app: OpenAPIHono<AppEnv>, deps: { accountDeletionService: AccountDeletionService }) {
  const { accountDeletionService } = deps;

  app.openapi(
    createRoute({
      method: "get",
      path: "/me/suppression",
      tags: ["me"],
      summary: "État de la suppression de mon compte (null si aucune suppression n'est demandée)",
      middleware: [requireAuth] as const,
      responses: {
        200: { content: { "application/json": { schema: deletionStatusResponseSchema } }, description: "État." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
      },
    }),
    async (c) => c.json(toDeletionDto(await accountDeletionService.status({ userId: getAuthedUserId(c) })), 200),
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/me/suppression",
      tags: ["me"],
      summary: "Demande la suppression de mon compte (délai de 30 jours, annulable) ; confirmation forte, refus du dernier administrateur",
      middleware: [requireAuth] as const,
      request: { body: { content: { "application/json": { schema: requestDeletionBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: deletionStatusResponseSchema } }, description: "Suppression demandée (ou déjà demandée : même échéance)." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "CONFIRMATION_MISMATCH : adresse ou mot de confirmation incorrect." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Compte en cours de suppression : seule l'annulation est possible." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Compte introuvable." },
        409: { content: { "application/json": { schema: lastAdminErrorResponseSchema } }, description: "LAST_ADMIN : dernier administrateur d'un groupe qui a d'autres membres ; `groups` liste les groupes bloquants (identifiant et nom) pour proposer le transfert de l'administration." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { confirmation } = c.req.valid("json");
      const result = await accountDeletionService.request({ userId, sessionId: c.get("sessionId") ?? null, confirmation, now: new Date() });
      if (!result.ok) {
        if (result.error === "LAST_ADMIN") return c.json({ error: result.error, message: result.message, groups: result.groups }, 409);
        return c.json({ error: result.error, message: result.message }, requestStatus(result.error));
      }
      return c.json(toDeletionDto(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/me/suppression/annuler",
      tags: ["me"],
      summary: "Annule la suppression de mon compte tant que le délai de 30 jours n'est pas écoulé",
      middleware: [requireAuth] as const,
      responses: {
        200: { content: { "application/json": { schema: deletionStatusResponseSchema } }, description: "Suppression annulée." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Aucune suppression en cours." },
      },
    }),
    async (c) => {
      const result = await accountDeletionService.cancel({ userId: getAuthedUserId(c), now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 404);
      return c.json({ suppression: null }, 200);
    },
  );
}
