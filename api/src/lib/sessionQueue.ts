import PgBoss from "pg-boss";
import type { SessionService } from "../domain/sessionService";

/** Purge quotidienne des sessions expirées ou révoquées depuis plus de 30 jours (tranche 14). */
export const PURGE_SESSIONS_QUEUE = "purge-sessions";

/**
 * Tous les jours à 03h17 (heure du serveur) : suppression PAR LOTS (index sur `expiresAt` et `revokedAt`), idempotente. Sans cette tâche,
 * la table ne serait purgée qu'au redémarrage de l'API. L'horloge est lue ICI (bord du système).
 */
export async function registerSessionWorkers(boss: PgBoss, sessionService: Pick<SessionService, "purgeStale">, options: { cron?: string | null } = {}): Promise<void> {
  const cron = options.cron === undefined ? "17 3 * * *" : options.cron;
  if (!cron) return;
  await boss.work(PURGE_SESSIONS_QUEUE, async () => {
    await sessionService.purgeStale(new Date());
  });
  await boss.schedule(PURGE_SESSIONS_QUEUE, cron);
}
