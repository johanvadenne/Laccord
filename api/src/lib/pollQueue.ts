import PgBoss from "pg-boss";
import type { PollNotifier } from "../domain/pollNotifier";
import type { PollSchedulerPort } from "../domain/pollSchedulerPort";
import type { PollDeliveryStage } from "../domain/repositories";

/** Diffusions différées d'un sondage (tranche 11) : publication (relance), rappel 24 h avant, résultats à l'échéance. */
export const POLL_DELIVERY_QUEUE = "poll-delivery";
/** Filet périodique : étapes jamais terminées (planification perdue, arrêt prolongé, crash). */
export const SWEEP_POLLS_QUEUE = "sweep-polls";

export interface PollJobData {
  pollId: string;
  stage: PollDeliveryStage;
}

/**
 * `startAfter: at` avec un `singletonKey` par sondage, étape ET heure : replanifier à l'identique ne crée pas de seconde
 * tâche. Une tâche qui s'exécuterait trop tôt, deux fois ou sur un sondage clôturé reste un no-op : `deliver` revendique
 * atomiquement et vérifie l'état courant du sondage.
 */
export function createPgBossPollScheduler(boss: PgBoss): PollSchedulerPort {
  return {
    async scheduleDelivery({ pollId, stage, at }) {
      await boss.send(POLL_DELIVERY_QUEUE, { pollId, stage } satisfies PollJobData, {
        startAfter: at,
        singletonKey: `poll:${stage}:${pollId}:${at.getTime()}`,
        retryLimit: 3,
        retryDelay: 60,
      });
    },
  };
}

export async function registerPollWorkers(boss: PgBoss, notifier: Pick<PollNotifier, "deliver" | "sweepDue">, options: { sweepCron?: string | null } = {}): Promise<void> {
  // L'horloge est lue ICI (bord du système), jamais dans le domaine.
  await boss.work<PollJobData>(POLL_DELIVERY_QUEUE, async (job) => {
    await notifier.deliver({ pollId: job.data.pollId, stage: job.data.stage, now: new Date() });
  });
  const cron = options.sweepCron === undefined ? "*/5 * * * *" : options.sweepCron;
  if (cron) {
    await boss.work(SWEEP_POLLS_QUEUE, async () => {
      await notifier.sweepDue({ now: new Date() });
    });
    await boss.schedule(SWEEP_POLLS_QUEUE, cron);
  }
}
