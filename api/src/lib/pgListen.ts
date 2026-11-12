import { Client } from "pg";
import { z } from "zod";
import { REALTIME_CHANNEL } from "./pgRealtime";
import type { RealtimeEvent } from "../domain/realtimePort";
import { dispatchToUser } from "./sseHub";

/**
 * Connexion PostgreSQL **dédiée** et persistante, en `LISTEN` sur le canal
 * `laccord_events` (tranche 6, gan-harness/spec.md). Une seule connexion
 * pour tout le process API (pas une par client SSE) : chaque notification
 * reçue est redistribuée en mémoire vers les connexions SSE concernées via
 * `lib/sseHub.ts`, selon `targetUserIds` déjà calculé par l'émetteur
 * (notificationService/argumentService) — jamais de filtrage d'accès ici.
 *
 * Distincte de Prisma (qui n'expose pas LISTEN/NOTIFY nativement) et du pool
 * pg-boss (qui fait son propre polling) — voir lib/pgRealtime.ts pour le
 * mécanisme d'émission symétrique.
 */

/**
 * Validation explicite de la forme du payload après `JSON.parse` (revue #4,
 * itération 3) : avant cette correction, `JSON.parse(msg.payload) as
 * RealtimeEvent` était un cast non validé — une forme inattendue (ex.
 * `targetUserIds` manquant) levait une exception non interceptée dans le
 * handler `"notification"` du driver `pg`, pouvant déstabiliser tout le
 * canal pour le process. Un message dont la forme ne correspond pas à ce
 * schéma est désormais loggé puis ignoré, jamais propagé.
 */
const realtimeEventSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("notification"),
    targetUserIds: z.array(z.string()),
    payload: z.object({
      groupId: z.string(),
      sujetId: z.string().nullable(),
      unreadCount: z.number(),
    }),
  }),
  z.object({
    kind: z.literal("contribution"),
    targetUserIds: z.array(z.string()),
    payload: z.object({
      groupId: z.string(),
      sujetId: z.string(),
    }),
  }),
  z.object({
    kind: z.literal("home"),
    targetUserIds: z.array(z.string()),
    payload: z.object({ groupId: z.string() }),
  }),
]);

function parseRealtimeEvent(payload: string): RealtimeEvent | null {
  try {
    const parsed: unknown = JSON.parse(payload);
    const result = realtimeEventSchema.safeParse(parsed);
    if (!result.success) {
      // eslint-disable-next-line no-console
      console.error("[pg-listen] payload JSON valide mais de forme inattendue, ignoré", result.error.message);
      return null;
    }
    return result.data;
  } catch (err) {
    // Payload malformé (JSON invalide) : ignoré plutôt que de faire tomber le listener.
    // eslint-disable-next-line no-console
    console.error("[pg-listen] payload JSON invalide, ignoré", err);
    return null;
  }
}

/** Reconnexion avec retry exponentiel borné (revue #3, itération 3) : voir `startRealtimeListener`. */
const INITIAL_RECONNECT_DELAY_MS = 500;
const MAX_RECONNECT_DELAY_MS = 30_000;

export function startRealtimeListener(
  databaseUrl: string,
  options?: { initialReconnectDelayMs?: number; maxReconnectDelayMs?: number },
): { stop: () => Promise<void> } {
  const initialReconnectDelayMs = options?.initialReconnectDelayMs ?? INITIAL_RECONNECT_DELAY_MS;
  const maxReconnectDelayMs = options?.maxReconnectDelayMs ?? MAX_RECONNECT_DELAY_MS;

  let stopped = false;
  let client: Client | null = null;
  let reconnectDelayMs = initialReconnectDelayMs;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  // Évite de planifier deux reconnexions pour le même client (ex. "error" PUIS "end" sur la même coupure).
  let reconnectScheduledForCurrentClient = false;

  function handleNotification(msg: { channel: string; payload?: string }): void {
    if (msg.channel !== REALTIME_CHANNEL || !msg.payload) return;
    const event = parseRealtimeEvent(msg.payload);
    if (!event) return;
    for (const userId of event.targetUserIds) {
      dispatchToUser(userId, event.kind, event.payload);
    }
  }

  function scheduleReconnect(): void {
    if (stopped || reconnectScheduledForCurrentClient) return;
    reconnectScheduledForCurrentClient = true;
    // eslint-disable-next-line no-console
    console.error(`[pg-listen] connexion perdue, nouvelle tentative dans ${reconnectDelayMs}ms`);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      // Backoff exponentiel borné : chaque tentative successive patiente plus longtemps, jusqu'au plafond.
      reconnectDelayMs = Math.min(reconnectDelayMs * 2, maxReconnectDelayMs);
      connectAndListen();
    }, reconnectDelayMs);
  }

  function connectAndListen(): void {
    if (stopped) return;
    const nextClient = new Client({ connectionString: databaseUrl });
    client = nextClient;
    reconnectScheduledForCurrentClient = false;

    nextClient.on("notification", handleNotification);

    nextClient.on("error", (err) => {
      // eslint-disable-next-line no-console
      console.error("[pg-listen] erreur de connexion", err);
      scheduleReconnect();
    });

    // Déclenché sur coupure réseau, redémarrage Postgres, etc. — sans ce
    // gestionnaire, le process restait silencieusement sans LISTEN actif
    // jusqu'au prochain redémarrage manuel (revue #3).
    nextClient.on("end", () => {
      scheduleReconnect();
    });

    nextClient
      .connect()
      .then(() => nextClient.query(`LISTEN ${REALTIME_CHANNEL}`))
      .then(() => {
        // Connexion réussie : la prochaine coupure éventuelle repart d'un délai court.
        reconnectDelayMs = initialReconnectDelayMs;
      })
      .catch((err) => {
        // eslint-disable-next-line no-console
        console.error("[pg-listen] échec de connexion", err);
        scheduleReconnect();
      });
  }

  connectAndListen();

  return {
    async stop() {
      if (stopped) return;
      stopped = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (client) await client.end().catch(() => undefined);
    },
  };
}
