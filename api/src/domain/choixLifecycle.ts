/**
 * Logique pure du vote d'un Choix à faire (spec.md §Choix à faire, §10).
 *
 * Sans Prisma ni horloge système, pour être testée unitairement avec des
 * jeux de votes injectés — même mécanique que `sujetLifecycle.ts` et
 * `questionLifecycle.ts`.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Durée par défaut du vote une fois ouvert (pas de valeur fixée par la spec ; même ordre de grandeur que le vote d'intérêt, 7 jours). */
export const CHOIX_VOTE_DEFAULT_DURATION_MS = 7 * DAY_MS;

export function computeChoixVoteDeadline(openedAt: Date): Date {
  return new Date(openedAt.getTime() + CHOIX_VOTE_DEFAULT_DURATION_MS);
}

/** R-750 : le vote démarre automatiquement à la date prévue (évaluation paresseuse), sauf démarrage anticipé explicite. */
export function isVoteStartDue(voteDebutAt: Date, now: Date): boolean {
  return now.getTime() >= voteDebutAt.getTime();
}

export function isVoteDeadlinePassed(voteDeadlineAt: Date, now: Date): boolean {
  return now.getTime() >= voteDeadlineAt.getTime();
}

export type ChoixVoteKind = "SIMPLE" | "APPROBATION";

/** 2 options -> vote simple ; 3-4 options -> vote par approbation (spec §10). */
export function voteKindForOptionCount(optionCount: number): ChoixVoteKind {
  return optionCount <= 2 ? "SIMPLE" : "APPROBATION";
}

export type ChoixOutcome = { kind: "OPTION_RETENUE"; optionId: string } | { kind: "NON_DETERMINE" };

// ---------------------------------------------------------------------------
// Vote simple (2 options)
// ---------------------------------------------------------------------------

export interface SimpleVoteRecord {
  optionId: string | null;
  lesDeuxConvient: boolean;
  aucuneConvient: boolean;
}

export interface SimpleVoteTally {
  perOption: Record<string, number>;
  lesDeuxConvient: number;
  aucuneConvient: number;
}

export function tallySimpleVotes(optionIds: string[], votes: SimpleVoteRecord[]): SimpleVoteTally {
  const perOption: Record<string, number> = {};
  for (const id of optionIds) perOption[id] = 0;
  let lesDeuxConvient = 0;
  let aucuneConvient = 0;
  for (const vote of votes) {
    if (vote.lesDeuxConvient) {
      lesDeuxConvient += 1;
    } else if (vote.aucuneConvient) {
      aucuneConvient += 1;
    } else if (vote.optionId && vote.optionId in perOption) {
      perOption[vote.optionId] = (perOption[vote.optionId] ?? 0) + 1;
    }
  }
  return { perOption, lesDeuxConvient, aucuneConvient };
}

/**
 * R-760 : "Les deux conviennent" ne compte pour aucune option dans le calcul
 * du résultat (il n'intervient donc pas ici, seul `perOption` est comparé).
 * R-761 : égalité (y compris 0-0) -> Non déterminé.
 */
export function decideSimpleOutcome(tally: SimpleVoteTally): ChoixOutcome {
  return decideByMaxCount(tally.perOption);
}

// ---------------------------------------------------------------------------
// Vote par approbation (3-4 options)
// ---------------------------------------------------------------------------

export interface ApprobationVoteRecord {
  optionIds: string[];
  aucuneConvient: boolean;
}

export interface ApprobationVoteTally {
  perOption: Record<string, number>;
  aucuneConvient: number;
}

export function tallyApprobationVotes(optionIds: string[], votes: ApprobationVoteRecord[]): ApprobationVoteTally {
  const perOption: Record<string, number> = {};
  for (const id of optionIds) perOption[id] = 0;
  let aucuneConvient = 0;
  for (const vote of votes) {
    if (vote.aucuneConvient) {
      aucuneConvient += 1;
      continue;
    }
    // R-756c : cocher plusieurs options compte pour chacune d'elles.
    for (const optionId of vote.optionIds) {
      if (optionId in perOption) perOption[optionId] = (perOption[optionId] ?? 0) + 1;
    }
  }
  return { perOption, aucuneConvient };
}

export function decideApprobationOutcome(tally: ApprobationVoteTally): ChoixOutcome {
  return decideByMaxCount(tally.perOption);
}

function decideByMaxCount(perOption: Record<string, number>): ChoixOutcome {
  const entries = Object.entries(perOption);
  let maxCount = 0;
  let maxIds: string[] = [];
  for (const [id, count] of entries) {
    if (count > maxCount) {
      maxCount = count;
      maxIds = [id];
    } else if (count === maxCount && count > 0) {
      maxIds.push(id);
    }
  }
  if (maxCount === 0 || maxIds.length !== 1) return { kind: "NON_DETERMINE" };
  return { kind: "OPTION_RETENUE", optionId: maxIds[0]! };
}
