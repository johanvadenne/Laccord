import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { errorResponseSchema, preferencesResponseSchema, updatePreferencesBodySchema } from "../contract";
import type { PreferencesService } from "../domain/preferencesService";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";

const keyParams = z.object({ key: z.string() });

export function registerPreferencesRoutes(app: OpenAPIHono<AppEnv>, deps: { preferencesService: PreferencesService }) {
  const { preferencesService } = deps;

  app.openapi(
    createRoute({
      method: "get",
      path: "/me/preferences",
      tags: ["me"],
      summary: "Mes préférences d'affichage (thème, palette, bulles) et explications déjà vues",
      middleware: [requireAuth] as const,
      responses: {
        200: { content: { "application/json": { schema: preferencesResponseSchema } }, description: "Préférences (valeurs par défaut si jamais modifiées)." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
      },
    }),
    async (c) => c.json(await preferencesService.get(getAuthedUserId(c)), 200),
  );

  app.openapi(
    createRoute({
      method: "patch",
      path: "/me/preferences",
      tags: ["me"],
      summary: "Modifie mes préférences d'affichage (champs absents inchangés)",
      middleware: [requireAuth] as const,
      request: { body: { content: { "application/json": { schema: updatePreferencesBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: preferencesResponseSchema } }, description: "Préférences enregistrées." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Valeur inconnue." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
      },
    }),
    async (c) => {
      const result = await preferencesService.update(getAuthedUserId(c), c.req.valid("json"), new Date());
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 400);
      return c.json(result.value, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/me/decouverte/{key}/vue",
      tags: ["me"],
      summary: "Marque une explication comme vue (R-1720 : une seule fois, idempotent)",
      middleware: [requireAuth] as const,
      request: { params: keyParams },
      responses: {
        200: { content: { "application/json": { schema: preferencesResponseSchema } }, description: "Explication marquée." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Explication inconnue." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
      },
    }),
    async (c) => {
      const result = await preferencesService.markSeen(getAuthedUserId(c), c.req.valid("param").key, new Date());
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 400);
      return c.json(result.value, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/me/decouverte/reinitialiser",
      tags: ["me"],
      summary: "Revoir la découverte guidée (R-1721) : les explications seront de nouveau proposées",
      middleware: [requireAuth] as const,
      responses: {
        200: { content: { "application/json": { schema: preferencesResponseSchema } }, description: "Découverte réinitialisée." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
      },
    }),
    async (c) => c.json(await preferencesService.resetDiscovery(getAuthedUserId(c), new Date()), 200),
  );
}
