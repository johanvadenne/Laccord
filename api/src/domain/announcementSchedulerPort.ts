/**
 * Port de publication différée (tranche 9, R-1035). L'implémentation pg-boss
 * (lib/announcementQueue.ts) planifie une tâche `startAfter: at` qui appelle
 * `announcementService.publishDue`. La tâche peut s'exécuter plusieurs fois, trop tôt ou
 * sur une annonce retirée : `publishDue` est idempotent (revendication atomique), donc
 * planifier "en trop" est toujours sans danger.
 */
export interface AnnouncementSchedulerPort {
  schedulePublication(input: { announcementId: string; at: Date }): Promise<void>;
}
