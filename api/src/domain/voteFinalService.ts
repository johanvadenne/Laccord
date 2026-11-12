import type { HomeInvalidator } from "./homeInvalidation";
import { isActiveAdministrator, isActiveMember, isSujetReadOnly, PROJECT_CLOSED_MESSAGE } from "./permissions";
import { ProjectClosedError, type CompteRenduRepository, type GroupRepository, type SujetRepository, type VoteFinalRepository } from "./repositories";
import {
  computeEvolutionFromCounts,
  computeProlongationDeadline,
  decideVoteFinalOutcome,
  isVoteFinalDeadlinePassed,
  motifLabel,
  MIN_DETAIL_THRESHOLD,
  QUORUM_RATIO,
  shouldWarnLowParticipation,
  sortByStableHash,
  type VoteFinalOutcomeMotif,
} from "./voteFinalLifecycle";
import { sweepEach } from "./deliveryEngine";
import { VoteConversionPendingError, voteChoiceFits, VoteSealingBlockedError } from "./voteSecret";
import { fail, ok, type Result, type Sujet, type VoteFinalBallot, type VoteFinalValeur } from "./types";

export type VoteFinalError =
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "NOT_OPEN"
  | "INVALID_INPUT"
  | "ALREADY_MASKED"
  | "MOTIF_REQUIRED"
  /** Tranche 8 (R-320) : le projet du sujet est clos, donc en lecture seule. */
  | "PROJECT_CLOSED"
  /** Des votes de l'ancienne table ne sont pas encore convertis pour ce sujet : réessayer plus tard (503). */
  | "CONVERSION_PENDING"
  /** Une enveloppe est illisible (clé perdue ou changée) : le scellement est en attente, rien n'est perdu (503). */
  | "SEALING_PENDING";

export interface VoteFinalParticipation {
  participantCount: number;
  ownVote: VoteFinalValeur | null;
  activeMemberCount: number;
  warnLowParticipation: boolean;
}

export interface VoteFinalCommentGroup {
  count: number;
  /** `null` : groupe trop petit (< 5 votants), les commentaires individuels ne sont pas affichés (anonymat, R-980 à R-982b). */
  comments: Array<{ id: string; text: string; masked: boolean }> | null;
}

export interface VoteFinalResults {
  revealed: boolean;
  participantCount: number;
  ownVote: VoteFinalValeur | null;
  activeMemberCount: number;
  warnLowParticipation: boolean;
  verdict: "VALIDE" | "REFUSE_AU_VOTE" | null;
  motif: VoteFinalOutcomeMotif | null;
  motifLabel: string | null;
  tally: { pour: number; contre: number; abstention: number } | null;
  quorumRatio: number | null;
  participationRatio: number | null;
  prolonge: boolean;
  evolutionAvis: { eligible: boolean; avantPourRatio: number | null; apresPourRatio: number | null; qualifiedCount: number } | null;
  commentsByReponse: Record<VoteFinalValeur, VoteFinalCommentGroup> | null;
}

export interface VoteFinalService {
  castVote(input: {
    sujetId: string;
    requestingUserId: string;
    valeur: VoteFinalValeur;
    commentaire?: string | null;
    now: Date;
  }): Promise<Result<VoteFinalParticipation, VoteFinalError>>;

  getParticipation(input: { sujetId: string; requestingUserId: string; now: Date }): Promise<Result<VoteFinalParticipation, VoteFinalError>>;

  getResults(input: { sujetId: string; requestingUserId: string; now: Date }): Promise<Result<VoteFinalResults, VoteFinalError>>;

  /**
   * Dépouillement PLANIFIÉ (tâche pg-boss toutes les 5 minutes) : clôture et scelle les votes dont l'échéance est passée, sans attendre
   * qu'une personne consulte le sujet. Idempotent ; un sujet bloqué (conversion en attente, enveloppe illisible) n'empêche pas les autres.
   * Retourne le nombre de votes clos par CET appel.
   */
  sweepDue(input: { now: Date; limit?: number }): Promise<number>;

  maskComment(input: {
    voteId: string;
    requestingUserId: string;
    motif: string;
    now: Date;
  }): Promise<Result<{ id: string }, VoteFinalError>>;
}

const COMMENT_MAX_LENGTH = 1000;
/** Plafond en OCTETS UTF-8 de la forme chiffrée (voir voteSecret.ts) : vérifié avant tout chiffrement. */

export function createVoteFinalService(deps: {
  groupRepo: GroupRepository;
  sujetRepo: SujetRepository;
  voteFinalRepo: VoteFinalRepository;
  compteRenduRepo: CompteRenduRepository;
  /** Tranche 8 : optionnel — voter retire l'action « Voter » de l'accueil du votant. */
  homeInvalidator?: HomeInvalidator;
}): VoteFinalService {
  const { groupRepo, sujetRepo, voteFinalRepo, compteRenduRepo, homeInvalidator } = deps;

  /**
   * Évaluation paresseuse de la clôture du vote final (même mécanique que
   * `resolveLazyTransition` pour le vote d'intérêt, et `resolveChoixLazyTransition`
   * pour un Choix à faire) : quorum/majorité/égalité ne sont calculés qu'au
   * moment de la lecture ou d'une action, jamais via une tâche planifiée.
   */
  async function resolveVoteFinalLazyTransition(sujet: Sujet, now: Date): Promise<Sujet> {
    if (sujet.status !== "VOTE_FINAL" || !sujet.voteFinalDeadline) return sujet;
    if (!isVoteFinalDeadlinePassed(sujet.voteFinalDeadline, now)) return sujet;

    const activeMemberCount = await sujetRepo.countActiveMembers(sujet.groupId);
    const alreadyProlonged = sujet.voteFinalProlongeAt !== null;
    // Ouvre les enveloppes EN MEMOIRE (sous verrou) pour decider ; scelle seulement si le vote est vraiment clos. Une egalite avec
    // quorum (prolongation) laisse les enveloppes en place : le vote continue 3 jours.
    const sealed = await voteFinalRepo.sealIfDecided(
      sujet.id,
      now,
      (tally) => decideVoteFinalOutcome({ activeMemberCount, ...tally, alreadyProlonged }).kind !== "PROLONGER",
    );

    if (sealed.kind === "OPEN") {
      const updated = await sujetRepo.updateSujetStatusIfCurrent(sujet.id, ["VOTE_FINAL"], "VOTE_FINAL", {
        voteFinalProlongeAt: now,
        voteFinalDeadline: computeProlongationDeadline(now),
      });
      return updated ?? (await sujetRepo.findSujetById(sujet.id)) ?? sujet;
    }

    const { pour, contre, abstention, participantCount } = sealed.seal;
    const decided = decideVoteFinalOutcome({ activeMemberCount, pour, contre, abstention, alreadyProlonged });
    // Vote deja scelle par un appel precedent (arret avant la mise a jour du sujet) puis membres actifs changes : une egalite ne peut
    // plus etre prolongee, elle est definitive.
    const outcome: Exclude<typeof decided, { kind: "PROLONGER" }> =
      decided.kind === "PROLONGER" ? { kind: "REFUSE_AU_VOTE", motif: "EGALITE_PERSISTANTE" } : decided;
    const evolutionAvis = computeEvolutionFromCounts(sealed.seal);
    const participationRatio = activeMemberCount > 0 ? participantCount / activeMemberCount : 0;

    const compteRendu = await compteRenduRepo.findBySujetId(sujet.id);
    if (compteRendu) {
      await compteRenduRepo.setResultatVote(compteRendu.id, {
        verdict: outcome.kind,
        motif: outcome.motif,
        motifLabel: motifLabel(outcome.motif),
        pour,
        contre,
        abstention,
        activeMemberCount,
        participationRatio,
        quorumRatio: QUORUM_RATIO,
        prolonge: alreadyProlonged,
        evolutionAvis,
        closedAt: now.toISOString(),
      });
    }

    const updated = await sujetRepo.updateSujetStatusIfCurrent(sujet.id, ["VOTE_FINAL"], outcome.kind);
    return updated ?? (await sujetRepo.findSujetById(sujet.id)) ?? sujet;
  }

  async function requireActiveMemberForSujet(sujetId: string, requestingUserId: string, now: Date) {
    const sujet = await sujetRepo.findSujetById(sujetId);
    if (!sujet) return fail<VoteFinalError>("NOT_FOUND", "Sujet introuvable.");
    const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
    if (!isActiveMember(membership)) {
      return fail<VoteFinalError>("FORBIDDEN", "Seul un membre actif du groupe peut participer au vote final.");
    }
    return ok({ sujet, membership });
  }

  async function buildParticipation(sujet: Sujet, requestingUserId: string): Promise<VoteFinalParticipation> {
    const [participantCount, activeMemberCount, own] = await Promise.all([
      voteFinalRepo.countParticipants(sujet.id),
      sujetRepo.countActiveMembers(sujet.groupId),
      // Le choix de la personne n'est lisible que tant que le vote est ouvert (enveloppe) : apres le scellement, plus aucun lien.
      voteFinalRepo.findOwnVote(sujet.id, requestingUserId),
    ]);
    return {
      participantCount,
      ownVote: own?.valeur ?? null,
      activeMemberCount,
      warnLowParticipation: shouldWarnLowParticipation(activeMemberCount),
    };
  }

  /**
   * Garde commune (tranche 14) : tant que des votes de l'ancienne table ne sont pas convertis pour ce sujet, ou qu'une enveloppe est illisible,
   * RIEN n'est lu ni écrit (jamais de scellement « à vide ») ; la personne reçoit une réponse 503 explicite et réessaie.
   */
  async function guarded<T>(sujetId: string, run: () => Promise<Result<T, VoteFinalError>>): Promise<Result<T, VoteFinalError>> {
    if (await voteFinalRepo.conversionPending(sujetId)) {
      return fail("CONVERSION_PENDING", "Le vote de ce sujet est en cours de mise à niveau. Réessayez dans quelques minutes.");
    }
    try {
      return await run();
    } catch (err: unknown) {
      if (err instanceof VoteConversionPendingError) {
        return fail("CONVERSION_PENDING", "Le vote de ce sujet est en cours de mise à niveau. Réessayez dans quelques minutes.");
      }
      if (err instanceof VoteSealingBlockedError) {
        // Journal sans identifiant de personne ; le scellement reprend tout seul dès que la cause (clé, enveloppe) disparaît.
        // eslint-disable-next-line no-console
        console.error(`[vote-final] scellement en attente (enveloppe illisible) pour le sujet ${err.sujetId}`);
        return fail("SEALING_PENDING", "Le dépouillement de ce vote est en attente. Réessayez dans quelques minutes.");
      }
      throw err;
    }
  }

  const impl: Omit<VoteFinalService, "sweepDue"> = {
    async castVote({ sujetId, requestingUserId, valeur, commentaire, now }) {
      const found = await requireActiveMemberForSujet(sujetId, requestingUserId, now);
      if (!found.ok) return found;
      if (isSujetReadOnly(found.value.sujet)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
      const resolved = await resolveVoteFinalLazyTransition(found.value.sujet, now);
      if (resolved.status !== "VOTE_FINAL") {
        return fail("NOT_OPEN", "Le vote final n'est pas (ou plus) ouvert pour ce sujet.");
      }
      const trimmed = commentaire?.trim() || null;
      if (trimmed && trimmed.length > COMMENT_MAX_LENGTH) {
        return fail("INVALID_INPUT", `Le commentaire ne doit pas dépasser ${COMMENT_MAX_LENGTH} caractères.`);
      }
      if (trimmed && !voteChoiceFits({ valeur, commentaire: trimmed })) {
        return fail("INVALID_INPUT", `Le commentaire est trop long une fois encodé (${COMMENT_MAX_LENGTH} caractères au plus).`);
      }
      try {
        const saved = await voteFinalRepo.castVote({ sujetId, userId: requestingUserId, valeur, commentaire: trimmed, now });
        // Scelle entre-temps (cloture concurrente) : le vote n'est plus ouvert.
        if (saved === "SEALED") return fail("NOT_OPEN", "Le vote final n'est pas (ou plus) ouvert pour ce sujet.");
      } catch (err: unknown) {
        if (err instanceof ProjectClosedError) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
        throw err;
      }
      await homeInvalidator?.invalidate({ groupId: resolved.groupId, onlyUserIds: [requestingUserId] });
      return ok(await buildParticipation(resolved, requestingUserId));
    },

    async getParticipation({ sujetId, requestingUserId, now }) {
      const found = await requireActiveMemberForSujet(sujetId, requestingUserId, now);
      if (!found.ok) return found;
      const resolved = await resolveVoteFinalLazyTransition(found.value.sujet, now);
      return ok(await buildParticipation(resolved, requestingUserId));
    },

    async getResults({ sujetId, requestingUserId, now }) {
      const found = await requireActiveMemberForSujet(sujetId, requestingUserId, now);
      if (!found.ok) return found;
      const resolved = await resolveVoteFinalLazyTransition(found.value.sujet, now);
      const participation = await buildParticipation(resolved, requestingUserId);

      // R-80/81 : résultats cachés tant que le vote est ouvert, seule la participation est visible.
      if (resolved.status === "VOTE_FINAL") {
        return ok({
          ...participation,
          revealed: false,
          verdict: null,
          motif: null,
          motifLabel: null,
          tally: null,
          quorumRatio: null,
          participationRatio: null,
          prolonge: resolved.voteFinalProlongeAt !== null,
          evolutionAvis: null,
          commentsByReponse: null,
        });
      }

      const compteRendu = await compteRenduRepo.findBySujetId(sujetId);
      const resultatVote = compteRendu?.contenuOrigine.resultatVote ?? null;
      const votes = await voteFinalRepo.listBallots(sujetId);

      const groupFor = (valeur: VoteFinalValeur): VoteFinalCommentGroup => {
        const inGroup = votes.filter((v) => v.valeur === valeur);
        if (inGroup.length < MIN_DETAIL_THRESHOLD) {
          return { count: inGroup.length, comments: null };
        }
        const withComments = inGroup.filter((v) => v.commentaire !== null || v.commentaireMasqueAt !== null);
        const sorted = sortByStableHash(withComments);
        return {
          count: inGroup.length,
          comments: sorted.map((v) => ({
            id: v.id,
            text: v.commentaireMasqueAt ? "Commentaire masqué par un administrateur." : (v.commentaire ?? ""),
            masked: v.commentaireMasqueAt !== null,
          })),
        };
      };

      const tally = resultatVote ? { pour: resultatVote.pour, contre: resultatVote.contre, abstention: resultatVote.abstention } : null;

      return ok({
        ...participation,
        revealed: true,
        verdict: resultatVote?.verdict ?? null,
        motif: resultatVote?.motif ?? null,
        motifLabel: resultatVote?.motifLabel ?? null,
        tally,
        quorumRatio: resultatVote?.quorumRatio ?? null,
        participationRatio: resultatVote?.participationRatio ?? null,
        prolonge: resultatVote?.prolonge ?? false,
        evolutionAvis: resultatVote?.evolutionAvis ?? null,
        commentsByReponse: { POUR: groupFor("POUR"), CONTRE: groupFor("CONTRE"), ABSTENTION: groupFor("ABSTENTION") },
      });
    },

    async maskComment({ voteId, requestingUserId, motif, now }) {
      const vote = await voteFinalRepo.findBallotById(voteId);
      if (!vote) return fail("NOT_FOUND", "Vote introuvable.");
      const sujet = await sujetRepo.findSujetById(vote.sujetId);
      if (!sujet) return fail("NOT_FOUND", "Sujet introuvable.");
      const membership = await groupRepo.findMembership(requestingUserId, sujet.groupId, now);
      // R-01/R-02 : garde "membre actif" même pour cette action réservée à l'administrateur.
      if (!isActiveAdministrator(membership)) {
        return fail("FORBIDDEN", "Seul un administrateur peut masquer un commentaire de vote.");
      }
      const trimmed = motif.trim();
      if (trimmed.length === 0) return fail("MOTIF_REQUIRED", "Le motif du masquage est obligatoire.");
      const updated = await voteFinalRepo.maskCommentIfNotAlready(voteId, { motif: trimmed, maskedByUserId: requestingUserId, now });
      if (!updated) return fail("ALREADY_MASKED", "Ce commentaire est déjà masqué.");
      return ok({ id: updated.id });
    },
  };

  return {
    castVote: (input) => guarded(input.sujetId, () => impl.castVote(input)),
    getParticipation: (input) => guarded(input.sujetId, () => impl.getParticipation(input)),
    getResults: (input) => guarded(input.sujetId, () => impl.getResults(input)),
    maskComment: (input) => impl.maskComment(input),

    async sweepDue({ now, limit = 50 }) {
      const due = await sujetRepo.listVoteFinalDue(now, limit);
      return sweepEach("vote-final", due, (sujet) => sujet.id, async (sujet) => {
        const result = await guarded(sujet.id, async () => ok(await resolveVoteFinalLazyTransition(sujet, now)));
        // Bloqué (503) : journalisé par guarded, repris au prochain passage ; clos : le sujet n'est plus au vote final.
        return result.ok && result.value.status !== "VOTE_FINAL";
      });
    },
  };
}
