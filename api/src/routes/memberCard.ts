import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { errorResponseSchema, memberCardResponseSchema } from "../contract";
import type { MemberCardError, MemberCardService } from "../domain/memberCardService";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";

const params = z.object({ groupId: z.string(), userId: z.string() });

function statusForError(error: MemberCardError): 403 | 404 {
  return error === "NOT_FOUND" ? 404 : 403;
}

export function registerMemberCardRoutes(app: OpenAPIHono<AppEnv>, deps: { memberCardService: MemberCardService }) {
  const { memberCardService } = deps;
  app.openapi(
    createRoute({
      method: "get",
      path: "/groups/{groupId}/members/{userId}/fiche",
      tags: ["groups"],
      summary: "Fiche d'un membre : nom, rôle dans ce groupe, arrivée (jamais de groupes en commun ni de statistiques, R-1705 et R-1706)",
      middleware: [requireAuth] as const,
      request: { params },
      responses: {
        200: { content: { "application/json": { schema: memberCardResponseSchema } }, description: "Fiche du membre." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs du groupe." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Pas de fiche : demande en attente, ancien membre, compte supprimé ou personne inconnue." },
      },
    }),
    async (c) => {
      const requestingUserId = getAuthedUserId(c);
      const { groupId, userId } = c.req.valid("param");
      const result = await memberCardService.get({ groupId, targetUserId: userId, requestingUserId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      const card = result.value;
      return c.json(
        {
          userId: card.userId,
          name: card.name,
          principalName: card.principalName,
          role: card.role,
          membreDepuis: card.membreDepuis.toISOString(),
          self: card.self,
          suspended: card.suspended,
          sanctionsEnCours: card.sanctionsEnCours ? card.sanctionsEnCours.map((s) => ({ niveau: s.niveau, expireAt: s.expireAt ? s.expireAt.toISOString() : null })) : null,
          actions: card.actions,
        },
        200,
      );
    },
  );
}
