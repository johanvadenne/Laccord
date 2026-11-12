import { createHash } from "node:crypto";
import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context, MiddlewareHandler } from "hono";
import { SlidingWindows } from "../lib/slidingWindows";
import { limiterKey, type ClientIpResolver } from "./clientIp";

/**
 * Limite de débit des routes PUBLIQUES (sans session), tranche 12 : par adresse IP (voir clientIp.ts : l'IP du socket, sauf
 * `X-Forwarded-For` venant d'un proxy de confiance) ET par jeton, plus un compteur d'ÉCHECS par IP (jetons inconnus : chaque
 * réponse neutre 404 compte) qui ralentit toute énumération. 429 + `Retry-After`, `Cache-Control: no-store`.
 *
 * Fenêtres glissantes tenues en mémoire du processus (un seul processus API) ; les compteurs sont bornés (au plus `maxKeys` clés
 * par table : au-delà, les plus anciennes sont oubliées) pour qu'un attaquant ne puisse pas épuiser la mémoire en variant les clés.
 * Les requêtes refusées ne comptent pas (elles ne prolongent pas le blocage). La clé « jeton » est une empreinte SHA-256 du jeton
 * reçu : le jeton lui-même n'est jamais conservé.
 *
 * Limite assumée : ce n'est pas une défense contre un déni de service distribué ; les compteurs sont perdus au redémarrage.
 */
export interface PublicRateLimitConfig {
  /** Lectures (GET/HEAD) puis écritures (POST/PUT/DELETE...), par IP et par jeton, par fenêtre. */
  read: { perIp: number; perToken: number };
  write: { perIp: number; perToken: number };
  windowMs: number;
  /** Réponses neutres (404) tolérées par IP avant blocage, sur `failureWindowMs`. */
  maxFailures: number;
  failureWindowMs: number;
  maxKeys?: number;
}

export const DEFAULT_PUBLIC_RATE_LIMITS: PublicRateLimitConfig = {
  read: { perIp: 120, perToken: 60 },
  write: { perIp: 30, perToken: 20 },
  windowMs: 60_000,
  // Échecs (jetons inconnus) tolérés par IP : large, car une mairie ou une école derrière une même adresse ne doit pas être bloquée
  // par quelques liens périmés (un jeton de 256 bits ne s'énumère de toute façon pas).
  maxFailures: 120,
  failureWindowMs: 30 * 60_000,
  maxKeys: 20_000,
};

/** En-tête qui porte le jeton sur les routes publiques de l'API (jamais dans l'URL : les journaux d'accès ne le voient pas). */
export const ACCESS_TOKEN_HEADER = "x-access-token";

export interface PublicRateLimiter extends MiddlewareHandler {
  /** Clés suivies (0 au repos). */
  size(): number;
}

async function isNeutralBody(res: Response): Promise<boolean> {
  try {
    const body = (await res.clone().json()) as { error?: unknown };
    return body.error === "LINK_UNAVAILABLE";
  } catch {
    return false;
  }
}

export function createPublicRateLimiter(options: {
  resolveIp: ClientIpResolver;
  config?: PublicRateLimitConfig;
  now?: () => number;
  /** Adresse du pair de la connexion (le socket) ; défaut : celle de Node. */
  peer?: (c: Context) => string | undefined;
}): PublicRateLimiter {
  const config = options.config ?? DEFAULT_PUBLIC_RATE_LIMITS;
  const now = options.now ?? (() => Date.now());
  const maxKeys = config.maxKeys ?? 20_000;
  const ipWindows = new SlidingWindows(config.windowMs, maxKeys);
  const tokenWindows = new SlidingWindows(config.windowMs, maxKeys);
  const failures = new SlidingWindows(config.failureWindowMs, maxKeys);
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

  const refuse = (c: Context, retryAfter: number) => {
    c.header("Retry-After", String(retryAfter));
    c.header("Cache-Control", "no-store");
    return c.json({ error: "RATE_LIMITED", message: "Trop de requêtes en peu de temps. Patientez un instant avant de réessayer." }, 429);
  };

  const middleware: MiddlewareHandler = async (c, next) => {
    const at = now();
    if (at - lastSweep >= config.windowMs) {
      lastSweep = at;
      ipWindows.sweep(at);
      tokenWindows.sweep(at);
      failures.sweep(at);
    }
    const resolved = options.resolveIp(peerOf(c), c.req.header("x-forwarded-for"));
    // Adresse introuvable : on refuse plutôt que de faire partager un seul seau à tous les inconnus.
    if (resolved === "unknown") return c.json({ error: "UNKNOWN_CLIENT", message: "Adresse du visiteur introuvable." }, 400);
    const ip = limiterKey(resolved);
    const isRead = c.req.method === "GET" || c.req.method === "HEAD";
    const limits = isRead ? config.read : config.write;
    const cls = isRead ? "r" : "w";

    const blocked = failures.blocked(ip, config.maxFailures, at);
    if (blocked > 0) return refuse(c, blocked);
    // On VÉRIFIE les deux quotas avant d'en consommer un : un refus par le quota du jeton ne dépense pas celui de l'IP (et inversement).
    const ipKey = `${cls}:${ip}`;
    const ipWait = ipWindows.blocked(ipKey, limits.perIp, at);
    if (ipWait > 0) return refuse(c, ipWait);
    const token = c.req.header(ACCESS_TOKEN_HEADER);
    // Empreinte du jeton REÇU (valide ou non) : le jeton n'est pas conservé, et un jeton deviné/rejoué est limité en soi.
    const tokenKey = token ? `${cls}:${createHash("sha256").update(token.slice(0, 512)).digest("hex")}` : null;
    if (tokenKey) {
      const tokenWait = tokenWindows.blocked(tokenKey, limits.perToken, at);
      if (tokenWait > 0) return refuse(c, tokenWait);
    }
    ipWindows.add(ipKey, at);
    if (tokenKey) tokenWindows.add(tokenKey, at);
    await next();
    // Réponse neutre « lien indisponible » : compte comme un échec de l'IP (anti-énumération). Un autre 404 (route absente) ne compte pas.
    if (c.res.status === 404 && (await isNeutralBody(c.res))) failures.add(ip, now());
  };
  return Object.assign(middleware, { size: () => ipWindows.size + tokenWindows.size + failures.size });
}
