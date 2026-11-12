/**
 * Tranche 10 (DB-M1) : un membre qui quitte le groupe, en est exclu ou est suspendu ne garde pas ses places aux
 * événements à venir. Le service concerné appelle ce port APRÈS l'opération ; une panne du port est journalisée et ne
 * fait jamais échouer l'opération (le filet périodique `sweepInactiveSeats` reprend).
 */
export interface MemberInactivityPort {
  onMemberInactive(input: { groupId: string; userId: string; now: Date }): Promise<void>;
}

/** Appel protégé : une panne est journalisée, jamais propagée. */
export async function notifyMemberInactive(port: MemberInactivityPort | undefined, input: { groupId: string; userId: string; now: Date }): Promise<void> {
  if (!port) return;
  try {
    await port.onMemberInactive(input);
  } catch (err: unknown) {
    // eslint-disable-next-line no-console
    console.error("[evenement] libération des places d'un membre devenu inactif impossible (le filet périodique reprendra)", err);
  }
}
