/** Forme des échecs d'action affichés par les formulaires courts (page ou boîte). Aucune autre clé n'est transmise aux composants. */
export interface FormState {
  name?: string;
  title?: string;
  description?: string;
  pourquoi?: string;
  quoi?: string;
  qui?: string;
  quand?: string;
  error?: string;
  /** Champ réellement fautif (le seul à porter `aria-invalid`). */
  field?: "title" | "description";
}

const TEXT_KEYS = ["name", "title", "description", "pourquoi", "quoi", "qui", "quand", "error"] as const;

/** Extrait une `FormState` d'une donnée inconnue (résultat d'action, JSON) : les clés textuelles connues seulement. */
export function toFormState(data: unknown): FormState {
  const state: FormState = {};
  if (typeof data !== "object" || data === null) return state;
  const record = data as Record<string, unknown>;
  for (const key of TEXT_KEYS) {
    const value = record[key];
    if (typeof value === "string") state[key] = value;
  }
  if (record.field === "title" || record.field === "description") state.field = record.field;
  return state;
}

export const GENERIC_ERROR = "Une erreur est survenue. Réessayez, ou ouvrez la page complète.";
