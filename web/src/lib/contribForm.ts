import type { ContribKind } from "./contribOptions";

/** Forme des échecs d'ajout (raison, question, problème, choix, tâche, responsable) affichés par `ContribForm`, en boîte comme en page. */
export interface ContribFormState {
  error?: string;
  /** Champ réellement fautif (le seul à porter `aria-invalid`). */
  field?: string | null;
  /** Saisie conservée après l'échec. */
  values?: Record<string, string>;
}

export function toContribState(data: unknown): ContribFormState {
  const state: ContribFormState = {};
  if (typeof data !== "object" || data === null) return state;
  const record = data as Record<string, unknown>;
  if (typeof record.error === "string") state.error = record.error;
  if (typeof record.field === "string") state.field = record.field;
  const values = record.values;
  if (typeof values === "object" && values !== null && !Array.isArray(values)) {
    const kept: Record<string, string> = {};
    for (const [key, value] of Object.entries(values)) if (typeof value === "string") kept[key] = value;
    state.values = kept;
  }
  return state;
}

/** Adresse de l'action de chaque formulaire : les actions de la page de repli ; tâche et responsable gardent celles de `/realisation`. */
export function contribAction(sujetId: string, kind: ContribKind): string {
  const base = `/sujets/${encodeURIComponent(sujetId)}`;
  switch (kind) {
    case "pour":
      return `${base}/ajouter?/raisonPour`;
    case "contre":
      return `${base}/ajouter?/raisonContre`;
    case "question":
      return `${base}/ajouter?/poserQuestion`;
    case "probleme":
      return `${base}/ajouter?/signalerProbleme`;
    case "choix":
      return `${base}/ajouter?/poserChoix`;
    case "tache":
      return `${base}/realisation?/creerTache`;
    case "responsable":
      return `${base}/realisation?/designer`;
  }
}

/** Compteur « n / 200 » : annoncé seulement près de la limite (jamais à chaque frappe). */
export function remainingNotice(length: number, max: number): string {
  const left = max - length;
  if (left > 20) return "";
  if (left < 0) return `${-left} caractère${left === -1 ? "" : "s"} de trop.`;
  return `Il reste ${left} caractère${left < 2 ? "" : "s"}.`;
}
