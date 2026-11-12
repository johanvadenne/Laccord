/**
 * Logique pure de détection d'un point d'accord sur un Argument existant
 * (spec.md §9.3, R-640 à R-645). Sans Prisma : les tallys par camp sont
 * injectés, pour pouvoir être testés unitairement comme `questionLifecycle.ts`
 * et `sujetLifecycle.ts`.
 */

export const POINT_ACCORD_RATIO = 0.6;
export const POINT_ACCORD_MIN_REACTIONS = 5;

export interface CampTally {
  dAccord: number;
  pasDAccord: number;
}

function ratioFor(tally: CampTally): number {
  const total = tally.dAccord + tally.pasDAccord;
  if (total === 0) return 0;
  return tally.dAccord / total;
}

function campReachesThreshold(tally: CampTally): boolean {
  const total = tally.dAccord + tally.pasDAccord;
  if (total < POINT_ACCORD_MIN_REACTIONS) return false;
  return ratioFor(tally) >= POINT_ACCORD_RATIO;
}

/** R-640 : ≥60 % de D'accord dans CHAQUE camp, avec au moins 5 réactions par camp. */
export function isPointAccordEligible(pour: CampTally, contre: CampTally): boolean {
  return campReachesThreshold(pour) && campReachesThreshold(contre);
}

/**
 * R-641 : tri des points d'accord par le pourcentage minimum des deux
 * camps (le point le plus consensuel dans son camp le plus réticent est mis
 * en avant) — choix documenté, l'alternative (total de réactions) n'est pas
 * retenue pour ne pas favoriser un argument simplement plus ancien/visible.
 */
export function minRatio(pour: CampTally, contre: CampTally): number {
  return Math.min(ratioFor(pour), ratioFor(contre));
}
