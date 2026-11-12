import PgBoss from "pg-boss";
import type { EventNotifier } from "../domain/eventNotifier";
import type { EventSchedulerPort } from "../domain/eventSchedulerPort";

/** Rappel de la veille d'un événement (tranche 10, R-1066) : tâche différée à l'heure du rappel. */
export const EVENT_REMINDER_QUEUE = "event-reminder";
/** Nouvelle tentative de diffusion d'un avis d'événement (publication, modification, annulation...). */
export const EVENT_NOTICE_QUEUE = "event-notice";
/** Filet périodique : avis, rappels et promotions jamais terminés (planification perdue, arrêt prolongé, crash). */
export const SWEEP_EVENTS_QUEUE = "sweep-events";

export interface EventJobData {
  eventId: string;
}

/** Exécution d'une requête SQL sur la base de pg-boss (schéma `pgboss`) : annulation des tâches devenues obsolètes. */
export type JobSql = (text: string, values: unknown[]) => Promise<void>;

/**
 * `startAfter: at` avec un `singletonKey` par événement ET par heure : replanifier à l'identique ne crée pas de seconde
 * tâche. Quand l'heure change (événement déplacé), les tâches en attente d'une AUTRE heure sont annulées (si `sql` est
 * fourni) au lieu de s'accumuler. Une ancienne tâche qui s'exécuterait quand même reste un no-op : `sendReminderDue` /
 * `deliverNotice` revendiquent atomiquement et vérifient l'état courant de l'événement.
 */
export function createPgBossEventScheduler(boss: PgBoss, options: { sql?: JobSql } = {}): EventSchedulerPort {
  async function replace(queue: string, eventId: string, key: string): Promise<void> {
    if (!options.sql) return;
    try {
      await options.sql(
        `UPDATE pgboss.job SET state = 'cancelled', completedon = now() WHERE name = $1 AND state IN ('created', 'retry') AND data->>'eventId' = $2 AND singletonkey IS DISTINCT FROM $3`,
        [queue, eventId, key],
      );
    } catch (err: unknown) {
      // Les anciennes tâches sont des no-ops : ne pas pouvoir les annuler n'empêche pas de planifier la nouvelle.
      // eslint-disable-next-line no-console
      console.error("[evenement] annulation des anciennes tâches impossible", err);
    }
  }
  return {
    async scheduleReminder({ eventId, at }) {
      const key = `reminder:${eventId}:${at.getTime()}`;
      await replace(EVENT_REMINDER_QUEUE, eventId, key);
      await boss.send(EVENT_REMINDER_QUEUE, { eventId } satisfies EventJobData, { startAfter: at, singletonKey: key, retryLimit: 3, retryDelay: 60 });
    },
    async scheduleNotice({ eventId, at }) {
      const key = `notice:${eventId}:${at.getTime()}`;
      await replace(EVENT_NOTICE_QUEUE, eventId, key);
      await boss.send(EVENT_NOTICE_QUEUE, { eventId } satisfies EventJobData, { startAfter: at, singletonKey: key, retryLimit: 3, retryDelay: 30 });
    },
  };
}

export async function registerEventWorkers(
  boss: PgBoss,
  notifier: Pick<EventNotifier, "sendReminderDue" | "deliverNotice" | "sweepDue">,
  options: { sweepCron?: string | null; inactiveSeats?: { sweepInactiveSeats(input: { now: Date }): Promise<number> } } = {},
): Promise<void> {
  // L'horloge est lue ICI (bord du système), jamais dans le domaine.
  await boss.work<EventJobData>(EVENT_REMINDER_QUEUE, async (job) => {
    await notifier.sendReminderDue({ eventId: job.data.eventId, now: new Date() });
  });
  await boss.work<EventJobData>(EVENT_NOTICE_QUEUE, async (job) => {
    await notifier.deliverNotice({ eventId: job.data.eventId, now: new Date() });
  });

  const cron = options.sweepCron === undefined ? "*/5 * * * *" : options.sweepCron;
  if (cron) {
    await boss.work(SWEEP_EVENTS_QUEUE, async () => {
      await notifier.sweepDue({ now: new Date() });
      await options.inactiveSeats?.sweepInactiveSeats({ now: new Date() });
    });
    await boss.schedule(SWEEP_EVENTS_QUEUE, cron);
  }
}
