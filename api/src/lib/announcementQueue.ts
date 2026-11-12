import PgBoss from "pg-boss";
import type { AnnouncementSchedulerPort } from "../domain/announcementSchedulerPort";
import type { AnnouncementService } from "../domain/announcementService";

/** File des publications différées d'annonces (tranche 9, R-1035). */
export const PUBLISH_ANNOUNCEMENT_QUEUE = "publish-announcement";
/** Filet de sécurité périodique : publie les annonces dues jamais notifiées (planification perdue, arrêt prolongé). */
export const SWEEP_ANNOUNCEMENTS_QUEUE = "sweep-announcements";

export interface PublishAnnouncementJobData {
  announcementId: string;
}

/**
 * `startAfter: at` : la tâche s'exécute à l'heure de publication. Pas de `singletonKey` : reprogrammer une annonce
 * crée une nouvelle tâche, et les anciennes (heure dépassée ou annonce retirée) sont des no-ops car
 * `publishDue` revendique l'annonce de façon atomique et idempotente.
 */
export function createPgBossAnnouncementScheduler(boss: PgBoss): AnnouncementSchedulerPort {
  return {
    async schedulePublication({ announcementId, at }) {
      await boss.send(PUBLISH_ANNOUNCEMENT_QUEUE, { announcementId } satisfies PublishAnnouncementJobData, {
        startAfter: at,
        retryLimit: 3,
        retryDelay: 30,
      });
    },
  };
}

export async function registerAnnouncementWorkers(
  boss: PgBoss,
  service: Pick<AnnouncementService, "publishDue" | "sweepDue">,
  options: { sweepCron?: string | null } = {},
): Promise<void> {
  await boss.work<PublishAnnouncementJobData>(PUBLISH_ANNOUNCEMENT_QUEUE, async (job) => {
    // L'horloge est lue ICI (bord du système), jamais dans le domaine.
    await service.publishDue({ announcementId: job.data.announcementId, now: new Date() });
  });

  const cron = options.sweepCron === undefined ? "*/5 * * * *" : options.sweepCron;
  if (cron) {
    await boss.work(SWEEP_ANNOUNCEMENTS_QUEUE, async () => {
      await service.sweepDue({ now: new Date() });
    });
    await boss.schedule(SWEEP_ANNOUNCEMENTS_QUEUE, cron);
  }
}
