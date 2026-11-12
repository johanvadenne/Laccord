import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { creatorStepsResponseSchema, errorResponseSchema } from "../contract";
import type { CreatorStepsService } from "../domain/creatorStepsService";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";

const params = z.object({ groupId: z.string() });

export function registerCreatorStepsRoutes(app: OpenAPIHono<AppEnv>, deps: { creatorStepsService: CreatorStepsService }) {
  const { creatorStepsService } = deps;
  app.openapi(
    createRoute({
      method: "get",
      path: "/groups/{groupId}/etapes-createur",
      tags: ["groups"],
      summary: "Carte « Prochaines étapes » du créateur du groupe (administrateurs ; cases cochées automatiquement)",
      middleware: [requireAuth] as const,
      request: { params },
      responses: {
        200: { content: { "application/json": { schema: creatorStepsResponseSchema } }, description: "Étapes ; visible=false quand tout est fait ou quand la carte est fermée." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux administrateurs." },
      },
    }),
    async (c) => {
      const result = await creatorStepsService.get({ groupId: c.req.valid("param").groupId, requestingUserId: getAuthedUserId(c), now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 403);
      return c.json(result.value, 200);
    },
  );
  app.openapi(
    createRoute({
      method: "post",
      path: "/groups/{groupId}/etapes-createur/fermer",
      tags: ["groups"],
      summary: "Ferme la carte « Prochaines étapes » (réservé à un administrateur, idempotent)",
      middleware: [requireAuth] as const,
      request: { params },
      responses: {
        200: { content: { "application/json": { schema: creatorStepsResponseSchema } }, description: "Carte fermée." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux administrateurs." },
      },
    }),
    async (c) => {
      const result = await creatorStepsService.close({ groupId: c.req.valid("param").groupId, requestingUserId: getAuthedUserId(c), now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 403);
      return c.json({ visible: false, steps: [] }, 200);
    },
  );
}
