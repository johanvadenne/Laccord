/**
 * Logique pure du cycle de vie du Sujet jusqu'à Débat (spec §8, gan-harness/spec.md).
 *
 * Volontairement sans Prisma ni horloge système, pour être testée
 * unitairement avec une échéance injectée — même mécanique que l'expiration
 * du code d'authentification en tranche 1 (voir domain/rateLimit.ts).
 */

const DAY_MS = 24 * 60 * 60 * 1000;

export const VOTE_INTERET_DEFAULT_DURATION_MS = 7 * DAY_MS;
export const DEBAT_DEFAULT_DURATION_MS = 21 * DAY_MS;
export const VOTE_INTERET_PARTICIPATION_THRESHOLD = 0.1;

/** R-18 (spec.md §Cycle de vie) : échéance par défaut du vote d'intérêt, 7 jours après son ouverture. */
export function computeVoteInteretDeadline(openedAt: Date): Date {
  return new Date(openedAt.getTime() + VOTE_INTERET_DEFAULT_DURATION_MS);
}

/** Durée maximale affichée pour le débat (21 jours) ; pas de clôture automatique dans cette tranche. */
export function computeDebatDeadline(openedAt: Date): Date {
  return new Date(openedAt.getTime() + DEBAT_DEFAULT_DURATION_MS);
}

export function isVoteInteretDeadlinePassed(deadline: Date, now: Date): boolean {
  return now.getTime() >= deadline.getTime();
}

export type VoteInteretOutcome = "DEBAT" | "PAS_RETENU";

/**
 * R-18 : à l'échéance, le sujet passe en Débat si la participation (votants
 * distincts / membres Actifs du groupe) atteint au moins 10 % ET que les
 * « Oui » sont strictement majoritaires parmi les exprimés ; sinon, Pas retenu.
 * Une égalité Oui/Non n'est pas considérée comme une majorité de Oui.
 */
export function decideVoteInteretOutcome(input: {
  activeMemberCount: number;
  ouiCount: number;
  nonCount: number;
}): VoteInteretOutcome {
  const { activeMemberCount, ouiCount, nonCount } = input;
  const totalVotes = ouiCount + nonCount;
  const participationRate = activeMemberCount > 0 ? totalVotes / activeMemberCount : 0;
  const participationOk = participationRate >= VOTE_INTERET_PARTICIPATION_THRESHOLD;
  const majorityOk = ouiCount > nonCount;
  return participationOk && majorityOk ? "DEBAT" : "PAS_RETENU";
}
