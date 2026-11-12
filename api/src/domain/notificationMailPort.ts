/**
 * Port d'envoi d'e-mail de notification (tranche 6). Réutilise exactement le
 * même principe que `mailPort.ts` (tranche 1) : `enqueue` empile une tâche,
 * jamais un envoi synchrone pendant la requête — un nouveau type de job
 * pg-boss (voir lib/mailQueue.ts), pas un nouveau mécanisme d'envoi.
 */
export interface NotificationMailPort {
  enqueue(message: { to: string; subject: string; text: string; html: string }): Promise<void>;
}
