/**
 * Port d'envoi d'e-mail. L'envoi réel ne se fait jamais pendant la requête
 * API : `enqueue` se contente d'empiler une tâche (pg-boss en exécution,
 * une liste en mémoire dans les tests) traitée ensuite par un worker.
 */
export interface MailPort {
  enqueue(message: {
    to: string;
    code: string;
    linkUrl: string;
    invitedGroupName?: string | null;
  }): Promise<void>;
}
