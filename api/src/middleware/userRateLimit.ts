import type { MiddlewareHandler } from "hono";
import { SlidingWindows } from "../lib/slidingWindows";
import type { AppEnv } from "../types";

/**
 * Limite de débit PAR UTILISATEUR authentifié (SEC-m3), fenêtre glissante tenue en mémoire du processus : au plus `max`
 * requêtes acceptées dans les `windowMs` dernières millisecondes, puis 429 avec `Retry-After` (secondes, arrondi au
 * supérieur) jusqu'à ce que la plus ancienne sorte de la fenêtre. Les requêtes refusées ne comptent pas (elles ne
 * prolongent pas le blocage). Sans session, ne fait rien : `requireAuth` répond 401.
 *
 * Volontairement léger : un compteur par processus suffit contre un utilisateur qui martèle une route d'écriture ; ce n'est
 * pas une défense contre un déni de service distribué. À placer APRÈS `requireAuth`.
 */
export interface UserRateLimiter extends MiddlewareHandler<AppEnv> {
  /** Utilisateurs suivis (0 au repos : les fenêtres expirées sont oubliées). */
  size(): number;
}

export function createUserRateLimiter(options: { max: number; windowMs: number; maxKeys?: number; now?: () => number }): UserRateLimiter {
  const { max, windowMs } = options;
  const now = options.now ?? (() => Date.now());
  // Clés bornées (défaut 50 000 utilisateurs suivis) : voir lib/slidingWindows.ts.
  const windows = new SlidingWindows(windowMs, options.maxKeys ?? 50_000);
  let lastSweep = now();

  const middleware: MiddlewareHandler<AppEnv> = async (c, next) => {
    const userId = c.get("userId");
    if (!userId) return next();
    const at = now();
    if (at - lastSweep >= windowMs) {
      lastSweep = at;
      windows.sweep(at);
    }
    const wait = windows.take(userId, max, at);
    if (wait > 0) {
      c.header("Retry-After", String(wait));
      return c.json({ error: "RATE_LIMITED", message: "Trop de requêtes en peu de temps. Patientez un instant avant de réessayer." }, 429);
    }
    return next();
  };
  return Object.assign(middleware, { size: () => windows.size });
}
