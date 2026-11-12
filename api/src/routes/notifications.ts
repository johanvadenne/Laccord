import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  errorResponseSchema,
  markAllReadResponseSchema,
  notificationDtoSchema,
  notificationPreferencesResponseSchema,
  notificationsListResponseSchema,
  setGeneralPreferenceBodySchema,
  setGroupPreferenceBodySchema,
  unreadCountResponseSchema,
} from "../contract";
import { NOTIFICATIONS_OFFSET_MAX, NOTIFICATIONS_PAGE_MAX, type NotificationError, type NotificationService } from "../domain/notificationService";
import type { Notification } from "../domain/types";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";

const paramsWithNotificationId = z.object({ notificationId: z.string() });
const paramsWithGroupId = z.object({ groupId: z.string() });
const listQuery = z.object({ groupId: z.string().optional() });
/** Pagination bornée : `limit` (1 à 200, défaut 100) et `offset` ; le total figure dans l'en-tête `X-Total-Count`. */
const pagedListQuery = listQuery.extend({
  limit: z.coerce.number().int().min(1).max(NOTIFICATIONS_PAGE_MAX).optional(),
  offset: z.coerce.number().int().min(0).max(NOTIFICATIONS_OFFSET_MAX).optional(),
});

function toNotificationResponse(n: Notification) {
  return {
    id: n.id,
    groupId: n.groupId,
    sujetId: n.sujetId,
    type: n.type,
    titre: n.titre,
    lienUrl: n.lienUrl,
    important: n.important,
    groupedCount: n.groupedCount,
    createdAt: n.createdAt.toISOString(),
    luAt: n.luAt?.toISOString() ?? null,
  };
}

/** Même approche que les autres fichiers de routes : jamais de `as <code>` sur un statut HTTP. */
function statusForError(error: NotificationError): 403 | 404 {
  return error === "NOT_FOUND" ? 404 : 403;
}

/**
 * Restreint 403|404 à 403 seul : `markAllRead`/`setGroupPreference` ne
 * renvoient jamais `NOT_FOUND` en pratique (même convention de narrowing que
 * `to403or404` dans routes/arguments.ts) — jamais un `as 403` générique.
 */
function to403(status: 403 | 404): 403 {
  return status === 404 ? 403 : status;
}

export function registerNotificationRoutes(app: OpenAPIHono<AppEnv>, deps: { notificationService: NotificationService }) {
  const { notificationService } = deps;

  app.openapi(
    createRoute({
      method: "get",
      path: "/notifications",
      tags: ["notifications"],
      summary: "Centre de notifications (R-1600/1601), groupées par jour, filtrables par groupe (R-1605)",
      middleware: [requireAuth] as const,
      request: { query: pagedListQuery },
      responses: {
        200: {
          content: { "application/json": { schema: notificationsListResponseSchema } },
          description: "Une page de notifications groupées par jour (limit 1 à 200, défaut 100). En-tête X-Total-Count : nombre total de notifications correspondantes.",
          headers: z.object({ "X-Total-Count": z.string().openapi({ description: "Nombre total de notifications (toutes pages)." }) }),
        },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId, limit, offset } = c.req.valid("query");
      const { days, total } = await notificationService.listForUser({ userId, groupId: groupId ?? null, limit, offset });
      c.header("X-Total-Count", String(total));
      return c.json(
        days.map((d) => ({ day: d.day, notifications: d.notifications.map(toNotificationResponse) })),
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/notifications/unread-count",
      tags: ["notifications"],
      summary: "Compteur de non lues de la cloche (valeur initiale ; les mises à jour en direct passent par /evenements/flux)",
      middleware: [requireAuth] as const,
      responses: {
        200: { content: { "application/json": { schema: unreadCountResponseSchema } }, description: "Nombre de notifications non lues." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const unreadCount = await notificationService.getUnreadCount({ userId });
      return c.json({ unreadCount }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/notifications/{notificationId}/lue",
      tags: ["notifications"],
      summary: "Marque une notification comme lue (R-1602) ; réservé à son destinataire",
      middleware: [requireAuth] as const,
      request: { params: paramsWithNotificationId },
      responses: {
        200: { content: { "application/json": { schema: notificationDtoSchema } }, description: "Notification marquée lue." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé au destinataire, membre actif du groupe." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Notification introuvable." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { notificationId } = c.req.valid("param");
      const result = await notificationService.markRead({ notificationId, requestingUserId: userId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, statusForError(result.error));
      return c.json(toNotificationResponse(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/notifications/tout-lire",
      tags: ["notifications"],
      summary: "« Tout lire » (R-1603), globalement ou pour un seul groupe (query ?groupId=)",
      middleware: [requireAuth] as const,
      request: { query: listQuery },
      responses: {
        200: { content: { "application/json": { schema: markAllReadResponseSchema } }, description: "Nombre de notifications marquées lues." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un membre actif de ce groupe." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("query");
      const result = await notificationService.markAllRead({ requestingUserId: userId, groupId: groupId ?? null, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403(statusForError(result.error)));
      return c.json({ count: result.value.count }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/notifications/preferences",
      tags: ["notifications"],
      summary: "Préférences e-mail : générale + surcharges par groupe (R-1613)",
      middleware: [requireAuth] as const,
      responses: {
        200: { content: { "application/json": { schema: notificationPreferencesResponseSchema } }, description: "Préférences de l'utilisateur." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const [general, groups] = await Promise.all([
        notificationService.getGeneralPreference({ userId }),
        notificationService.listGroupPreferences({ userId }),
      ]);
      return c.json({ general, groups: groups.map((g) => ({ groupId: g.groupId, mode: g.mode })) }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/notifications/preferences",
      tags: ["notifications"],
      summary: "Modifie la préférence e-mail générale",
      middleware: [requireAuth] as const,
      request: { body: { content: { "application/json": { schema: setGeneralPreferenceBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: z.object({ canalEmail: setGeneralPreferenceBodySchema.shape.canalEmail }) } }, description: "Préférence enregistrée." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { canalEmail } = c.req.valid("json");
      const updated = await notificationService.setGeneralPreference({ userId, canalEmail, now: new Date() });
      return c.json({ canalEmail: updated }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/groups/{groupId}/notifications/preference",
      tags: ["notifications"],
      summary: "Modifie la préférence e-mail pour ce groupe précis (R-1613) ; réservé à un membre actif de ce groupe",
      middleware: [requireAuth] as const,
      request: {
        params: paramsWithGroupId,
        body: { content: { "application/json": { schema: setGroupPreferenceBodySchema } } },
      },
      responses: {
        200: { content: { "application/json": { schema: z.object({ groupId: z.string(), mode: setGroupPreferenceBodySchema.shape.mode }) } }, description: "Préférence enregistrée." },
        403: { content: { "application/json": { schema: errorResponseSchema } }, description: "Réservé à un membre actif de ce groupe." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { groupId } = c.req.valid("param");
      const { mode } = c.req.valid("json");
      const result = await notificationService.setGroupPreference({ userId, groupId, mode, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, to403(statusForError(result.error)));
      return c.json({ groupId: result.value.groupId, mode: result.value.mode }, 200);
    },
  );
}
