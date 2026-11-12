import type { Context } from "hono";
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  authMeResponseSchema,
  authSessionsResponseSchema,
  completeProfileBodySchema,
  consumeLinkBodySchema,
  errorResponseSchema,
  requestCodeBodySchema,
  requestCodeResponseSchema,
  sessionResponseSchema,
  verifyCodeBodySchema,
  verifyLinkInfoResponseSchema,
  verifyLinkQuerySchema,
} from "../contract";
import type { AuthService } from "../domain/authService";
import type { AuthRepository } from "../domain/repositories";
import { closeSessionStreams, closeUserStreams } from "../lib/sseHub";
import type { DeviceAlertService } from "../domain/deviceAlertService";
import type { SessionService } from "../domain/sessionService";
import { clearSessionCookie, getAuthedUserId, requireAuth, setSessionCookie } from "../middleware/session";
import type { AppEnv } from "../types";

const GENERIC_SENT_MESSAGE =
  "Si cette adresse est valide, un e-mail contenant un code et un lien de connexion vient d'être envoyé.";

export function registerAuthRoutes(app: OpenAPIHono<AppEnv>, deps: { authService: AuthService; sessionService: SessionService; authRepo: AuthRepository; deviceAlertService?: DeviceAlertService }) {
  const { authService, sessionService, authRepo, deviceAlertService } = deps;

  /** Ouvre une session serveur et pose le cookie (jeton) : une nouvelle connexion ne réutilise jamais un jeton existant. */
  async function openSession(c: Context<AppEnv>, userId: string): Promise<void> {
    const userAgent = c.req.header("user-agent") ?? null;
    const now = new Date();
    const { token } = await sessionService.create({ userId, userAgent, now });
    await setSessionCookie(c, token);
    // R-1325 : alerte d'appareil inconnu (jamais à la première connexion d'un compte) ; une panne n'empêche jamais la connexion.
    await deviceAlertService?.onLogin({ userId, userAgent, now });
  }

  app.openapi(
    createRoute({
      method: "post",
      path: "/auth/request-code",
      tags: ["auth"],
      summary: "Demande un code à 6 chiffres et un lien de connexion par e-mail",
      request: {
        body: { content: { "application/json": { schema: requestCodeBodySchema } } },
      },
      responses: {
        200: {
          content: { "application/json": { schema: requestCodeResponseSchema } },
          description: "Toujours le même message, que le compte existe ou non (R-110).",
        },
        429: {
          content: { "application/json": { schema: errorResponseSchema } },
          description: "Limite de renvoi (60s) ou de volume (5/heure) atteinte.",
        },
      },
    }),
    async (c) => {
      const body = c.req.valid("json");
      const result = await authService.requestCode({
        email: body.email,
        invitationToken: body.invitationToken ?? null,
      });
      if (!result.ok) {
        return c.json({ error: result.error, message: result.message }, 429);
      }
      return c.json({ message: GENERIC_SENT_MESSAGE }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/auth/verify-code",
      tags: ["auth"],
      summary: "Vérifie le code à 6 chiffres et ouvre une session",
      request: {
        body: { content: { "application/json": { schema: verifyCodeBodySchema } } },
      },
      responses: {
        200: {
          content: { "application/json": { schema: sessionResponseSchema } },
          description: "Session ouverte.",
        },
        400: {
          content: { "application/json": { schema: errorResponseSchema } },
          description: "Code incorrect, expiré, déjà utilisé ou trop de tentatives.",
        },
      },
    }),
    async (c) => {
      const body = c.req.valid("json");
      const result = await authService.verifyCode({ email: body.email, code: body.code });
      if (!result.ok) {
        return c.json({ error: result.error, message: result.message }, 400);
      }
      await openSession(c, result.value.userId);
      return c.json(
        { isNewUser: result.value.isNewUser, invitationToken: result.value.invitationToken },
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/auth/verify-link",
      tags: ["auth"],
      summary:
        "Consulte la validité d'un lien de connexion SANS le consommer (R-114, anti-prévisite automatique)",
      request: { query: verifyLinkQuerySchema },
      responses: {
        200: {
          content: { "application/json": { schema: verifyLinkInfoResponseSchema } },
          description: "Le lien est valide ; une action explicite est encore nécessaire pour se connecter.",
        },
        400: {
          content: { "application/json": { schema: errorResponseSchema } },
          description: "Lien invalide, expiré ou déjà utilisé.",
        },
      },
    }),
    async (c) => {
      const { token } = c.req.valid("query");
      const result = await authService.verifyLinkInfo({ token });
      if (!result.ok) {
        return c.json({ error: result.error, message: result.message }, 400);
      }
      return c.json({ valid: true as const, email: result.value.email }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/auth/consume-link",
      tags: ["auth"],
      summary: "Consomme le lien suite à une action explicite de l'utilisateur et ouvre une session",
      request: {
        body: { content: { "application/json": { schema: consumeLinkBodySchema } } },
      },
      responses: {
        200: {
          content: { "application/json": { schema: sessionResponseSchema } },
          description: "Session ouverte.",
        },
        400: {
          content: { "application/json": { schema: errorResponseSchema } },
          description: "Lien invalide, expiré ou déjà utilisé.",
        },
      },
    }),
    async (c) => {
      const body = c.req.valid("json");
      const result = await authService.consumeLink({ token: body.token });
      if (!result.ok) {
        return c.json({ error: result.error, message: result.message }, 400);
      }
      await openSession(c, result.value.userId);
      return c.json(
        { isNewUser: result.value.isNewUser, invitationToken: result.value.invitationToken },
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/auth/complete-profile",
      tags: ["auth"],
      summary: "Enregistre le nom affiché (obligatoire à la première connexion, R-120)",
      middleware: [requireAuth] as const,
      request: {
        body: { content: { "application/json": { schema: completeProfileBodySchema } } },
      },
      responses: {
        200: {
          content: { "application/json": { schema: z.object({ name: z.string() }) } },
          description: "Nom enregistré.",
        },
        400: {
          content: { "application/json": { schema: errorResponseSchema } },
          description: "Nom manquant ou invalide.",
        },
        401: {
          content: { "application/json": { schema: errorResponseSchema } },
          description: "Session requise.",
        },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const body = c.req.valid("json");
      const result = await authService.completeProfile({ userId, name: body.name });
      if (!result.ok) {
        return c.json({ error: result.error, message: result.message }, 400);
      }
      return c.json({ name: result.value.name }, 200);
    },
  );

  app.post("/auth/logout", async (c) => {
    // Révoque RÉELLEMENT la session courante : le cookie, même volé, est refusé dès la requête suivante.
    const userId = c.get("userId");
    const sessionId = c.get("sessionId");
    if (userId && sessionId) {
      await sessionService.revoke({ sessionId, userId, now: new Date() });
      closeSessionStreams(sessionId);
    }
    clearSessionCookie(c);
    return c.json({ message: "Déconnecté." }, 200);
  });

  app.post("/auth/logout-all", async (c) => {
    const userId = c.get("userId");
    if (userId) {
      await sessionService.revokeAll({ userId, now: new Date() });
      closeUserStreams(userId);
    }
    clearSessionCookie(c);
    return c.json({ message: "Déconnecté de tous les appareils." }, 200);
  });

  app.openapi(
    createRoute({
      method: "get",
      path: "/auth/me",
      tags: ["auth"],
      summary: "Utilisateur de la session courante et informations de cette session (jamais le jeton)",
      middleware: [requireAuth] as const,
      responses: {
        200: { content: { "application/json": { schema: authMeResponseSchema } }, description: "Session valide." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session absente, fermée ou expirée." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const sessionId = c.get("sessionId") ?? "";
      const user = await authRepo.findUserById(userId);
      const current = (await sessionService.list({ userId, currentSessionId: sessionId, now: new Date() })).find((s) => s.current);
      if (!user || !current) return c.json({ error: "UNAUTHENTICATED", message: "Connexion requise." }, 401);
      return c.json(
        {
          id: user.id,
          email: user.email,
          name: user.name,
          session: { id: current.id, device: current.device, createdAt: current.createdAt.toISOString(), lastSeenAt: current.lastSeenAt.toISOString(), expiresAt: current.expiresAt.toISOString() },
        },
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/auth/sessions",
      tags: ["auth"],
      summary: "Mes appareils connectés (sessions actives de la personne)",
      middleware: [requireAuth] as const,
      responses: {
        200: { content: { "application/json": { schema: authSessionsResponseSchema } }, description: "Sessions actives, la plus récente d'abord." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const rows = await sessionService.list({ userId, currentSessionId: c.get("sessionId") ?? null, now: new Date() });
      return c.json(
        { sessions: rows.map((s) => ({ id: s.id, device: s.device, createdAt: s.createdAt.toISOString(), lastSeenAt: s.lastSeenAt.toISOString(), expiresAt: s.expiresAt.toISOString(), current: s.current })) },
        200,
      );
    },
  );

  app.openapi(
    createRoute({
      method: "delete",
      path: "/auth/sessions/{sessionId}",
      tags: ["auth"],
      summary: "Déconnecte un appareil (révoque la session) ; seulement les siennes",
      middleware: [requireAuth] as const,
      request: { params: z.object({ sessionId: z.string() }) },
      responses: {
        200: { content: { "application/json": { schema: z.object({ revoked: z.literal(true), current: z.boolean() }) } }, description: "Session révoquée." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session introuvable (ou d'une autre personne)." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { sessionId } = c.req.valid("param");
      const revoked = await sessionService.revoke({ sessionId, userId, now: new Date() });
      if (!revoked) return c.json({ error: "NOT_FOUND", message: "Appareil introuvable." }, 404);
      closeSessionStreams(sessionId);
      const current = sessionId === c.get("sessionId");
      if (current) clearSessionCookie(c);
      return c.json({ revoked: true as const, current }, 200);
    },
  );
}
