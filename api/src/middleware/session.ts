import { getSignedCookie, setSignedCookie, deleteCookie } from "hono/cookie";
import type { Context, MiddlewareHandler } from "hono";
import { isLegacyCookieValue, isSessionToken, type SessionService } from "../domain/sessionService";
import { env } from "../env";
import type { DeletionGuard } from "../lib/deletionGuard";
import type { AppEnv } from "../types";

export const SESSION_COOKIE_NAME = "laccord_session";
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 jours (expiration glissante côté serveur)

/** Pose le cookie de session : `token` est le JETON de session (jamais un identifiant d'utilisateur). */
export async function setSessionCookie(c: Context, token: string): Promise<void> {
  (c as Context<AppEnv>).set("sessionCookieWritten", true);
  await setSignedCookie(c, SESSION_COOKIE_NAME, token, env.sessionSecret, {
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
    secure: env.nodeEnv === "production",
  });
}

export function clearSessionCookie(c: Context): void {
  (c as Context<AppEnv>).set("sessionCookieWritten", true);
  deleteCookie(c, SESSION_COOKIE_NAME, { path: "/" });
}

async function readCookieValue(c: Context): Promise<string | null> {
  const value = await getSignedCookie(c, env.sessionSecret, SESSION_COOKIE_NAME);
  return value || null;
}

/**
 * Attache `userId` / `sessionId` au contexte si une session valide est présente, sans jamais bloquer la requête.
 * Cookie = jeton de session (vérifié côté serveur, révocable) ; un ancien cookie (identifiant d'utilisateur signé) est converti en
 * session pendant la période de grâce. Un jeton tourné ou une conversion pose un NOUVEAU cookie sur la réponse.
 */
export function createAttachSession(sessions: SessionService, options: { deletionGuard?: DeletionGuard } = {}): MiddlewareHandler {
  return async (c, next) => {
    c.set("deletionPending", false);
    c.set("userId", null);
    c.set("sessionId", null);
    c.set("sessionProblem", null);
    c.set("sessionCookieWritten", false);
    let renewedToken: string | null = null;
    const value = await readCookieValue(c);
    if (value) {
      const now = new Date();
      const userAgent = c.req.header("user-agent") ?? null;
      const result = isSessionToken(value)
        ? await sessions.authenticate({ token: value, now })
        : isLegacyCookieValue(value)
          ? await sessions.authenticateLegacy({ userId: value, userAgent, now })
          : ({ ok: false, reason: "UNKNOWN" } as const);
      if (result.ok) {
        c.set("userId", result.value.userId);
        c.set("sessionId", result.value.sessionId);
        if (options.deletionGuard) c.set("deletionPending", await options.deletionGuard.isPending(result.value.userId));
        renewedToken = result.value.newToken;
      } else {
        c.set("sessionProblem", result.reason);
      }
    }
    await next();
    // Rotation / conversion : le cookie renouvelé est posé APRÈS le traitement, et seulement si la route n'a pas écrit elle-même un cookie de
    // session (connexion, déconnexion) : jamais deux Set-Cookie de session sur une même réponse.
    if (renewedToken && !c.get("sessionCookieWritten")) await setSessionCookie(c, renewedToken);
  };
}

/** Bloque la requête (401) si aucune session valide n'est présente. */
export const requireAuth: MiddlewareHandler = async (c, next) => {
  const userId = c.get("userId");
  if (!userId) {
    const problem = c.get("sessionProblem");
    const message =
      problem === "REVOKED"
        ? "Cette session a été fermée. Reconnectez-vous."
        : problem === "EXPIRED"
          ? "Votre session a expiré. Reconnectez-vous."
          : problem === "LEGACY_EXPIRED"
            ? "Votre connexion a été renouvelée par sécurité : reconnectez-vous une fois."
            : "Connexion requise.";
    return c.json({ error: "UNAUTHENTICATED", message }, 401);
  }
  // Suppression de compte demandée (R-1335) : la session ne sert qu'à consulter son état et à annuler.
  if (c.get("deletionPending") === true && !isAllowedWhileDeletionPending(c.req.method, c.req.path)) {
    return c.json({ error: "ACCOUNT_DELETION_PENDING", message: "La suppression de votre compte est en cours. Vous pouvez l'annuler à tout moment avant l'échéance." }, 403);
  }
  await next();
};

/** Routes encore permises quand la suppression du compte est demandée : lire son profil, voir l'état de la suppression, l'annuler. */
const ALLOWED_WHILE_DELETION_PENDING = new Set(["GET /me", "GET /auth/me", "GET /me/suppression", "POST /me/suppression/annuler"]);
export function isAllowedWhileDeletionPending(method: string, path: string): boolean {
  return ALLOWED_WHILE_DELETION_PENDING.has(`${method.toUpperCase()} ${path}`);
}

/**
 * Lit l'identifiant de l'utilisateur authentifié dans le contexte de la requête.
 *
 * À n'utiliser que dans un handler protégé par le middleware `requireAuth`
 * (qui garantit déjà que `userId` n'est pas `null`). Si cette garantie n'est
 * plus vraie — par exemple parce qu'une route a oublié `requireAuth` — cette
 * fonction lance une erreur explicite plutôt que de laisser un `userId`
 * `null` se propager silencieusement jusqu'à Prisma (où il provoquerait des
 * requêtes incohérentes ou des erreurs peu lisibles).
 */
export function getAuthedUserId(c: Context<AppEnv>): string {
  const userId = c.get("userId");
  if (!userId) {
    throw new Error(
      "getAuthedUserId() appelé sans session authentifiée : cette route doit être protégée par le middleware requireAuth.",
    );
  }
  return userId;
}
