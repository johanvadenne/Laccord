/**
 * Logique pure de clôture d'une Question (spec.md §Question).
 *
 * Deux mécanismes de clôture sont couverts ici de façon testable sans base
 * de données ni horloge système :
 *  - la clôture automatique par seuil de soutien (évaluation paresseuse,
 *    comme la transition du vote d'intérêt) ;
 *  - la détection d'inactivité qui autorise un modérateur/administrateur à
 *    clôturer manuellement (R-780/781), avec une échéance injectée.
 */

export const QUESTION_CLOSURE_SUPPORT_RATIO = 0.5;
export const QUESTION_CLOSURE_MIN_SUPPORT = 3;
export const QUESTION_INACTIVITY_DELAY_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Seuil de soutien nécessaire pour clôturer automatiquement une Question :
 * 50 % des intéressés, avec un minimum absolu de 3 soutiens (les deux
 * conditions doivent être remplies, donc le plus grand des deux).
 */
export function computeQuestionClosureThreshold(interestedCount: number): number {
  const halfInterested = Math.ceil(interestedCount * QUESTION_CLOSURE_SUPPORT_RATIO);
  return Math.max(QUESTION_CLOSURE_MIN_SUPPORT, halfInterested);
}

export interface ResponseSupportTally {
  id: string;
  supportCount: number;
  createdAt: Date;
}

/**
 * Détermine si une réponse doit être retenue automatiquement. Renvoie `null`
 * si aucune réponse n'atteint le seuil. En cas d'égalité de soutien entre
 * plusieurs réponses éligibles, la plus ancienne est retenue (ordre
 * déterministe, pour que l'évaluation paresseuse donne toujours le même
 * résultat quel que soit le moment où elle est déclenchée).
 */
export function decideAutoRetainedResponse(input: {
  interestedCount: number;
  responses: ResponseSupportTally[];
}): string | null {
  const threshold = computeQuestionClosureThreshold(input.interestedCount);
  const eligible = input.responses.filter((r) => r.supportCount >= threshold);
  if (eligible.length === 0) return null;

  eligible.sort((a, b) => {
    if (b.supportCount !== a.supportCount) return b.supportCount - a.supportCount;
    return a.createdAt.getTime() - b.createdAt.getTime();
  });
  return eligible[0]?.id ?? null;
}

/** R-780/781 : un modérateur/administrateur peut clôturer manuellement après ce délai d'inactivité. */
export function isInactiveSince(lastActivityAt: Date, now: Date): boolean {
  return now.getTime() - lastActivityAt.getTime() >= QUESTION_INACTIVITY_DELAY_MS;
}
