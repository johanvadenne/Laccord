/**
 * Logique pure de balance symétrique entre deux côtés (Pour/Contre pour un
 * Argument, Avantage/Inconvénient pour un Choix à faire).
 *
 * Extraite de `argumentService.getBalance` (tranche 2a, corrigée 2 fois pour
 * des cas limites) afin d'être réutilisée telle quelle par la tranche 3
 * plutôt que réécrite indépendamment (gan-harness/spec.md, règle "Choix à
 * faire" : "réutiliser la même fonction de calcul de balance symétrique").
 */

export interface BalanceSide<T> {
  shown: T[];
  remainingCount: number;
  totalCount: number;
}

/**
 * R-650/651 (Argument) / R-752-755 (Choix) : même nombre affiché de chaque
 * côté au départ, limité au total du côté le plus pauvre — mais seulement
 * lorsque les DEUX côtés ont au moins un élément : si un côté est vide, il
 * n'y a rien à équilibrer et le côté non vide doit s'afficher normalement
 * (jusqu'à `previewCap`), sinon on masquerait à tort du contenu réel dès
 * qu'un seul côté a des éléments (bug corrigé en tranche 2a pour Argument).
 */
export function computeBalanceSides<T>(
  leftSorted: T[],
  rightSorted: T[],
  previewCap: number,
): { left: BalanceSide<T>; right: BalanceSide<T> } {
  const bothSidesNonEmpty = leftSorted.length > 0 && rightSorted.length > 0;
  const commonCap = bothSidesNonEmpty
    ? Math.min(leftSorted.length, rightSorted.length)
    : Math.max(leftSorted.length, rightSorted.length);
  const previewCount = Math.min(previewCap, commonCap);

  const buildSide = (side: T[]): BalanceSide<T> => ({
    shown: side.slice(0, previewCount),
    remainingCount: Math.max(0, side.length - previewCount),
    totalCount: side.length,
  });

  return { left: buildSide(leftSorted), right: buildSide(rightSorted) };
}
