import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context, MiddlewareHandler } from "hono";
import { SlidingWindows } from "../lib/slidingWindows";
import { limiterKey, type ClientIpResolver } from "./clientIp";

/**
 * Limites PAR ADRESSE IP des routes de connexion (tranche 14, force brute) : s'ajoutent aux limites par adresse e-mail du domaine
 * (5 essais par code, 5 e-mails par heure, budget d'échecs par adresse).
 *
 *  - `POST /auth/request-code` : 10 demandes par IP et par heure (un attaquant ne peut pas arroser d'adresses ni épuiser les
 *    envois) ;
 *  - `POST /auth/verify-code` et `POST /auth/consume-link` : 30 essais par IP et par 15 minutes (la durée de validité d'un code).
 *
 * Les passages refusés ne comptent pas. Compteurs en mémoire du processus, bornés ; l'adresse est celle du socket (voir
 * clientIp.ts : `X-Forwarded-For` n'est cru que d'un proxy de confiance). Sans adresse lisible, un seau commun « unknown » est
 * utilisé (plus strict, jamais plus permissif). 429 + `Retry-After` + `Cache-Control: no-store`, même message quelle que soit la route.
 */
export interface AuthRateLimitConfig {
  requestCode: { max: number; windowMs: number };
  verify: { max: number; windowMs: number };
  maxKeys?: number;
}

export const DEFAULT_AUTH_RATE_LIMITS: AuthRateLimitConfig = {
  requestCode: { max: 10, windowMs: 60 * 60_000 },
  verify: { max: 30, windowMs: 15 * 60_000 },
  maxKeys: 20_000,
};

export interface AuthRateLimiter extends MiddlewareHandler {
  size(): number;
}

export function createAuthRateLimiter(options: {
  resolveIp: ClientIpResolver;
  config?: AuthRateLimitConfig;
  now?: () => number;
  peer?: (c: Context) => string | undefined;
}): AuthRateLimiter {
  const config = options.config ?? DEFAULT_AUTH_RATE_LIMITS;
  const now = options.now ?? (() => Date.now());
  const maxKeys = config.maxKeys ?? 20_000;
  const requestWindows = new SlidingWindows(config.requestCode.windowMs, maxKeys);
  const verifyWindows = new SlidingWindows(config.verify.windowMs, maxKeys);
  let lastSweep = now();

  const peerOf =
    options.peer ??
    ((c: Context) => {
      try {
        return getConnInfo(c).remote.address;
      } catch {
        return undefined;
      }
    });

  const middleware: MiddlewareHandler = async (c, next) => {
    if (c.req.method !== "POST") return next();
    const path = new URL(c.req.url).pathname;
    const isRequest = path === "/auth/request-code";
    const isVerify = path === "/auth/verify-code" || path === "/auth/consume-link";
    if (!isRequest && !isVerify) return next();

    const at = now();
    if (at - lastSweep >= Math.min(config.requestCode.windowMs, config.verify.windowMs)) {
      lastSweep = at;
      requestWindows.sweep(at);
      verifyWindows.sweep(at);
    }
    const ip = limiterKey(options.resolveIp(peerOf(c), c.req.header("x-forwarded-for")));
    const wait = isRequest ? requestWindows.take(ip, config.requestCode.max, at) : verifyWindows.take(ip, config.verify.max, at);
    if (wait > 0) {
      c.header("Retry-After", String(wait));
      c.header("Cache-Control", "no-store");
      return c.json({ error: "RATE_LIMITED", message: "Trop de tentatives depuis cette connexion. Patientez avant de réessayer." }, 429);
    }
    return next();
  };
  return Object.assign(middleware, { size: () => requestWindows.size + verifyWindows.size });
}
