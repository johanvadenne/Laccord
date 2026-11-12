/** Rôles et statuts de membre (voir doc/specification-fonctionnelle-v1.md §3-4). */
export type MembershipRole = "ADMINISTRATEUR" | "MODERATEUR" | "MEMBRE";
export type MembershipStatus = "INVITE" | "EN_ATTENTE" | "ACTIF" | "SUSPENDU" | "PARTI";

export interface User {
  id: string;
  email: string;
  name: string | null;
  createdAt: Date;
  /** Tranche 15 (R-1335) : suppression du compte demandée (délai de 30 jours) ; `null` sinon. */
  deletionRequestedAt: Date | null;
  /** Tranche 15 : compte anonymisé en place (la ligne reste, les clés étrangères avec elle) ; `null` sinon. */
  deletedAt: Date | null;
}

export interface AuthRequestRecord {
  id: string;
  email: string;
  codeHash: string;
  linkTokenHash: string;
  expiresAt: Date;
  attempts: number;
  consumedAt: Date | null;
  invitationToken: string | null;
  createdAt: Date;
}

/** Tranche 5 (§14) : mode d'anonymat des contributions d'un groupe/sujet. */
export type AnonymatMode = "NOMINATIF" | "ANONYME" | "MIXTE";

export interface Group {
  id: string;
  name: string;
  type: string;
  anonymatMode: AnonymatMode;
  seuilMasquageAuto: number;
  /** Tranche 9 (R-1020) : les modérateurs peuvent aussi publier une annonce urgente. */
  moderateursPeuventPublierUrgent: boolean;
  /** Tranche 9 (R-1043) : confirmation de lecture proposée par défaut, par niveau d'annonce (colonnes à plat, comme en base). */
  annonceLectureInformation: boolean;
  annonceLectureImportant: boolean;
  annonceLectureUrgent: boolean;
  /** Tranche 9 (R-1030) : durée proposée (en jours) avant l'archivage automatique d'une annonce. */
  annonceDureeJours: number;
  /** Tranche 11 (§8) : durée proposée (en jours) d'un sondage rapide. */
  sondageDureeJours: number;
  /** Tranche 11 (R-1091) : seuil (en %) au-dessus duquel une réponse met fin au désaccord ; en dessous, passerelle vers le débat. */
  sondageSeuilDebatPct: number;
  /** Tranche 11 : nombre minimal de répondants pour publier les résultats d'un sondage ANONYME (3 à 50, défaut 5). */
  sondageSeuilAnonyme: number;
  /** Tranche 15 (R-1242) : nom et prénom exigés ; le nom par groupe n'est alors pas autorisé. */
  nomPrenomExiges: boolean;
  /** Tranche 15 (R-1725) : carte « Prochaines étapes » fermée par un administrateur. */
  etapesFermeesAt: Date | null;
  createdAt: Date;
}

export interface Membership {
  id: string;
  userId: string;
  groupId: string;
  role: MembershipRole;
  status: MembershipStatus;
  /** Tranche 5 (R-1257) : distingue une exclusion (sanction) d'un départ volontaire. */
  exclu: boolean;
  /** Tranche 8 : demande d'adhésion refusée par un administrateur (statut PARTI, `exclu` faux). */
  refuseAt: Date | null;
  /** Tranche 8 : le demandeur a vu le message de refus ; le bloc disparaît de son accueil. */
  refusVuAt: Date | null;
  /** Tranche 15 (R-1301) : nom choisi dans ce groupe (prioritaire sur le nom principal), `null` = nom principal. */
  displayName: string | null;
  createdAt: Date;
}

export interface Invitation {
  id: string;
  groupId: string;
  token: string;
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdByUserId: string;
  createdAt: Date;
}

// ---------------------------------------------------------------------------
// Slice 2a : Projet, cycle de vie du Sujet (jusqu'à Débat), Argument, Question.
// ---------------------------------------------------------------------------

export type SujetStatus =
  | "EN_ATTENTE_VALIDATION"
  | "PROPOSE"
  | "VOTE_INTERET"
  | "DEBAT"
  | "RELECTURE"
  | "VOTE_FINAL"
  | "VALIDE"
  | "REFUSE_AU_VOTE"
  | "REALISATION"
  | "TERMINE"
  | "PAS_RETENU"
  | "REFUSE";

export type AvisValeur = "POUR" | "CONTRE" | "SANS_AVIS";
export type VoteInteretValeur = "OUI" | "NON";
export type ArgumentOrientation = "POUR" | "CONTRE";
export type ArgumentReactionType = "D_ACCORD" | "PAS_D_ACCORD";
/** R-640 (corrigé) : camp figé au moment de la réaction, voir ArgumentReaction.camp. */
export type ArgumentReactionCamp = "POUR" | "CONTRE";
export type QuestionStatus = "OUVERTE" | "REPONDUE" | "SANS_REPONSE";

/** Tranche 8 (R-320 à R-322) : un projet clos est en lecture seule. */
export type ProjectStatus = "EN_COURS" | "CLOS";

export interface Project {
  id: string;
  groupId: string;
  name: string;
  pourquoi: string | null;
  quoi: string | null;
  qui: string | null;
  quand: string | null;
  createdByUserId: string;
  /** Tranche 8 : invariant `closedAt !== null` si et seulement si `status === "CLOS"`. */
  status: ProjectStatus;
  closedAt: Date | null;
  closedByUserId: string | null;
  createdAt: Date;
}

/** Tranche 8 : groupe épinglé par un utilisateur (R-220), `position` 0 = en haut. */
export interface GroupPin {
  id: string;
  userId: string;
  groupId: string;
  position: number;
  createdAt: Date;
}

export interface Sujet {
  id: string;
  projectId: string;
  groupId: string;
  title: string;
  description: string;
  authorUserId: string;
  status: SujetStatus;
  voteInteretOuvertAt: Date | null;
  voteInteretDeadlineAt: Date | null;
  debatOuvertAt: Date | null;
  debatDeadlineAt: Date | null;
  refusMotif: string | null;
  // Slice 4 : relecture du compte rendu, vote final, réalisation.
  relectureDeadline: Date | null;
  voteFinalOuvertAt: Date | null;
  voteFinalDeadline: Date | null;
  voteFinalProlongeAt: Date | null;
  /** Tranche 5 (§14) : hérité de Group.anonymatMode, modifiable jusqu'à VOTE_INTERET/DEBAT puis verrouillé. */
  anonymatMode: AnonymatMode | null;
  /**
   * Tranche 8 (R-320) : date de clôture du projet du sujet, `null` si le projet
   * est en cours. Champ dérivé, renseigné par `SujetRepository` (jamais stocké
   * sur le sujet) pour que chaque service d'écriture dispose, via le sujet
   * qu'il charge déjà, du moyen de refuser une écriture sur un projet clos
   * (voir `permissions.isSujetReadOnly`).
   */
  projectClosedAt: Date | null;
  createdAt: Date;
}

export interface SujetAvis {
  id: string;
  sujetId: string;
  userId: string;
  valeur: AvisValeur;
  firstGivenAt: Date;
  updatedAt: Date;
}

export interface VoteInteret {
  id: string;
  sujetId: string;
  userId: string;
  valeur: VoteInteretValeur;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Tranche 5 (§14/§15) : champs partagés par les 4 contenus "racine" d'un
 * débat (Argument, Question, Probleme, Choix) pour l'anonymat et le
 * masquage suite à signalement. `estAnonyme` est ignoré si
 * `Sujet.anonymatMode = NOMINATIF`, forcé à `true` si `ANONYME`, respecté
 * si `MIXTE` (voir moderationService.ts/argumentService.ts).
 */
export interface ModerableContentFields {
  estAnonyme: boolean;
  masqueAt: Date | null;
  masqueMotif: string | null;
  masqueAutomatique: boolean;
  masqueByUserId: string | null;
}

export interface ArgumentContribution extends ModerableContentFields {
  id: string;
  sujetId: string;
  authorUserId: string;
  orientation: ArgumentOrientation;
  text: string | null;
  detail: string | null;
  linkedFromArgumentId: string | null;
  withdrawnAt: Date | null;
  withdrawnTextCleared: boolean;
  createdAt: Date;
}

export interface ArgumentReaction {
  id: string;
  argumentId: string;
  userId: string;
  type: ArgumentReactionType;
  /** R-640 (corrigé) : camp Pour/Contre du réacteur figé à la création de la réaction (null si "Sans avis"/aucun avis alors). */
  camp: ArgumentReactionCamp | null;
  createdAt: Date;
}

export interface ArgumentReply {
  id: string;
  argumentId: string;
  authorUserId: string;
  text: string;
  createdAt: Date;
}

export interface Question extends ModerableContentFields {
  id: string;
  sujetId: string;
  authorUserId: string;
  title: string;
  detail: string | null;
  status: QuestionStatus;
  retainedResponseId: string | null;
  closedAt: Date | null;
  closedByUserId: string | null;
  closureComment: string | null;
  createdAt: Date;
}

export interface QuestionInterest {
  id: string;
  questionId: string;
  userId: string;
  createdAt: Date;
}

export interface QuestionResponse {
  id: string;
  questionId: string;
  authorUserId: string;
  text: string;
  createdAt: Date;
}

export interface QuestionResponseSupport {
  id: string;
  responseId: string;
  userId: string;
  createdAt: Date;
}

// ---------------------------------------------------------------------------
// Slice 3 : Problème à résoudre, Choix à faire, Points d'accord.
// ---------------------------------------------------------------------------

export type ProblemeStatus = "OUVERT" | "RESOLU" | "NON_RESOLU";
export type ProblemeAvisValeur = "OUI" | "NON" | "JE_NE_SAIS_PAS";
export type ChoixStatus = "DISCUSSION" | "VOTE" | "OPTION_RETENUE" | "NON_DETERMINE";
export type ChoixAvantageInconvenientType = "AVANTAGE" | "INCONVENIENT";
export type ChoixReactionType = "D_ACCORD" | "PAS_D_ACCORD";
export type PointAccordStatut = "EN_COURS" | "VALIDE";

export interface Probleme extends ModerableContentFields {
  id: string;
  sujetId: string;
  authorUserId: string;
  title: string;
  detail: string | null;
  status: ProblemeStatus;
  retainedSolutionId: string | null;
  closedAt: Date | null;
  closedByUserId: string | null;
  closureComment: string | null;
  createdAt: Date;
}

export interface ProblemeAvis {
  id: string;
  problemeId: string;
  userId: string;
  valeur: ProblemeAvisValeur;
  firstGivenAt: Date;
  updatedAt: Date;
}

export interface Solution {
  id: string;
  problemeId: string;
  authorUserId: string;
  title: string;
  detail: string | null;
  parentSolutionId: string | null;
  createdAt: Date;
}

export interface SolutionSupport {
  id: string;
  solutionId: string;
  userId: string;
  createdAt: Date;
}

export interface SolutionReply {
  id: string;
  solutionId: string;
  authorUserId: string;
  text: string;
  createdAt: Date;
}

export interface Choix extends ModerableContentFields {
  id: string;
  sujetId: string;
  authorUserId: string;
  title: string;
  detail: string | null;
  status: ChoixStatus;
  voteDebutAt: Date;
  voteDeadlineAt: Date | null;
  retainedOptionId: string | null;
  closedAt: Date | null;
  createdAt: Date;
}

export interface ChoixOption {
  id: string;
  choixId: string;
  label: string;
  ordre: number;
  createdAt: Date;
}

export interface ChoixAvantageInconvenient {
  id: string;
  choixOptionId: string;
  authorUserId: string;
  type: ChoixAvantageInconvenientType;
  text: string;
  createdAt: Date;
}

export interface ChoixAvantageInconvenientReaction {
  id: string;
  itemId: string;
  userId: string;
  type: ChoixReactionType;
  createdAt: Date;
}

export interface ChoixAvisRapide {
  id: string;
  choixId: string;
  userId: string;
  optionId: string | null;
  jeNeSaisPas: boolean;
  firstGivenAt: Date;
  updatedAt: Date;
}

export interface ChoixVote {
  id: string;
  choixId: string;
  userId: string;
  lesDeuxConvient: boolean;
  aucuneConvient: boolean;
  optionIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface PointAccord {
  id: string;
  argumentId: string;
  statut: PointAccordStatut;
  validatedAt: Date | null;
  validatedByUserId: string | null;
  snapshotPourDAccord: number | null;
  snapshotPourPasDAccord: number | null;
  snapshotContreDAccord: number | null;
  snapshotContrePasDAccord: number | null;
  createdAt: Date;
}

// ---------------------------------------------------------------------------
// Slice 4 : Relecture, compte rendu, vote final, réalisation.
// ---------------------------------------------------------------------------

export type CompteRenduStatut = "BROUILLON" | "EN_RELECTURE" | "APPROUVE";
export type CompteRenduNoteType = "INTRODUCTION" | "CONCLUSION" | "NOTE";
export type CompteRenduSignalementMotif = "ERREUR" | "OUBLI" | "REFORMULATION" | "AUTRE";
export type CompteRenduSignalementReponseStatut = "EN_ATTENTE" | "CORRIGE" | "NON_CORRIGE";

/**
 * Sections adressables d'un compte rendu (gan-harness/spec.md §Modèle de
 * données). `enBref` n'en fait pas partie : c'est un résumé synthétique
 * reconstruit, jamais une liste de lignes qu'on pourrait retirer une à une.
 */
export const COMPTE_RENDU_SECTION_KEYS = [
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
export type CompteRenduSectionKey = (typeof COMPTE_RENDU_SECTION_KEYS)[number];

export interface CompteRenduLigne {
  cle: string;
  texte: string;
  meta?: Record<string, unknown>;
}

export interface CompteRenduSection {
  titre: string;
  lignes: CompteRenduLigne[];
}

export type CompteRenduResultatVoteMotif =
  | "MAJORITE_POUR"
  | "QUORUM_NON_ATTEINT"
  | "MAJORITE_CONTRE"
  | "EGALITE_PERSISTANTE";

export interface CompteRenduResultatVote {
  verdict: "VALIDE" | "REFUSE_AU_VOTE";
  motif: CompteRenduResultatVoteMotif;
  motifLabel: string;
  pour: number;
  contre: number;
  abstention: number;
  activeMemberCount: number;
  participationRatio: number;
  quorumRatio: number;
  prolonge: boolean;
  evolutionAvis: { eligible: boolean; avantPourRatio: number | null; apresPourRatio: number | null; qualifiedCount: number };
  closedAt: string;
}

/** Vue figée du débat (gan-harness/spec.md §Modèle de données, R-800/801). */
export interface CompteRenduContenu {
  enBref: string[];
  sections: Record<CompteRenduSectionKey, CompteRenduSection>;
  resultatVote: CompteRenduResultatVote | null;
}

export interface CompteRendu {
  id: string;
  sujetId: string;
  statut: CompteRenduStatut;
  contenuOrigine: CompteRenduContenu;
  contenuActuel: CompteRenduContenu;
  relectureDeadline: Date | null;
  approuveAt: Date | null;
  approuveByUserId: string | null;
  createdAt: Date;
}

export interface CompteRenduNote {
  id: string;
  compteRenduId: string;
  type: CompteRenduNoteType;
  text: string;
  authorUserId: string;
  createdAt: Date;
}

export interface CompteRenduRetrait {
  id: string;
  compteRenduId: string;
  sectionCle: string;
  ligneCle: string;
  retireByUserId: string;
  retireAt: Date;
  createdAt: Date;
}

export interface CompteRenduSignalement {
  id: string;
  compteRenduId: string;
  sectionCle: string;
  authorUserId: string;
  motif: CompteRenduSignalementMotif;
  commentaire: string;
  reponseAdmin: string | null;
  reponseStatut: CompteRenduSignalementReponseStatut;
  repondByUserId: string | null;
  createdAt: Date;
}

export type VoteFinalValeur = "POUR" | "CONTRE" | "ABSTENTION";

/** Bulletin SCELLE du vote final (tranche 14) : aucune cle vers la personne, aucun horodatage de saisie. */
export interface VoteFinalBallot {
  id: string;
  sujetId: string;
  valeur: VoteFinalValeur;
  commentaire: string | null;
  commentaireMasqueAt: Date | null;
  commentaireMasqueMotif: string | null;
  commentaireMasqueByUserId: string | null;
}

/** Sceau du vote final : agregats poses a la cloture (aucun lien personne - valeur). */
export interface VoteFinalSeal {
  sujetId: string;
  sealedAt: Date;
  participantCount: number;
  pour: number;
  contre: number;
  abstention: number;
  /** Evolution des avis : personnes ayant donne un avis initial ET vote, et parmi elles les « Pour » avant / apres. */
  qualifiedCount: number;
  avantPourCount: number;
  apresPourCount: number;
}

export type ResponsableStatut = "PROPOSE" | "ACCEPTE" | "REFUSE";

export interface Responsable {
  id: string;
  sujetId: string;
  userId: string;
  statut: ResponsableStatut;
  proposedByUserId: string;
  createdAt: Date;
  respondedAt: Date | null;
}

export type TacheType = "SIMPLE" | "LIEU" | "BENEVOLES";
export type TacheStatut = "A_FAIRE" | "EN_COURS" | "FAIT";
export type TacheAideStatut = "PROPOSE" | "ACCEPTE" | "DECLINE";
export type TacheLieuNiveau = "PAYS" | "REGION" | "DEPARTEMENT" | "VILLE" | "ADRESSE";

export interface Tache {
  id: string;
  sujetId: string;
  titre: string;
  type: TacheType;
  description: string | null;
  statut: TacheStatut;
  echeance: Date | null;
  chercheDeLAide: boolean;
  createdByUserId: string;
  createdAt: Date;
}

export interface TacheResponsable {
  id: string;
  tacheId: string;
  userId: string;
  estCoResponsable: boolean;
  createdAt: Date;
}

export interface TacheAide {
  id: string;
  tacheId: string;
  userId: string;
  statut: TacheAideStatut;
  createdAt: Date;
  respondedAt: Date | null;
}

export interface TacheLieu {
  id: string;
  tacheId: string;
  niveau: TacheLieuNiveau;
  lieuTexte: string;
  nomLieu: string | null;
  precisions: string | null;
}

export interface TacheBenevolesCreneau {
  id: string;
  tacheId: string;
  debut: Date;
  fin: Date;
  placesDisponibles: number;
}

export interface TacheBenevolesInscription {
  id: string;
  creneauId: string;
  userId: string;
  quantite: number;
  createdAt: Date;
}

export interface TacheNouvelle {
  id: string;
  tacheId: string;
  authorUserId: string;
  texte: string;
  createdAt: Date;
}

// ---------------------------------------------------------------------------
// Slice 5 : Modération et anonymat.
// ---------------------------------------------------------------------------

/** Pseudonyme stable (« Membre N ») d'un utilisateur sur un Sujet donné (R-120). */
export interface SujetPseudonyme {
  id: string;
  sujetId: string;
  userId: string;
  numero: number;
  createdAt: Date;
}

/** Les 4 contenus "racine" d'un débat qui peuvent être signalés/anonymisés (hors périmètre : sous-entités). */
export type SignalementContentType = "ARGUMENT" | "QUESTION" | "PROBLEME" | "CHOIX";
export type SignalementMotif = "INSULTE" | "HORS_SUJET" | "INFO_FAUSSE" | "DONNEES_PERSO" | "AUTRE";
export type SignalementStatut = "EN_ATTENTE" | "TRAITE";
export type SignalementAction = "MASQUE" | "RETABLI" | "IGNORE";

export interface Signalement {
  id: string;
  contentType: SignalementContentType;
  contentId: string;
  /** Dénormalisé depuis le sujet du contenu signalé, pour lister les signalements d'un groupe sans remonter par le contenu. */
  groupId: string;
  reporterUserId: string;
  motif: SignalementMotif;
  commentaire: string | null;
  createdAt: Date;
  statut: SignalementStatut;
  traiteAt: Date | null;
  traiteByUserId: string | null;
  actionPrise: SignalementAction | null;
  /** Résolution Q-01 (gan-harness/spec.md) : révélation ponctuelle, journalisée, jamais une bascule publique. */
  identiteReveleeAt: Date | null;
  identiteReveleeByUserId: string | null;
}

export type SanctionNiveau = "AVERTISSEMENT" | "RESTRICTION" | "SUSPENSION" | "EXCLUSION";
export type ContestationStatut = "AUCUNE" | "EN_ATTENTE" | "MAINTENUE" | "REDUITE" | "ANNULEE";

export interface Sanction {
  id: string;
  groupId: string;
  userId: string;
  niveau: SanctionNiveau;
  motif: string;
  /** Restriction/Suspension uniquement ; null pour Avertissement/Exclusion. */
  dureeJours: number | null;
  /** Portée d'une Restriction (R-696 : seule la restriction par sujet est implémentée). */
  sujetId: string | null;
  expireAt: Date | null;
  appliedByUserId: string;
  createdAt: Date;
  contestationCommentaire: string | null;
  contestationStatut: ContestationStatut;
  contestationAt: Date | null;
  contestationExamineByUserId: string | null;
  contestationReponse: string | null;
}

export type ModerationJournalType =
  | "SIGNALEMENT_TRAITE"
  | "SANCTION_APPLIQUEE"
  | "CONTESTATION_EXAMINEE"
  | "IDENTITE_REVELEE"
  | "PARAMETRE_MODIFIE"
  /** Itération 002 : tentative de ré-adhésion (QR/lien) par un membre déjà exclu (R-1257), refusée explicitement. */
  | "REJOINDRE_EXCLU_REFUSE"
  /** Tranche 9 : annonce programmée retirée par le système, son auteur n'ayant plus le droit de la publier à l'heure dite. */
  | "ANNONCE_RETIREE_SYSTEME"
  /** Tranche 9 : publication (ou programmation) d'une annonce Urgent, envoyée à tous même hors préférences. */
  | "ANNONCE_URGENTE_PUBLIEE"
  /** Tranche 10 : réponse (ou place en liste d'attente) retirée par l'organisateur ou un modérateur. */
  | "EVENEMENT_REPONSE_RETIREE"
  /** Tranche 12 : lien public en lecture seule (création, désactivation, expiration) et invitations extérieures (jamais le jeton ni l'adresse). */
  | "LIEN_PUBLIC_CREE"
  | "LIEN_PUBLIC_DESACTIVE"
  | "LIEN_PUBLIC_EXPIRE"
  | "INVITATION_EXTERIEURE_ENVOYEE"
  | "INVITATION_EXTERIEURE_REVOQUEE"
  /** Tranche 15 : administrateur désigné automatiquement après la suppression d'un compte. */
  | "ADMINISTRATEUR_DESIGNE_AUTO"
  /** Tranche 17 : rôle d'un membre changé par un administrateur, ou administration transférée. */
  | "ROLE_MODIFIE";

export interface ModerationJournalEntry {
  id: string;
  groupId: string;
  type: ModerationJournalType;
  authorUserId: string;
  resumeJson: Record<string, unknown>;
  createdAt: Date;
}

// ---------------------------------------------------------------------------
// Slice 6 : Notifications et temps réel (SSE).
// ---------------------------------------------------------------------------

/** Sous-ensemble représentatif du catalogue câblé dans cette tranche (voir gan-harness/spec.md). */
export type NotificationType =
  | "REPONSE_CONTRIBUTION"
  | "VOTE_FINAL_OUVERT"
  | "RESULTATS_DISPONIBLES"
  | "COMPTE_RENDU_A_RELIRE"
  | "DESIGNATION_RESPONSABLE"
  | "AIDE_PROPOSEE"
  | "NOUVELLE_DEMANDE_ADHESION"
  | "ADHESION_DECISION"
  | "SANCTION_APPLIQUEE"
  | "CONTENU_MASQUE"
  | "ANNONCE_PUBLIEE"
  | "EVENEMENT_PUBLIE"
  | "EVENEMENT_MODIFIE"
  | "EVENEMENT_ANNULE"
  | "EVENEMENT_RAPPEL"
  | "EVENEMENT_PLACE_LIBEREE"
  | "EVENEMENT_PROPOSE"
  | "EVENEMENT_DECISION"
  | "SONDAGE_PUBLIE"
  | "SONDAGE_RAPPEL"
  | "SONDAGE_RESULTATS"
  /** Tranche 12 : une personne invitée extérieure a répondu (aucune adresse, aucun contenu de réponse). */
  | "REPONSE_INVITE_EXTERIEUR"
  /** Tranche 15 : une responsabilité de tâche est retirée (compte supprimé) ; les organisateurs sont prévenus. */
  | "RESPONSABILITE_LIBEREE";

export type NotificationCanalEmail = "TOUTES" | "IMPORTANTES" | "AUCUNE";
export type GroupNotificationMode = "DEFAUT" | "IMPORTANTES" | "AUCUNE";

export interface Notification {
  id: string;
  userId: string;
  groupId: string;
  sujetId: string | null;
  type: NotificationType;
  titre: string;
  lienUrl: string;
  important: boolean;
  groupedCount: number;
  createdAt: Date;
  updatedAt: Date;
  luAt: Date | null;
  emailEnvoyeAt: Date | null;
  /** Clé de déduplication des notifications d'annonce (une seule par personne et par annonce). */
  announcementId: string | null;
  /** Tranche 10 : clé de déduplication générique par objet source (une seule notification par personne et par clé). */
  dedupKey: string | null;
}

export interface NotificationPreference {
  userId: string;
  canalEmail: NotificationCanalEmail;
  createdAt: Date;
  updatedAt: Date;
}

export interface GroupNotificationPreference {
  id: string;
  userId: string;
  groupId: string;
  mode: GroupNotificationMode;
  createdAt: Date;
  updatedAt: Date;
}

// ---------------------------------------------------------------------------
// Slice 9 : annonces et bloc « À la une ».
// ---------------------------------------------------------------------------

export type AnnouncementLevel = "INFORMATION" | "IMPORTANT" | "URGENT";

/** Statut DÉRIVÉ à la lecture avec l'horloge injectée (jamais stocké). */
export type AnnouncementStatus = "PROGRAMMEE" | "EN_COURS" | "ARCHIVEE" | "RETIREE";

export interface Announcement {
  id: string;
  groupId: string;
  /** Rattachement : `null` = tout le groupe. */
  projectId: string | null;
  createdByUserId: string;
  titre: string;
  texte: string;
  niveau: AnnouncementLevel;
  epingleeAt: Date | null;
  /** Publication immédiate = l'instant de création ; future = programmée. */
  publishAt: Date;
  endsAt: Date | null;
  readConfirmationRequired: boolean;
  retireeAt: Date | null;
  retireeParUserId: string | null;
  /** Posé UNE fois, APRÈS l'émission des notifications (fin de la diffusion). */
  notifiedAt: Date | null;
  /** Revendication de la diffusion (atomique) ; expire pour permettre la reprise après un crash. */
  notifyClaimedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

// ---------------------------------------------------------------------------
// Slice 10 : événements et agenda.
// ---------------------------------------------------------------------------

export type EventCategory = "FETE" | "REUNION" | "CHANTIER" | "SORTIE" | "AUTRE";
/** Statut STOCKÉ. Le statut affiché (à venir, en cours, terminé...) est dérivé avec l'horloge injectée. */
export type EventStoredStatus = "PROPOSE" | "PUBLIE" | "REFUSE" | "ANNULE";
export type EventDisplayStatus = "A_VENIR" | "EN_COURS" | "TERMINE" | "ANNULE" | "EN_ATTENTE_VALIDATION" | "REFUSE";
export type EventParticipantsVisibility = "LISTE" | "NOMBRE";
export type EventResponseKind = "VIENT" | "PEUT_ETRE" | "NE_VIENT_PAS" | "EN_ATTENTE";
export type EventNoticeKind = "PROPOSE" | "PUBLIE" | "MODIFIE" | "ANNULE" | "REFUSE";

/** Détail d'un avis à diffuser (stocké en JSON avec l'événement). */
export interface EventNoticeDetail {
  /** Changements affichables (« Nouvelle heure : 10 h »), pour un avis MODIFIE. */
  changes?: string[];
  /** Publication issue de la validation d'une proposition : l'auteur reçoit aussi la décision. */
  fromProposal?: boolean;
  /** Qui a fait le changement : il n'est jamais notifié de sa propre action. */
  actorUserId?: string;
  /**
   * Avis MODIFIE : état (début, fin, lieu) au moment du DERNIER avis diffusé. Les changements d'un avis fusionné sont
   * recalculés contre cette base : deux modifications rapprochées gardent leurs deux détails, et un retour à l'état initial
   * n'envoie rien.
   */
  baseline?: { startsAt: string; endsAt: string | null; lieu: string | null };
}

export interface CalendarEvent {
  id: string;
  groupId: string;
  projectId: string | null;
  organizerUserId: string;
  createdByUserId: string;
  titre: string;
  description: string | null;
  categorie: EventCategory;
  startsAt: Date;
  endsAt: Date | null;
  lieu: string | null;
  inscriptionActive: boolean;
  /** `null` = places illimitées. */
  placesMax: number | null;
  repondreAvant: Date | null;
  listeAttenteActive: boolean;
  visibiliteParticipants: EventParticipantsVisibility;
  status: EventStoredStatus;
  motifRefus: string | null;
  motifAnnulation: string | null;
  annuleAt: Date | null;
  /** Incrémentée à chaque changement à notifier ; `noticedRevision` est la dernière dont la diffusion est terminée. */
  noticeRevision: number;
  noticedRevision: number;
  noticeKind: EventNoticeKind;
  noticeDetail: EventNoticeDetail | null;
  noticeClaimedAt: Date | null;
  /** Révision du contenu visible (titre, description, catégorie, dates, lieu, annulation) : SEQUENCE du .ics. */
  contentRevision: number;
  /** Personnes maximum par réponse (5 par défaut ; réglable par l'organisateur jusqu'à placesMax). */
  personnesMax: number;
  /** Avis de modification regroupés : aucune diffusion avant cet instant (fenêtre de calme). */
  noticeDueAt: Date | null;
  /** Échecs de diffusion de la révision courante. */
  noticeAttempts: number;
  /** Fenêtre horaire du plafond d'avis de modification notifiés. */
  noticeBudgetSince: Date | null;
  noticeBudgetCount: number;
  /** Instant du rappel de la veille (`null` : aucun) et fin de son envoi. */
  rappelAt: Date | null;
  rappelEnvoyeAt: Date | null;
  rappelClaimedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CalendarEventResponse {
  id: string;
  eventId: string;
  userId: string;
  reponse: EventResponseKind;
  personnes: number;
  /** Date de la réponse : ordonne la liste d'attente (FIFO). */
  respondedAt: Date;
  promuAt: Date | null;
  promuNotifieAt: Date | null;
  /** Échecs de notification de la promotion. */
  promuAttempts: number;
}

// ---------------------------------------------------------------------------
// Slice 11 : sondages rapides (doc/annonces-evenements-sondages.md §5).
// ---------------------------------------------------------------------------

export type PollFormat = "CHOIX" | "DATES";
/** Réponse à une date. Une option de question à choix « cochée » est enregistrée avec la valeur OUI. */
export type PollAnswerValue = "OUI" | "SI_BESOIN" | "NON";
/** Statut DÉRIVÉ à la lecture avec l'horloge injectée (jamais stocké). */
export type PollStatus = "EN_COURS" | "TERMINE";

export interface PollOption {
  id: string;
  pollId: string;
  position: number;
  /** Question à choix : libellé. Sondage de dates : `null`. */
  label: string | null;
  /** Sondage de dates : début (et fin facultative) du créneau. */
  startsAt: Date | null;
  endsAt: Date | null;
}

export interface Poll {
  id: string;
  groupId: string;
  /** Rattachement : `null` = tout le groupe. */
  projectId: string | null;
  createdByUserId: string;
  question: string;
  format: PollFormat;
  /** Question à choix : plusieurs réponses possibles. Toujours faux pour un sondage de dates. */
  multiple: boolean;
  anonyme: boolean;
  /** Vrai : les résultats sont visibles dès qu'on a répondu ; faux : seulement à la fin. Toujours faux si le sondage est anonyme. */
  resultatsApresReponse: boolean;
  endsAt: Date;
  /** Clôture anticipée. */
  closedAt: Date | null;
  closedByUserId: string | null;
  /** Diffusion « sondage publié » : revendiquée puis marquée APRÈS l'émission. */
  publishClaimedAt: Date | null;
  publishNotifiedAt: Date | null;
  /** Rappel avant la clôture (24 h avant) : `null` = aucun. */
  reminderAt: Date | null;
  reminderClaimedAt: Date | null;
  reminderSentAt: Date | null;
  /** Diffusion des résultats à la clôture. */
  resultsClaimedAt: Date | null;
  resultsNotifiedAt: Date | null;
  /** Sondage anonyme : bulletins scellés (réécrits en une transaction à la clôture) ; `null` tant que non scellé. */
  sealedAt: Date | null;
  /** Membres ayant répondu, figé au scellement (sondage anonyme) ; `null` : scellé avant ce compteur. */
  sealedMemberCount: number | null;
  /** Seuil de répondants des résultats anonymes, figé à la création (copie du réglage du groupe). */
  anonMinRespondents: number;
  /** Échecs de diffusion (ordre du balayage, abandon après N échecs). */
  publishAttempts: number;
  reminderAttempts: number;
  resultsAttempts: number;
  /** Passerelles : sujet de débat et événement créés depuis ce sondage (une fois chacun). */
  debatSujetId: string | null;
  evenementId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Une ligne de réponse : option choisie (ou valeur pour une date). */
export interface PollLine {
  optionId: string;
  value: PollAnswerValue;
}

/** Total compatible avec l'anonymat : combien de lignes pour (option, valeur). Aucune information sur les personnes. */
export interface PollTallyRow {
  optionId: string;
  value: PollAnswerValue;
  count: number;
}

/** Résultat renvoyé par les opérations qui peuvent échouer de façon prévue (pas une exception). */
export type Result<T, E extends string = string> =
  | { ok: true; value: T }
  | { ok: false; error: E; message: string };

export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

export function fail<E extends string>(error: E, message: string): Result<never, E> {
  return { ok: false, error, message };
}
