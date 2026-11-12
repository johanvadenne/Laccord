import type { VoteFinalResultsResponse } from "@laccord/api/contract";

/**
 * Minimisation de la lecture du vote final avant de l'envoyer au navigateur (SECRET DU VOTE, R-80 à R-84) : la page ne reçoit que ce qu'elle
 * affiche. `ownVote` (le choix de la personne CONNECTÉE, dans SA session) n'existe qu'avant la clôture ; l'identifiant d'un commentaire n'existe
 * que pour l'administrateur (il sert à le masquer) ; aucune liste de personnes, aucun horodatage par personne, aucune valeur d'un autre.
 */
export type CommentCamp = "POUR" | "CONTRE" | "ABSTENTION";
export const COMMENT_CAMPS: readonly CommentCamp[] = ["POUR", "CONTRE", "ABSTENTION"];

export type VoteCommentView = { text: string; masked: boolean; id?: string };
export type VoteResultsView =
  | { revealed: false; participantCount: number; ownVote: "POUR" | "CONTRE" | "ABSTENTION" | null; warnLowParticipation: boolean }
  | {
      revealed: true;
      participantCount: number;
      activeMemberCount: number;
      verdict: "VALIDE" | "REFUSE_AU_VOTE" | null;
      motif: VoteFinalResultsResponse["motif"];
      motifLabel: string | null;
      prolonge: boolean;
      tally: { pour: number; contre: number; abstention: number } | null;
      participationRatio: number | null;
      quorumRatio: number | null;
      evolutionAvis: VoteFinalResultsResponse["evolutionAvis"];
      comments: Record<CommentCamp, { count: number; comments: VoteCommentView[] | null } | null> | null;
    };

export function minimizeResults(results: VoteFinalResultsResponse, isAdmin: boolean): VoteResultsView {
  if (!results.revealed) {
    return { revealed: false, participantCount: results.participantCount, ownVote: results.ownVote, warnLowParticipation: results.warnLowParticipation };
  }
  const source = results.commentsByReponse;
  const comments = source
    ? (Object.fromEntries(
        COMMENT_CAMPS.map((camp) => {
          const group = source[camp];
          if (!group) return [camp, null];
          return [
            camp,
            {
              count: group.count,
              comments: group.comments === null ? null : group.comments.map((c) => (isAdmin && !c.masked ? { text: c.text, masked: c.masked, id: c.id } : { text: c.text, masked: c.masked })),
            },
          ];
        }),
      ) as Record<CommentCamp, { count: number; comments: VoteCommentView[] | null } | null>)
    : null;
  return {
    revealed: true,
    participantCount: results.participantCount,
    activeMemberCount: results.activeMemberCount,
    verdict: results.verdict,
    motif: results.motif,
    motifLabel: results.motifLabel,
    prolonge: results.prolonge,
    tally: results.tally,
    participationRatio: results.participationRatio,
    quorumRatio: results.quorumRatio,
    evolutionAvis: results.evolutionAvis,
    comments,
  };
}

/** Le vote final passe par `POST` (corps) : un paramètre d'adresse ne doit JAMAIS porter une valeur de vote. Vrai si l'adresse en contient une. */
export function urlCarriesVote(url: URL): boolean {
  const values = new Set(["POUR", "CONTRE", "ABSTENTION"]);
  if ([...url.searchParams.entries()].some(([key, value]) => key === "valeur" || values.has(value.toUpperCase()) || values.has(key.toUpperCase()))) return true;
  return values.has(url.hash.replace(/^#/, "").toUpperCase());
}
