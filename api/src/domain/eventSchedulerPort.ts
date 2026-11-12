/**
 * Port des tâches différées des événements (tranche 10). L'implémentation pg-boss (lib/eventQueue.ts) planifie des
 * tâches `startAfter: at`. Une tâche peut s'exécuter plusieurs fois, trop tôt, ou sur un événement annulé/déplacé :
 * `sendReminderDue` et `deliverNotice` sont idempotents (revendication atomique + notification dédupliquée), donc
 * planifier « en trop » est sans danger.
 */
export interface EventSchedulerPort {
  /** Rappel de la veille : `at` = instant du rappel (suit la nouvelle date quand l'événement est déplacé). */
  scheduleReminder(input: { eventId: string; at: Date }): Promise<void>;
  /** Nouvelle tentative de diffusion d'un avis (publication, modification, annulation...). */
  scheduleNotice(input: { eventId: string; at: Date }): Promise<void>;
}
