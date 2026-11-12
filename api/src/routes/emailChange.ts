import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import {
  confirmEmailChangeBodySchema,
  confirmEmailChangeResponseSchema,
  errorResponseSchema,
  requestEmailChangeBodySchema,
  requestEmailChangeResponseSchema,
} from "../contract";
import type { EmailChangeService, RequestEmailChangeError } from "../domain/emailChangeService";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";

function requestStatus(error: RequestEmailChangeError): 400 | 404 | 429 {
  return error === "INVALID_EMAIL" ? 400 : error === "NOT_FOUND" ? 404 : 429;
}

export const EMAIL_CHANGE_NEUTRAL_MESSAGE = "Si cette adresse peut être utilisée, un code de confirmation vient d'y être envoyé. Il est valable 15 minutes.";

export function registerEmailChangeRoutes(app: OpenAPIHono<AppEnv>, deps: { emailChangeService: EmailChangeService }) {
  const { emailChangeService } = deps;

  app.openapi(
    createRoute({
      method: "post",
      path: "/me/email/demande",
      tags: ["me"],
      summary: "Demande de changement d'adresse e-mail : un code est envoyé à la NOUVELLE adresse (réponse neutre si elle est déjà utilisée)",
      middleware: [requireAuth] as const,
      request: { body: { content: { "application/json": { schema: requestEmailChangeBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: requestEmailChangeResponseSchema } }, description: "Toujours la même réponse." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Adresse mal formée." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
        404: { content: { "application/json": { schema: errorResponseSchema } }, description: "Compte introuvable." },
        429: { content: { "application/json": { schema: errorResponseSchema } }, description: "Trop de demandes." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { newEmail } = c.req.valid("json");
      const result = await emailChangeService.request({ userId, newEmail, now: new Date() });
      if (!result.ok) {
        if (result.error === "RATE_LIMITED") c.header("Retry-After", "60");
        return c.json({ error: result.error, message: result.message }, requestStatus(result.error));
      }
      return c.json({ message: EMAIL_CHANGE_NEUTRAL_MESSAGE, expiresAt: result.value.expiresAt.toISOString() }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/me/email/confirmation",
      tags: ["me"],
      summary: "Confirme le changement d'adresse avec le code reçu à la nouvelle adresse (les sessions sont conservées)",
      middleware: [requireAuth] as const,
      request: { body: { content: { "application/json": { schema: confirmEmailChangeBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: confirmEmailChangeResponseSchema } }, description: "Adresse changée ; l'ancienne adresse est prévenue." },
        400: { content: { "application/json": { schema: errorResponseSchema } }, description: "Code invalide, expiré ou épuisé (même réponse)." },
        401: { content: { "application/json": { schema: errorResponseSchema } }, description: "Session requise." },
      },
    }),
    async (c) => {
      const userId = getAuthedUserId(c);
      const { code } = c.req.valid("json");
      const result = await emailChangeService.confirm({ userId, sessionId: c.get("sessionId") ?? null, code, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, 400);
      return c.json({ email: result.value.email }, 200);
    },
  );
}
