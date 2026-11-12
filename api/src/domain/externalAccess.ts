import type { PollSaveOutcome } from "./repositories";
import type { EventResponseKind, PollAnswerValue, PollLine } from "./types";

/**
 * Tranche 12 : accès des personnes extérieures (types et port de persistance).
 * Aucun jeton en clair ici : les entités ne portent que des empreintes (voir lib/publicToken.ts).
 */

export type PublicLinkTarget = "ANNONCE" | "EVENEMENT";
export type InvitationTarget = "EVENEMENT" | "SONDAGE";

export interface PublicLink {
  id: string;
  groupId: string;
  targetType: PublicLinkTarget;
  targetId: string;
  tokenHash: string;
  createdByUserId: string;
  expiresAt: Date | null;
  disabledAt: Date | null;
  disabledByUserId: string | null;
  expiryLoggedAt: Date | null;
  createdAt: Date;
}

export type PublicLinkStatus = "ACTIF" | "EXPIRE" | "DESACTIVE";

export interface ExternalInvitation {
  id: string;
  groupId: string;
  targetType: InvitationTarget;
  targetId: string;
  /** Référence aléatoire de la personne pour cet élément ; `null` après effacement. */
  personRef: string | null;
  emailHash: string | null;
  /** Adresse chiffrée ; `null` dès que l'invitation est remplacée, révoquée ou effacée. */
  emailEnc: string | null;
  /** Empreinte CANONIQUE (alias +, points gmail) avec la clé dédiée EMAIL_OPTOUT_KEY ; `null` après effacement. */
  emailCanonHash: string | null;
  /** Empreinte du domaine du destinataire (même clé). */
  emailDomainHash: string | null;
  displayName: string | null;
  tokenHash: string;
  /** Jeton chiffré, présent seulement jusqu'à l'envoi de l'e-mail (puis effacé). */
  tokenEnc: string | null;
  /** `null` si le compte de l'inviteur a été supprimé (l'invitation est alors révoquée). */
  invitedByUserId: string | null;
  createdAt: Date;
  expiresAt: Date;
  supersededAt: Date | null;
  revokedAt: Date | null;
  deletedAt: Date | null;
  lastRespondedAt: Date | null;
  mailClaimedAt: Date | null;
  mailSentAt: Date | null;
  mailAttempts: number;
}

/** Statut dérivé d'une invitation (l'horloge et la fin réelle de l'élément sont injectées). */
export type InvitationStatus = "ACTIVE" | "REMPLACEE" | "REVOQUEE" | "EXPIREE" | "EFFACEE";
/** État de l'envoi de l'e-mail : « à renvoyer » après des échecs répétés (l'invitation n'est pas annulée). */
export type InvitationMailState = "EN_ATTENTE" | "ENVOYE" | "A_RENVOYER";

export interface NewPublicLinkData {
  groupId: string;
  targetType: PublicLinkTarget;
  targetId: string;
  tokenHash: string;
  createdByUserId: string;
  expiresAt: Date | null;
  now: Date;
}

export interface NewInvitationData {
  groupId: string;
  targetType: InvitationTarget;
  targetId: string;
  emailHash: string;
  /** Empreintes de l'adresse avec toutes les clés connues (rotation) : recherche de l'invitation à remplacer et de l'opposition. */
  emailHashAlternatives: string[];
  emailEnc: string;
  /** Empreinte canonique (clé EMAIL_OPTOUT_KEY) : plafond par destinataire, opposition, verrou d'adresse. */
  emailCanonHash: string;
  /** Empreinte du domaine du destinataire. */
  emailDomainHash: string;
  displayName: string | null;
  tokenHash: string;
  tokenEnc: string;
  invitedByUserId: string;
  expiresAt: Date;
  now: Date;
}

export interface InvitationQuota {
  /** Invitations actives par élément. */
  elementMax: number;
  /** Invitations créées par l'invitant depuis `inviterSince`. */
  inviterMax: number;
  inviterSince: Date;
  /** Invitations créées dans le groupe depuis `groupSince`. */
  groupMax: number;
  groupSince: Date;
  /** Invitations créées par le COMPTE (tous groupes confondus) depuis `inviterDaySince`. */
  inviterDayMax: number;
  inviterDaySince: Date;
  /** Invitations adressées à la même adresse CANONIQUE (tous groupes) depuis `recipientSince`. */
  recipientMax: number;
  recipientSince: Date;
  /** Invitations adressées au même domaine (tous groupes) depuis `domainSince`. */
  domainMax: number;
  domainSince: Date;
}

export type InvitationQuotaExceeded = "ELEMENT" | "INVITER_HOURLY" | "INVITER_DAILY" | "GROUP_DAILY" | "RECIPIENT_DAILY" | "DOMAIN_DAILY" | "OPTED_OUT";

export interface ExternalEventResponseRow {
  personRef: string;
  reponse: EventResponseKind;
  personnes: number;
  respondedAt: Date;
}

export interface ExternalPollAnswerRow {
  personRef: string;
  optionId: string;
  value: PollAnswerValue;
}

export interface EraseOptions {
  /** Vrai : l'élément est encore en cours, la réponse disparaît des totaux. Faux : élément terminé, les totaux sont CONSERVÉS (agrégat anonyme). */
  deleteAnswers: boolean;
  now: Date;
}

export interface ExternalAccessRepository {
  // --- Liens publics ---------------------------------------------------------------------------------------------
  /** Création SOUS plafond (liens actifs par élément), atomique. */
  createLinkWithinQuota(data: NewPublicLinkData, maxActivePerTarget: number): Promise<PublicLink | { exceeded: true }>;
  listLinks(targetType: PublicLinkTarget, targetId: string): Promise<PublicLink[]>;
  findLinkById(id: string): Promise<PublicLink | null>;
  /** Recherche par EMPREINTES (jamais de clair). */
  findLinkByHashes(hashes: string[]): Promise<PublicLink | null>;
  /** Rotation de clé : remplace l'empreinte ancienne par la courante. */
  replaceLinkHash(id: string, from: string, to: string): Promise<void>;
  /** Optimiste : ne désactive qu'un lien encore actif ; `null` sinon. */
  /** `byUserId` : `null` pour une désactivation décidée par le système (droits du créateur perdus). */
  disableLink(id: string, byUserId: string | null, now: Date): Promise<PublicLink | null>;
  /** Liens expirés dont l'expiration n'est pas encore au journal. */
  listExpiredLinksToLog(now: Date, limit: number): Promise<PublicLink[]>;
  /** Pose la marque « expiration journalisée » APRÈS l'écriture du journal ; `false` si une autre exécution l'a déjà posée. */
  markLinkExpiryLogged(id: string, now: Date): Promise<boolean>;

  // --- Invitations -----------------------------------------------------------------------------------------------
  /**
   * Crée l'invitation SOUS plafonds et la liste d'opposition, en une transaction verrouillée : l'invitation active précédente
   * de la même adresse pour le même élément est remplacée (jeton invalidé), sa référence de personne est reprise.
   */
  createInvitation(data: NewInvitationData, quota: InvitationQuota): Promise<{ created: ExternalInvitation; superseded: ExternalInvitation | null } | { exceeded: InvitationQuotaExceeded }>;
  findInvitationById(id: string): Promise<ExternalInvitation | null>;
  findInvitationByHashes(hashes: string[]): Promise<ExternalInvitation | null>;
  replaceInvitationHash(id: string, from: string, to: string): Promise<void>;
  /** Invitations non remplacées ni effacées de l'élément (actives et révoquées), les plus récentes d'abord. */
  listInvitations(targetType: InvitationTarget, targetId: string): Promise<ExternalInvitation[]>;
  /** Optimiste : révoque une invitation encore active (efface l'adresse chiffrée) ; `null` sinon. */
  revokeInvitation(id: string, now: Date): Promise<ExternalInvitation | null>;
  /** Pose `lastRespondedAt` (non anonyme). */
  touchResponded(id: string, now: Date): Promise<void>;

  // --- Envoi des e-mails (revendication atomique, reprise après crash) ---------------------------------------------
  claimMail(id: string, now: Date, retryAfterMs: number): Promise<ExternalInvitation | null>;
  completeMail(id: string, claimedAt: Date, now: Date): Promise<boolean>;
  /** Libère la revendication ; `attempted` : l'envoi a vraiment été tenté (sinon la tentative n'est pas comptée). */
  releaseMail(id: string, claimedAt: Date, attempted: boolean): Promise<void>;
  listMailDue(now: Date, limit: number, retryAfterMs: number): Promise<string[]>;

  // --- Opposition ------------------------------------------------------------------------------------------------
  /** L'empreinte CANONIQUE (clé EMAIL_OPTOUT_KEY) figure-t-elle dans la liste d'opposition ? */
  isOptedOut(canonHash: string): Promise<boolean>;
  /**
   * Ajoute l'adresse (empreinte canonique) à la liste d'opposition et révoque TOUTES ses invitations non effacées - actives ou déjà
   * révoquées -, adresse et jeton chiffrés effacés (une transaction, même verrou d'adresse que la création).
   */
  optOut(canonHash: string, now: Date): Promise<void>;

  // --- Réponses ----------------------------------------------------------------------------------------------------
  /** Une réponse par (événement, personne) : la dernière gagne, sous verrou. */
  /**
   * Une réponse par (événement, personne) : la dernière gagne. Écrit sous un verrou de LECTURE de l'invitation vivante de la personne
   * (la même transaction que l'écriture) : `GONE` si elle a été effacée, révoquée ou remplacée entre-temps (course avec l'effacement).
   */
  upsertEventResponse(input: { eventId: string; personRef: string; reponse: EventResponseKind; personnes: number; now: Date }): Promise<"SAVED" | "GONE">;
  findEventResponse(eventId: string, personRef: string): Promise<ExternalEventResponseRow | null>;
  /** Réponses des personnes `personRefs` (jamais un plafond silencieux : la liste vient d'une liste d'invitations bornée). */
  listEventResponsesFor(eventId: string, personRefs: string[]): Promise<ExternalEventResponseRow[]>;
  /** Totaux des invités extérieurs d'un événement : réponses vivantes + totaux anonymes conservés après l'effacement. */
  eventExternalTotals(eventId: string): Promise<ExternalTotals>;
  /** Sondage : voir `PollRepository.saveAnswer` (mêmes garanties de secret et de clôture). */
  savePollAnswer(input: { pollId: string; personRef: string; anonymous: boolean; lines: PollLine[]; now: Date }): Promise<PollSaveOutcome | "GONE">;
  findPollAnswer(input: { pollId: string; personRef: string; anonymous: boolean }): Promise<PollLine[] | null>;
  /** Parmi `personRefs`, celles qui ont une participation (QUI a répondu, jamais le contenu). */
  listPollParticipantsAmong(pollId: string, personRefs: string[]): Promise<string[]>;
  /** Réponses NOMINATIVES des personnes `personRefs` (jamais pour un sondage anonyme). */
  listPollAnswersFor(pollId: string, personRefs: string[]): Promise<ExternalPollAnswerRow[]>;
  /** Participants extérieurs d'un sondage : vivants + totaux anonymes conservés après l'effacement. */
  pollExternalParticipantCount(pollId: string): Promise<number>;

  // --- Effacement ------------------------------------------------------------------------------------------------
  /**
   * Idempotent : efface adresse, nom, empreintes et référence ; supprime les réponses selon `options` (élément terminé : la réponse est
   * versée aux TOTAUX ANONYMES, et les réponses nominatives restantes d'un sondage reçoivent un identifiant aléatoire par ligne) ;
   * `false` si déjà effacée.
   */
  eraseInvitation(id: string, options: EraseOptions): Promise<boolean>;
  /** Invitations non effacées dont l'élément est terminé depuis au moins `delayMs` (fin réelle relue sur l'événement / le sondage). */
  listEraseDue(now: Date, delayMs: number, limit: number): Promise<ExternalInvitation[]>;
  /** Supprime les réponses dont la personne n'est référencée par aucune invitation non effacée (reste d'une course). Renvoie le nombre de lignes. */
  purgeOrphanResponses(): Promise<number>;
  /** Purge les invitations effacées depuis plus de `retentionMs` et les liens publics inutiles (désactivés, expirés depuis longtemps ou orphelins). */
  purgeStale(now: Date, retentionMs: number): Promise<{ invitations: number; links: number }>;
}

/** Totaux des invités extérieurs d'un élément (vivants + anonymes conservés). */
export interface ExternalTotals {
  /** Par réponse (événement) ou `PARTICIPANT` (sondage) : nombre de personnes ayant répondu et nombre total de personnes. */
  lignes: Array<{ kind: "VIENT" | "PEUT_ETRE" | "NE_VIENT_PAS" | "PARTICIPANT"; repondants: number; personnes: number }>;
}
