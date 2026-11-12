/**
 * Résultat d'un envoi de formulaire de création (annonce, événement, sondage) tel que la boîte le lit : message, champ fautif et, pour une
 * annonce urgente, l'étape de confirmation demandée par le serveur. Clés connues seulement (jamais d'objet inconnu transmis aux composants).
 */
export interface CreationState {
  error?: string;
  field?: string;
  confirmUrgent: boolean;
}

export function toCreationState(data: unknown): CreationState {
  const state: CreationState = { confirmUrgent: false };
  if (typeof data !== "object" || data === null) return state;
  const record = data as Record<string, unknown>;
  if (typeof record.error === "string") state.error = record.error;
  if (typeof record.field === "string") state.field = record.field;
  state.confirmUrgent = record.confirmUrgent === true;
  return state;
}
