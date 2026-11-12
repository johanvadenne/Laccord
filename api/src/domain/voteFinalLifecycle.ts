/**
 * Logique pure du vote final (spec.md §10, interface-resultats.md §1 à §6).
 *
 * Sans Prisma ni horloge système — testée unitairement avec des jeux de
 * votes injectés, même mécanique que `choixLifecycle.ts`.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Quorum 20 % des membres Actifs du groupe, abstentions comprises. */
export const QUORUM_RATIO = 0.2;

/** Une seule prolongation possible, 3 jours (égalité exacte Pour/Contre avec quorum atteint). */
export const PROLONGATION_DURATION_MS = 3 * DAY_MS;

/** R-980 à R-982b : avertissement avant de voter si moins de 10 membres Actifs dans le groupe. */
export const MIN_ACTIVE_MEMBERS_BEFORE_WARNING = 10;

/** R-980 à R-982b : pas de détail affiché en dessous de 5 personnes concernées. */
export const MIN_DETAIL_THRESHOLD = 5;

export function isVoteFinalDeadlinePassed(deadline: Date, now: Date): boolean {
  return now.getTime() >= deadline.getTime();
}

export function computeProlongationDeadline(prolongedAt: Date): Date {
  return new Date(prolongedAt.getTime() + PROLONGATION_DURATION_MS);
}

export type VoteFinalOutcomeMotif = "MAJORITE_POUR" | "QUORUM_NON_ATTEINT" | "MAJORITE_CONTRE" | "EGALITE_PERSISTANTE";

export type VoteFinalOutcome =
  | { kind: "VALIDE"; motif: "MAJORITE_POUR" }
  | { kind: "REFUSE_AU_VOTE"; motif: "QUORUM_NON_ATTEINT" | "MAJORITE_CONTRE" | "EGALITE_PERSISTANTE" }
  | { kind: "PROLONGER" };

/** Libellé affiché pour chaque motif de résultat (documenté ici, cf. R-97/spec.md). */
export function motifLabel(motif: VoteFinalOutcomeMotif): string {
  switch (motif) {
    case "MAJORITE_POUR":
      return "Majorité favorable au Pour";
    case "QUORUM_NON_ATTEINT":
      return "Résultat non valable";
    case "MAJORITE_CONTRE":
      return "Majorité favorable au Contre";
    case "EGALITE_PERSISTANTE":
      return "Sans conclusion";
  }
}

/**
 * R-23/§18 : quorum = (Pour + Contre + Abstention) / membres Actifs >= 20 %.
 * Majorité simple des exprimés (Pour vs Contre, abstentions exclues).
 * Égalité exacte Pour/Contre avec quorum atteint -> une prolongation de 3
 * jours (si elle n'a pas déjà eu lieu), puis Refusé au vote "Sans conclusion"
 * si l'égalité persiste.
 */
export function decideVoteFinalOutcome(input: {
  activeMemberCount: number;
  pour: number;
  contre: number;
  abstention: number;
  alreadyProlonged: boolean;
}): VoteFinalOutcome {
  const { activeMemberCount, pour, contre, abstention, alreadyProlonged } = input;
  const totalVotes = pour + contre + abstention;
  const quorumOk = activeMemberCount > 0 && totalVotes / activeMemberCount >= QUORUM_RATIO;
  if (!quorumOk) return { kind: "REFUSE_AU_VOTE", motif: "QUORUM_NON_ATTEINT" };

  if (pour === contre) {
    if (!alreadyProlonged) return { kind: "PROLONGER" };
    return { kind: "REFUSE_AU_VOTE", motif: "EGALITE_PERSISTANTE" };
  }
  if (pour > contre) return { kind: "VALIDE", motif: "MAJORITE_POUR" };
  return { kind: "REFUSE_AU_VOTE", motif: "MAJORITE_CONTRE" };
}

export function computeQuorumRatio(activeMemberCount: number, totalVotes: number): number {
  return activeMemberCount > 0 ? totalVotes / activeMemberCount : 0;
}

export function shouldWarnLowParticipation(activeMemberCount: number): boolean {
  return activeMemberCount < MIN_ACTIVE_MEMBERS_BEFORE_WARNING;
}

/**
 * R-930 à R-933 : évolution des avis — compare, pour chaque votant qualifié
 * (a donné un avis général initial ET voté au vote final), la proportion de
 * "Pour" avant (son premier SujetAvis) à la proportion de "Pour" après (son
 * vote final ; Contre/Abstention ne comptent pas comme "Pour"). N'est éligible
 * qu'à partir de 5 personnes qualifiées (R-980 à R-982b).
 */
export function computeEvolutionAvis(
  pairs: Array<{ initialAvisPour: boolean; voteFinalPour: boolean }>,
): { eligible: boolean; avantPourRatio: number | null; apresPourRatio: number | null; qualifiedCount: number } {
  const qualifiedCount = pairs.length;
  if (qualifiedCount < MIN_DETAIL_THRESHOLD) {
    return { eligible: false, avantPourRatio: null, apresPourRatio: null, qualifiedCount };
  }
  const avant = pairs.filter((p) => p.initialAvisPour).length / qualifiedCount;
  const apres = pairs.filter((p) => p.voteFinalPour).length / qualifiedCount;
  return { eligible: true, avantPourRatio: avant, apresPourRatio: apres, qualifiedCount };
}

/** Meme calcul a partir des agregats poses par le scellement (aucun couple personne - valeur n'existe plus). */
export function computeEvolutionFromCounts(seal: { qualifiedCount: number; avantPourCount: number; apresPourCount: number }): {
  eligible: boolean;
  avantPourRatio: number | null;
  apresPourRatio: number | null;
  qualifiedCount: number;
} {
  const { qualifiedCount } = seal;
  if (qualifiedCount < MIN_DETAIL_THRESHOLD) return { eligible: false, avantPourRatio: null, apresPourRatio: null, qualifiedCount };
  return { eligible: true, avantPourRatio: seal.avantPourCount / qualifiedCount, apresPourRatio: seal.apresPourCount / qualifiedCount, qualifiedCount };
}

/**
 * R-940 à R-945 : ordre non chronologique des commentaires — tri par un hash
 * stable de l'identifiant plutôt que par date, pour que l'ordre reste fixe
 * entre deux affichages sans jamais révéler l'ordre d'arrivée des votes.
 */
export function stableHash(key: string): number {
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0;
  }
  return hash >>> 0;
}

export function sortByStableHash<T extends { id: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => stableHash(a.id) - stableHash(b.id));
}
