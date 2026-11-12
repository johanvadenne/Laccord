/**
 * Logique pure de clôture d'un Problème à résoudre (spec.md §Problème).
 *
 * Même mécanique que `questionLifecycle.ts` (tranche 2a) : clôture
 * automatique par seuil de soutien, évaluation paresseuse, fonction pure
 * testable avec horloge/compteurs injectés. L'inactivité (R-780/781
 * équivalent) réutilise directement `isInactiveSince` de questionLifecycle.ts
 * plutôt que de dupliquer la même logique.
 */

export const PROBLEME_CLOSURE_SUPPORT_RATIO = 0.5;
export const PROBLEME_CLOSURE_MIN_SUPPORT = 5;

/**
 * Seuil de soutien nécessaire pour clôturer automatiquement un Problème :
 * 50 % des intéressés, avec un minimum absolu de 5 soutiens sur une même
 * solution (les deux conditions doivent être remplies, donc le plus grand
 * des deux).
 */
export function computeProblemeClosureThreshold(interestedCount: number): number {
  const halfInterested = Math.ceil(interestedCount * PROBLEME_CLOSURE_SUPPORT_RATIO);
  return Math.max(PROBLEME_CLOSURE_MIN_SUPPORT, halfInterested);
}

export interface SolutionSupportTally {
  id: string;
  supportCount: number;
  createdAt: Date;
}

/**
 * Détermine si une solution doit être retenue automatiquement. Renvoie
 * `null` si aucune solution n'atteint le seuil. En cas d'égalité de soutien
 * entre plusieurs solutions éligibles, la plus ancienne est retenue (ordre
 * déterministe, pour que l'évaluation paresseuse donne toujours le même
 * résultat quel que soit le moment où elle est déclenchée) — même règle que
 * `decideAutoRetainedResponse` pour Question.
 */
export function decideAutoRetainedSolution(input: {
  interestedCount: number;
  solutions: SolutionSupportTally[];
}): string | null {
  const threshold = computeProblemeClosureThreshold(input.interestedCount);
  const eligible = input.solutions.filter((s) => s.supportCount >= threshold);
  if (eligible.length === 0) return null;

  eligible.sort((a, b) => {
    if (b.supportCount !== a.supportCount) return b.supportCount - a.supportCount;
    return a.createdAt.getTime() - b.createdAt.getTime();
  });
  return eligible[0]?.id ?? null;
}
