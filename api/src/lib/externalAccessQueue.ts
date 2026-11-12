import PgBoss from "pg-boss";
import type { ExternalAccessService } from "../domain/externalAccessService";
import type { ExternalAccessSchedulerPort } from "../domain/externalMail";

/**
 * Tâches différées de l'accès des personnes extérieures (tranche 12). Les tâches ne portent QUE l'identifiant de l'invitation :
 * ni adresse, ni jeton dans pg-boss. Elles sont idempotentes (revendication atomique de l'envoi, effacement conditionnel relu sur
 * l'élément) : une tâche rejouée, trop tôt ou après un crash est un no-op ; le balayage périodique reprend ce qui a été manqué.
 */
export const EXTERNAL_MAIL_QUEUE = "external-invitation-mail";
export const EXTERNAL_ERASE_QUEUE = "external-invitation-erase";
export const SWEEP_EXTERNAL_QUEUE = "sweep-external-access";

export interface ExternalJobData {
  invitationId: string;
}

export function createPgBossExternalAccessScheduler(boss: PgBoss): ExternalAccessSchedulerPort {
  return {
    async enqueueMail(invitationId) {
      await boss.send(EXTERNAL_MAIL_QUEUE, { invitationId } satisfies ExternalJobData, {
        singletonKey: `ext-mail:${invitationId}`,
        retryLimit: 5,
        retryDelay: 120,
        retryBackoff: true,
      });
    },
    async scheduleErase(invitationId, at) {
      await boss.send(EXTERNAL_ERASE_QUEUE, { invitationId } satisfies ExternalJobData, {
        startAfter: at,
        singletonKey: `ext-erase:${invitationId}:${at.getTime()}`,
        retryLimit: 3,
        retryDelay: 300,
      });
    },
  };
}

export async function registerExternalAccessWorkers(
  boss: PgBoss,
  service: Pick<ExternalAccessService, "deliverInvitationMail" | "eraseIfDue" | "sweep">,
  options: { sweepCron?: string | null } = {},
): Promise<void> {
  // L'horloge est lue ICI (bord du système), jamais dans le domaine.
  await boss.work<ExternalJobData>(EXTERNAL_MAIL_QUEUE, async (job) => {
    await service.deliverInvitationMail({ invitationId: job.data.invitationId, now: new Date() });
  });
  await boss.work<ExternalJobData>(EXTERNAL_ERASE_QUEUE, async (job) => {
    await service.eraseIfDue({ invitationId: job.data.invitationId, now: new Date() });
  });
  const cron = options.sweepCron === undefined ? "*/10 * * * *" : options.sweepCron;
  if (cron) {
    await boss.work(SWEEP_EXTERNAL_QUEUE, async () => {
      await service.sweep({ now: new Date() });
    });
    await boss.schedule(SWEEP_EXTERNAL_QUEUE, cron);
  }
}
