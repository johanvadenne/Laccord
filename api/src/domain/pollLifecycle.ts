import { isActiveAdminOrModerator } from "./permissions";
import type { Membership, Poll, PollFormat, PollOption, PollStatus, PollTallyRow } from "./types";

/**
 * Tranche 11 : logique PURE des sondages rapides (doc/annonces-evenements-sondages.md §5, doc/interface-resultats.md).
 * Aucune lecture d'horloge : `now` est toujours injecté. Un sondage est INDICATIF : jamais de quorum, jamais de frise.
 */

export const POLL_MIN_OPTIONS = 2;
export const POLL_MAX_OPTIONS = 10;
export const POLL_QUESTION_MAX = 200;
export const POLL_OPTION_LABEL_MAX = 100;
/** Durée par défaut (jours) et bornes du réglage de groupe et de la saisie. */
export const POLL_DEFAULT_DURATION_DAYS = 3;
export const POLL_MAX_DURATION_DAYS = 90;
/** Une échéance explicite doit être au moins aussi lointaine que cela (évite un sondage « déjà fini »). */
export const POLL_MIN_DURATION_MS = 60_000;
/** Seuil de suggestion de débat par défaut (R-1091) et bornes du réglage de groupe. */
export const POLL_DEFAULT_DEBATE_THRESHOLD_PCT = 60;
export const POLL_DEBATE_THRESHOLD_MIN = 50;
export const POLL_DEBATE_THRESHOLD_MAX = 99;
/**
 * Protection du secret : un sondage ANONYME ne montre ses résultats qu'à partir de ce nombre de répondants
 * (sinon la répartition d'un tout petit groupe désigne des personnes). Défaut 5, réglable par groupe (3 à 50) puis FIGÉ dans
 * chaque sondage à sa création.
 */
export const ANON_MIN_RESPONDENTS = 5;
export const ANON_MIN_RESPONDENTS_FLOOR = 3;
export const ANON_MIN_RESPONDENTS_CEIL = 50;
/** Rappel aux non-répondants 24 h avant la clôture. */
export const REMINDER_BEFORE_MS = 24 * 60 * 60 * 1000;

/** Instant où le sondage se termine : l'échéance, ou la clôture anticipée si elle est plus tôt. */
export function pollEndInstant(poll: Pick<Poll, "endsAt" | "closedAt">): Date {
  if (poll.closedAt !== null && poll.closedAt.getTime() < poll.endsAt.getTime()) return poll.closedAt;
  return poll.endsAt;
}

/** Statut DÉRIVÉ. Borne : `fin == now` est déjà terminé (réponse refusée). */
export function derivePollStatus(poll: Pick<Poll, "endsAt" | "closedAt">, now: Date): PollStatus {
  return now.getTime() < pollEndInstant(poll).getTime() ? "EN_COURS" : "TERMINE";
}

export function canRespondToPoll(poll: Pick<Poll, "endsAt" | "closedAt">, now: Date): boolean {
  return derivePollStatus(poll, now) === "EN_COURS";
}

/** R-1110 : créer et clôturer un sondage = administrateur ou modérateur ACTIF. */
export function canCreatePoll(membership: Membership | null): boolean {
  return isActiveAdminOrModerator(membership);
}

export function canClosePoll(membership: Membership | null): boolean {
  return isActiveAdminOrModerator(membership);
}

/** Rappel 24 h avant l'échéance ; `null` si cet instant est déjà passé (ou égal à `now`). */
export function computeReminderAt(endsAt: Date, now: Date): Date | null {
  const at = new Date(endsAt.getTime() - REMINDER_BEFORE_MS);
  return at.getTime() > now.getTime() ? at : null;
}

/** §5.3 : anonyme par défaut pour une question à choix, nominatif par défaut pour des dates. */
export function defaultAnonyme(format: PollFormat): boolean {
  return format === "CHOIX";
}

/** §5.3 : « après avoir répondu » par défaut. Un sondage anonyme ne peut montrer ses résultats qu'à la fin. */
export function defaultResultsAfterAnswer(anonyme: boolean): boolean {
  return !anonyme;
}

export type ResultsHiddenReason = "REPONDRE_D_ABORD" | "A_LA_FIN" | "SEUIL" | "SCELLEMENT";
export type ResultsAccess = { visible: true } | { visible: false; reason: ResultsHiddenReason };

/**
 * Qui voit les résultats, et quand. Règle unique, appliquée à tout le monde (administrateurs compris) :
 *  - pendant le sondage : seulement si le sondage est nominatif, réglé sur « après réponse » ET que la personne a répondu.
 *    Un sondage anonyme n'affiche JAMAIS de résultats avant la fin : sinon deux consultations successives d'un même
 *    lecteur (avant/après la réponse d'une autre personne) donnent exactement sa réponse (fuite « par différence ») ;
 *  - à la fin : tout le monde, mais un sondage anonyme exige au moins `anonMinRespondents` répondants, dont autant de MEMBRES :
 *    les personnes extérieures invitées ne servent pas à atteindre le seuil (un organisateur pourrait sinon s'inviter lui-même
 *    sous plusieurs adresses pour isoler la réponse d'un membre). `sealedMemberCount` est figé au scellement.
 */
export function resultsAccess(input: { poll: Pick<Poll, "endsAt" | "closedAt" | "anonyme" | "resultatsApresReponse" | "sealedAt" | "sealedMemberCount" | "anonMinRespondents">; now: Date; hasAnswered: boolean; participantCount: number }): ResultsAccess {
  const { poll, now, hasAnswered, participantCount } = input;
  if (derivePollStatus(poll, now) === "EN_COURS") {
    if (poll.anonyme || !poll.resultatsApresReponse) return { visible: false, reason: "A_LA_FIN" };
    if (!hasAnswered) return { visible: false, reason: "REPONDRE_D_ABORD" };
    return { visible: true };
  }
  // Anonyme : les résultats ne sortent qu'APRÈS le scellement des bulletins (réécriture aléatoire, voir sealBallots).
  if (poll.anonyme && poll.sealedAt === null) return { visible: false, reason: "SCELLEMENT" };
  if (poll.anonyme && participantCount < poll.anonMinRespondents) return { visible: false, reason: "SEUIL" };
  // Sondage scellé avant le compteur de membres (null) : seule la mesure sur les bulletins existe.
  if (poll.anonyme && poll.sealedMemberCount !== null && poll.sealedMemberCount < poll.anonMinRespondents) return { visible: false, reason: "SEUIL" };
  return { visible: true };
}

export interface PollResultsInput {
  format: PollFormat;
  options: PollOption[];
  tally: PollTallyRow[];
  /** Personnes ayant répondu (participations). */
  respondents: number;
}

export interface PollOptionResult {
  optionId: string;
  position: number;
  /** Question à choix : personnes ayant choisi l'option. Sondage de dates : nombre de « Oui ». */
  count: number;
  siBesoin: number;
  non: number;
  /** Part des répondants (arrondie au pourcent) : choisi / « Oui ». */
  pourcentage: number;
  pourcentageSiBesoin: number;
  /** Sondage de dates : la (ou les) meilleure(s) date(s). */
  isBest: boolean;
}

export interface PollResultsView {
  respondents: number;
  options: PollOptionResult[];
  /** Dates : meilleures dates (le plus de « Oui », puis le plus de « Si besoin »), plusieurs en cas d'égalité parfaite. */
  bestOptionIds: string[];
  /** Question à choix : option(s) en tête (plusieurs en cas d'égalité) ; pour des dates, comme `bestOptionIds`. */
  leaderOptionIds: string[];
}

const pct = (count: number, total: number) => (total <= 0 ? 0 : Math.round((count * 100) / total));

export function computePollResults(input: PollResultsInput): PollResultsView {
  const { options, tally, respondents } = input;
  const sorted = [...options].sort((a, b) => a.position - b.position);
  const countOf = (optionId: string, value: PollTallyRow["value"]) =>
    tally.filter((t) => t.optionId === optionId && t.value === value).reduce((sum, t) => sum + t.count, 0);

  const rows = sorted.map((o) => ({
    optionId: o.id,
    position: o.position,
    count: countOf(o.id, "OUI"),
    siBesoin: input.format === "DATES" ? countOf(o.id, "SI_BESOIN") : 0,
    non: input.format === "DATES" ? countOf(o.id, "NON") : 0,
  }));

  let best: string[] = [];
  if (input.format === "DATES") {
    const candidates = rows.filter((r) => r.count > 0 || r.siBesoin > 0);
    if (candidates.length > 0) {
      const top = candidates.reduce((a, b) => (b.count > a.count || (b.count === a.count && b.siBesoin > a.siBesoin) ? b : a));
      best = candidates.filter((r) => r.count === top.count && r.siBesoin === top.siBesoin).map((r) => r.optionId);
    }
  }
  let leaders: string[] = best;
  if (input.format === "CHOIX") {
    const max = Math.max(0, ...rows.map((r) => r.count));
    leaders = max > 0 ? rows.filter((r) => r.count === max).map((r) => r.optionId) : [];
  }

  return {
    respondents,
    bestOptionIds: best,
    leaderOptionIds: leaders,
    options: rows.map((r) => ({
      ...r,
      pourcentage: pct(r.count, respondents),
      pourcentageSiBesoin: pct(r.siBesoin, respondents),
      isBest: best.includes(r.optionId),
    })),
  };
}

/**
 * R-1091 : désaccord = aucune réponse ne DÉPASSE le seuil du groupe (exactement le seuil ne dépasse pas). Pour des dates,
 * c'est la part de « Oui » qui compte. Comparaison en entiers (pas d'arrondi). Sans répondant : rien à débattre.
 */
export function isDisagreement(results: Pick<PollResultsView, "respondents" | "options">, thresholdPct: number): boolean {
  if (results.respondents <= 0) return false;
  return !results.options.some((o) => o.count * 100 > thresholdPct * results.respondents);
}
