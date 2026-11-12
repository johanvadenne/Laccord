import type { SujetStatus } from "./types";

/**
 * Tranche 8 (R-325) : résumé d'un projet pour les cartes de la page du groupe
 * — trois groupes disjoints de sujets ; les propositions encore « en attente
 * de validation » n'y sont jamais comptées (R-350 : visibles de leur seul
 * auteur et des administrateurs/modérateurs, un compteur public les
 * révélerait).
 */
export interface ProjectResume {
  /** Proposé, vote d'intérêt, débat, relecture, vote final. */
  enCours: number;
  /** Validé, en réalisation, terminé. */
  valides: number;
  /** Refusé au vote, non retenu, refusé à la proposition. */
  refuses: number;
}

const EN_COURS: ReadonlySet<SujetStatus> = new Set(["PROPOSE", "VOTE_INTERET", "DEBAT", "RELECTURE", "VOTE_FINAL"]);
const VALIDES: ReadonlySet<SujetStatus> = new Set(["VALIDE", "REALISATION", "TERMINE"]);
const REFUSES: ReadonlySet<SujetStatus> = new Set(["REFUSE_AU_VOTE", "PAS_RETENU", "REFUSE"]);

export function emptyResume(): ProjectResume {
  return { enCours: 0, valides: 0, refuses: 0 };
}

export function addToResume(resume: ProjectResume, status: SujetStatus, count: number): void {
  if (EN_COURS.has(status)) resume.enCours += count;
  else if (VALIDES.has(status)) resume.valides += count;
  else if (REFUSES.has(status)) resume.refuses += count;
}
