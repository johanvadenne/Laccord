import type { RequestHandler } from "./$types";
import { apiFetch } from "$lib/server/apiClient";

/**
 * Proxy SSE (tranche 6, gan-harness/spec.md) : le navigateur ne parle
 * jamais directement à l'API (même principe que `apiFetch`/`apiClient.ts`
 * pour toutes les autres routes — le cookie de session est strictement
 * httpOnly sur le domaine web, jamais exposé à l'API en cross-origin).
 *
 * Ce relais se contente de transmettre le flux `text/event-stream` de l'API
 * tel quel, cookie de session inclus (voir `apiFetch`). `event.request.signal`
 * est propagé à la requête amont : quand le navigateur ferme la connexion
 * (fermeture d'onglet, rechargement, nouvel `EventSource`), ce signal
 * s'annule, ce qui referme la requête vers l'API — qui désenregistre alors
 * elle-même la connexion (voir api/src/routes/realtime.ts, `stream.onAbort`)
 * plutôt que de laisser une connexion LISTEN/SSE fuiter indéfiniment.
 */
export const GET: RequestHandler = async (event) => {
  const upstream = await apiFetch(event, "/evenements/flux", {
    headers: { Accept: "text/event-stream" },
    signal: event.request.signal,
  });

  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
};
