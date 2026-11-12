import { Pool } from "pg";
import type { RealtimeEvent, RealtimePort } from "../domain/realtimePort";

export const REALTIME_CHANNEL = "laccord_events";

/**
 * Émission des événements temps réel via PostgreSQL `pg_notify` (architecture
 * choisie dès `choix-techniques.md` v0.1). Utilise un `Pool` `pg` **dédié**,
 * distinct de Prisma ET de la connexion pg-boss (voir lib/mailQueue.ts) :
 * NOTIFY/LISTEN ne doit jamais partager une connexion avec le worker pg-boss
 * (qui fait son propre polling sur la même base), exactement comme déjà
 * prévu dans le choix d'architecture d'origine ("une connexion dédiée avec
 * le driver `pg`").
 *
 * `pg_notify(channel, payload)` (plutôt que `NOTIFY channel, 'payload'` en
 * SQL brut) pour éviter tout souci d'échappement du JSON dans la requête.
 */
export function createPgRealtimePort(databaseUrl: string): RealtimePort & { close(): Promise<void> } {
  const pool = new Pool({ connectionString: databaseUrl, max: 3 });
  pool.on("error", (err) => {
    // eslint-disable-next-line no-console
    console.error("[pg-realtime] erreur de connexion (publish)", err);
  });

  return {
    async publish(event: RealtimeEvent) {
      if (event.targetUserIds.length === 0) return;
      await pool.query("SELECT pg_notify($1, $2)", [REALTIME_CHANNEL, JSON.stringify(event)]);
    },
    async close() {
      await pool.end();
    },
  };
}
