import type { PollDeliveryStage } from "./repositories";

/**
 * Port des tâches différées des sondages (tranche 11). L'implémentation pg-boss (lib/pollQueue.ts) planifie des tâches
 * `startAfter: at`. Une tâche peut s'exécuter plusieurs fois, trop tôt, ou sur un sondage clôturé : `deliver` est
 * idempotent (revendication atomique + notification dédupliquée), donc planifier « en trop » est sans danger.
 */
export interface PollSchedulerPort {
  scheduleDelivery(input: { pollId: string; stage: PollDeliveryStage; at: Date }): Promise<void>;
}
