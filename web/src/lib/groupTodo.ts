import type { TodoActionDto } from "@laccord/api/contract";

/** Nombre de lignes de la carte « À faire ici » (3 au plus, le reste est derrière « Voir les N autres »). */
export const TODO_HERE_MAX = 3;

export interface TodoHere {
  lines: TodoActionDto[];
  /** Actions du groupe au-delà des lignes affichées (lien vers la liste complète). */
  others: number;
}

/**
 * Carte « À faire ici » : les actions DU GROUPE dans la liste « À faire » de l'accueil (même source, même ordre). `lignes + autres` =
 * nombre d'actions du groupe dans cette liste. `null` quand il n'y en a pas (jamais de carte vide).
 */
export function todoHere(actions: readonly TodoActionDto[], groupId: string): TodoHere | null {
  const mine = actions.filter((action) => action.groupId === groupId);
  if (mine.length === 0) return null;
  return { lines: mine.slice(0, TODO_HERE_MAX), others: mine.length - Math.min(mine.length, TODO_HERE_MAX) };
}
