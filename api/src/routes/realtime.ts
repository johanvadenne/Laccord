import { streamSSE } from "hono/streaming";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { SessionService } from "../domain/sessionService";
import { addSseConnection, registerStreamCloser } from "../lib/sseHub";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import type { AppEnv } from "../types";

export const HEARTBEAT_MS = 25_000;

/**
 * Flux SSE unique par utilisateur (tranche 6, gan-harness/spec.md : "un
 * canal par utilisateur... porte à la fois les mises à jour de compteur de
 * notifications et les événements de contribution des sujets qu'il consulte
 * activement"). Volontairement une route Hono brute (pas `createRoute` /
 * OpenAPI) : une réponse `text/event-stream` à flux continu ne correspond à
 * aucun schéma de réponse JSON documentable.
 *
 * Sécurité : `requireAuth` vérifie la session avant tout enregistrement de
 * connexion (pas de abonnement anonyme) ; `userId` sert de seule clé de
 * routage côté `sseHub` — aucun autre utilisateur ni aucun autre groupe ne
 * peut jamais recevoir ce qui est publié pour cet utilisateur (voir
 * domain/realtimePort.ts).
 *
 * Fuite de connexion : `stream.onAbort` (déclenché par Hono quand le client
 * ferme la connexion, ex. fermeture d'onglet ou rechargement) désenregistre
 * systématiquement cette connexion de `sseHub` ; la boucle de heartbeat
 * vérifie aussi `stream.aborted`/`stream.closed` à chaque itération pour ne
 * jamais continuer à écrire sur une connexion fermée.
 */
export function registerRealtimeRoutes(app: OpenAPIHono<AppEnv>, deps: { sessionService: SessionService; heartbeatMs?: number }) {
  const heartbeatMs = deps.heartbeatMs ?? HEARTBEAT_MS;
  app.get("/evenements/flux", requireAuth, (c) => {
    const userId = getAuthedUserId(c);
    const sessionId = c.get("sessionId") ?? "";

    return streamSSE(c, async (stream) => {
      const unregister = addSseConnection(userId, (eventName, data) => {
        void stream.writeSSE({ event: eventName, data: JSON.stringify(data) }).catch(() => undefined);
      });

      let stopped = false;
      const stop = () => {
        stopped = true;
        void stream.close().catch(() => undefined);
      };
      // Déconnexion, « déconnecter partout », révocation d'un appareil : le flux de la session se ferme tout de suite.
      const unregisterCloser = registerStreamCloser(userId, sessionId, stop);
      stream.onAbort(() => {
        stopped = true;
        unregisterCloser();
        unregister();
      });

      try {
        await stream.writeSSE({ event: "ready", data: "{}" });
        while (!stopped && !stream.closed && !stream.aborted) {
          await stream.sleep(heartbeatMs);
          if (stopped || stream.closed || stream.aborted) break;
          // La session est REVÉRIFIÉE à chaque battement (révocation par un autre processus, expiration) : plus de flux fantôme.
          if (!(await deps.sessionService.isActive({ sessionId, userId, now: new Date() }))) {
            stop();
            break;
          }
          await stream.writeSSE({ event: "ping", data: "{}" });
        }
      } finally {
        unregisterCloser();
        unregister();
      }
    });
  });
}
