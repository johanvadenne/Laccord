import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  errorResponseSchema,
  homeResponseSchema,
  pinMoveResponseSchema,
  pinResponseSchema,
  todoResponseSchema,
} from "../contract";
import type { HomeService } from "../domain/homeService";
import type { PinService } from "../domain/pinService";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";

const paramsWithGroupId = z.object({ groupId: z.string() });

const forbidden = { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé aux membres actifs du groupe." };
const unauthenticated = { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." };

export function registerHomeRoutes(app: OpenAPIHono<AppEnv>, deps: { homeService: HomeService; pinService: PinService }) {
  const { homeService, pinService } = deps;

  app.openapi(
    createRoute({
      method: "get",
      path: "/accueil",
      tags: ["accueil"],
      summary:
        "Écran d'accueil : groupes de l'utilisateur triés (épinglés, actions attendues, activité), indicateurs d'actions et de nouveautés — une seule lecture agrégée, jamais le groupe ou le compteur d'un autre utilisateur",
      middleware: [requireAuth] as const,
      responses: {
        200: { content: { "application/json": { schema: homeResponseSchema } }, description: "Groupes de l'accueil." },
        401: unauthenticated,
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const now = new Date();
      const items = await homeService.getHome({ userId, now });
      return c.json(
        {
          groupes: items.map((item) => ({
            groupId: item.groupId,
            name: item.name,
            type: item.type,
            role: item.role,
            status: item.status,
            epingle: item.epingle,
            positionEpingle: item.positionEpingle,
            nouveautes: item.nouveautes,
            actionsAttendues: item.actionsAttendues,
            indicateur: item.indicateur,
            ligneInfo: {
              type: item.ligneInfo.type,
              texte: item.ligneInfo.texte,
              echeance: item.ligneInfo.echeance?.toISOString() ?? null,
            },
            derniereActiviteAt: item.derniereActiviteAt?.toISOString() ?? null,
          })),
          generatedAt: now.toISOString(),
        },
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/accueil/a-faire",
      tags: ["accueil"],
      summary:
        "Liste « À faire maintenant » : toutes les actions attendues de l'utilisateur, tous groupes actifs confondus, du plus urgent au moins urgent. Lecture seule ; `total` égale la somme des `actionsAttendues` de GET /accueil",
      middleware: [requireAuth] as const,
      responses: {
        200: { content: { "application/json": { schema: todoResponseSchema } }, description: "Actions attendues et groupes ayant des nouveautés." },
        401: unauthenticated,
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const now = new Date();
      const todo = await homeService.getTodo({ userId, now });
      return c.json(
        {
          actions: todo.actions.map((a) => ({ ...a, echeance: a.echeance?.toISOString() ?? null })),
          total: todo.total,
          nouveautes: todo.nouveautes,
          generatedAt: now.toISOString(),
        },
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/groups/{groupId}/epingle",
      tags: ["accueil"],
      summary: "Épingle le groupe en haut de la liste de l'utilisateur (R-220, idempotent)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId },
      responses: {
        200: { content: { "application/json": { schema: pinResponseSchema } }, description: "Groupe épinglé." },
        401: unauthenticated,
        403: forbidden,
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const result = await pinService.pinGroup({ groupId, userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 403);
      return c.json({ groupId, epingle: true }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/groups/{groupId}/desepingle",
      tags: ["accueil"],
      summary: "Désépingle le groupe (idempotent)",
      middleware: [requireAuth] as const,
      request: { params: paramsWithGroupId },
      responses: {
        200: { content: { "application/json": { schema: pinResponseSchema } }, description: "Groupe désépinglé." },
        401: unauthenticated,
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      await pinService.unpinGroup({ groupId, userId, now: new Date() });
      return c.json({ groupId, epingle: false }, 200);
    },
  );

  for (const [path, direction, summary] of [
    ["/groups/{groupId}/epingle/monter", "UP", "Monte un groupe épinglé d'un cran (R-225, alternative accessible au glisser-déposer)"],
    ["/groups/{groupId}/epingle/descendre", "DOWN", "Descend un groupe épinglé d'un cran (R-225)"],
  ] as const) {
    app.openapi(
      createRoute({
        method: "post",
        path,
        tags: ["accueil"],
        summary,
        middleware: [requireAuth] as const,
        request: { params: paramsWithGroupId },
        responses: {
          200: {
            content: { "application/json": { schema: pinMoveResponseSchema } },
            description: "Position mise à jour (`moved: false` si le groupe est déjà à la borne).",
          },
          401: unauthenticated,
          409: { content: { "application/json": { schema: errorResponseSchema } }, description: "Le groupe n'est pas épinglé." },
        },
      }),
      async (c) => {
        const userId = getAuthedUserId(c);
        const { groupId } = c.req.valid("param");
        const result = await pinService.moveGroup({ groupId, userId, direction, now: new Date() });
        if (!result.ok) return c.json({ error: result.error, message: result.message }, 409); // NOT_PINNED
        return c.json({ groupId, moved: result.value.moved }, 200);
      },
    );
  }
}
