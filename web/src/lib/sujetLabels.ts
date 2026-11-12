/** Libellés en français du statut du sujet (spec §8), partagés par les pages web. */
export const SUJET_STATUS_LABELS: Record<string, string> = {
  EN_ATTENTE_VALIDATION: "En attente de validation",
  PROPOSE: "Proposé",
  VOTE_INTERET: "Faut-il en discuter ?",
  DEBAT: "Débat",
  RELECTURE: "Relecture du compte rendu",
  VOTE_FINAL: "Vote final",
  VALIDE: "Validé",
  REFUSE_AU_VOTE: "Refusé au vote",
  REALISATION: "Réalisation",
  TERMINE: "Terminé",
  PAS_RETENU: "Pas retenu",
  REFUSE: "Refusé",
};

export const QUESTION_STATUS_LABELS: Record<string, string> = {
  OUVERTE: "En attente de réponse",
  REPONDUE: "Répondue",
  SANS_REPONSE: "Sans réponse",
};

export const PROBLEME_STATUS_LABELS: Record<string, string> = {
  OUVERT: "Ouvert",
  RESOLU: "Résolu",
  NON_RESOLU: "Non résolu",
};

export const PROBLEME_AVIS_LABELS: Record<string, string> = {
  OUI: "Oui",
  NON: "Non",
  JE_NE_SAIS_PAS: "Je ne sais pas",
};

/** R-670 : vocabulaire non technique côté UI — toujours « Choix à faire », jamais « Dilemme ». */
export const CHOIX_STATUS_LABELS: Record<string, string> = {
  DISCUSSION: "En discussion",
  VOTE: "Vote en cours",
  OPTION_RETENUE: "Option retenue",
  NON_DETERMINE: "Non déterminé",
};

/** Ordre et libellés d'affichage des sections du compte rendu (spec.md §Modèle de données, tableau §3 de compte-rendu.md). */
export const COMPTE_RENDU_SECTION_ORDER = [
  "leSujet",
  "voteInteret",
  "participation",
  "pointsAccord",
  "argumentsPour",
  "argumentsContre",
  "pointsDesaccord",
  "positionsMinoritaires",
  "questionsReponses",
  "problemesSolutions",
  "choixTranches",
  "propositionVote",
] as const;

/**
 * R-92/R-830 : sections verrouillées, jamais modifiables (note/retrait) —
 * miroir côté UI de `PROTECTED_SECTION_KEYS` dans compteRenduLifecycle.ts
 * (faits verrouillés + sections protégées, voir le commentaire là-bas).
 */
export const COMPTE_RENDU_PROTECTED_SECTIONS: readonly string[] = [
  "voteInteret",
  "participation",
  "pointsDesaccord",
  "positionsMinoritaires",
  "pointsAccord",
  "questionsReponses",
  "problemesSolutions",
  "choixTranches",
];

export const COMPTE_RENDU_NOTE_TYPE_LABELS: Record<string, string> = {
  INTRODUCTION: "Introduction",
  CONCLUSION: "Conclusion",
  NOTE: "Note",
};

export const COMPTE_RENDU_SIGNALEMENT_MOTIF_LABELS: Record<string, string> = {
  ERREUR: "Erreur",
  OUBLI: "Oubli",
  REFORMULATION: "Reformulation souhaitée",
  AUTRE: "Autre",
};

export const VOTE_FINAL_MOTIF_LABELS: Record<string, string> = {
  MAJORITE_POUR: "Majorité favorable au Pour",
  QUORUM_NON_ATTEINT: "Résultat non valable (quorum non atteint)",
  MAJORITE_CONTRE: "Majorité favorable au Contre",
  EGALITE_PERSISTANTE: "Sans conclusion (égalité persistante)",
};

export const TACHE_TYPE_LABELS: Record<string, string> = {
  SIMPLE: "Simple",
  LIEU: "Lieu",
  BENEVOLES: "Bénévoles",
};

export const TACHE_STATUT_LABELS: Record<string, string> = {
  A_FAIRE: "À faire",
  EN_COURS: "En cours",
  FAIT: "Fait",
};

export const RESPONSABLE_STATUT_LABELS: Record<string, string> = {
  PROPOSE: "En attente de réponse",
  ACCEPTE: "Accepté",
  REFUSE: "Refusé",
};

export const TACHE_LIEU_NIVEAU_LABELS: Record<string, string> = {
  PAYS: "Pays",
  REGION: "Région",
  DEPARTEMENT: "Département",
  VILLE: "Ville",
  ADRESSE: "Adresse",
};

export function formatDateFr(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}
