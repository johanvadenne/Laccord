import type { HomeFacts } from "./homeLifecycle";
import type {
  Announcement,
  AnnouncementLevel,
  ArgumentContribution,
  ArgumentOrientation,
  ArgumentReaction,
  ArgumentReactionCamp,
  ArgumentReactionType,
  ArgumentReply,
  AuthRequestRecord,
  CalendarEvent,
  Poll,
  PollAnswerValue,
  PollFormat,
  PollLine,
  PollOption,
  PollTallyRow,
  CalendarEventResponse,
  EventCategory,
  EventNoticeDetail,
  EventNoticeKind,
  EventParticipantsVisibility,
  EventResponseKind,
  EventStoredStatus,
  AvisValeur,
  Choix,
  ChoixAvantageInconvenient,
  ChoixAvantageInconvenientReaction,
  ChoixAvantageInconvenientType,
  ChoixAvisRapide,
  ChoixOption,
  ChoixReactionType,
  ChoixStatus,
  ChoixVote,
  CompteRendu,
  CompteRenduContenu,
  CompteRenduNote,
  CompteRenduNoteType,
  CompteRenduResultatVote,
  CompteRenduRetrait,
  CompteRenduSignalement,
  CompteRenduSignalementMotif,
  CompteRenduSignalementReponseStatut,
  CompteRenduStatut,
  GroupNotificationPreference,
  GroupPin,
  Group,
  Invitation,
  Membership,
  MembershipRole,
  MembershipStatus,
  Notification,
  NotificationCanalEmail,
  NotificationPreference,
  NotificationType,
  PointAccord,
  Probleme,
  ProblemeAvis,
  ProblemeAvisValeur,
  ProblemeStatus,
  Project,
  Question,
  QuestionInterest,
  QuestionResponse,
  QuestionResponseSupport,
  QuestionStatus,
  AnonymatMode,
  ModerationJournalEntry,
  ModerationJournalType,
  Responsable,
  ResponsableStatut,
  Sanction,
  SanctionNiveau,
  Signalement,
  SignalementAction,
  SignalementContentType,
  SignalementMotif,
  SignalementStatut,
  Solution,
  SolutionReply,
  SolutionSupport,
  Sujet,
  SujetAvis,
  SujetPseudonyme,
  SujetStatus,
  Tache,
  TacheAide,
  TacheAideStatut,
  TacheBenevolesCreneau,
  TacheBenevolesInscription,
  TacheLieu,
  TacheLieuNiveau,
  TacheNouvelle,
  TacheResponsable,
  TacheStatut,
  TacheType,
  User,
  VoteFinalBallot,
  VoteFinalSeal,
  VoteFinalValeur,
  VoteInteret,
  VoteInteretValeur,
} from "./types";

/**
 * Interfaces de dépôt (repository). Permettent de tester toute la logique
 * métier avec une implémentation en mémoire (tests/*) et de câbler une
 * implémentation Prisma en exécution (src/repositories/*).
 */

export interface AuthRepository {
  createAuthRequest(data: {
    email: string;
    codeHash: string;
    linkTokenHash: string;
    expiresAt: Date;
    invitationToken: string | null;
    now: Date;
  }): Promise<AuthRequestRecord>;

  /** La demande la plus récente (consommée ou non) pour cet e-mail. */
  findLatestAuthRequestByEmail(email: string): Promise<AuthRequestRecord | null>;

  /**
   * Recherche par hachage du jeton de lien. Le hachage HMAC est
   * déterministe : cette recherche n'exige jamais de connaître l'e-mail à
   * l'avance (cas du clic sur le lien reçu).
   */
  findAuthRequestByLinkTokenHash(linkTokenHash: string): Promise<AuthRequestRecord | null>;

  /** Nombre de demandes créées pour cet e-mail depuis `since`. */
  countAuthRequestsSince(email: string, since: Date): Promise<number>;

/**
   * RÉSERVE un essai de code AVANT toute comparaison, de façon ATOMIQUE (force brute en parallèle) : ne réussit que si la demande n'est ni
   * consommée ni épuisée (moins de `maxPerCode` essais) ET si l'adresse n'a pas déjà `maxPerEmail` essais sur la fenêtre (toutes demandes
   * confondues). Des appels simultanés ne peuvent donc jamais dépasser ces budgets. `attempts` = essais réservés APRÈS celui-ci.
   */
  reserveAttempt(input: { authRequestId: string; email: string; since: Date; maxPerCode: number; maxPerEmail: number }): Promise<{ reserved: true; attempts: number } | { reserved: false }>;

  /**
   * Marque la demande comme consommée, mais seulement si elle ne l'était pas déjà
   * (transition unique, protégée contre les courses de double consommation).
   * Renvoie `true` si cet appel a effectué la transition, `false` si la demande
   * avait déjà été consommée (par ce même appel ou un appel concurrent).
   */
  markConsumed(authRequestId: string, consumedAt: Date): Promise<boolean>;

  findUserByEmail(email: string): Promise<User | null>;

  createUser(data: { email: string; name?: string | null }): Promise<User>;

  findUserById(id: string): Promise<User | null>;

  /** Lecture groupée (une seule requête) ; les identifiants inconnus sont simplement absents du résultat. */
  findUsersByIds(ids: string[]): Promise<User[]>;

  setUserName(userId: string, name: string): Promise<User>;
}

/**
 * Levée par `excludeMembership` / `updateMembershipStatus` quand l écriture
 * retirerait le dernier administrateur Actif du groupe (R-301 : jamais zéro
 * administrateur, y compris en concurrence).
 */
export class LastAdminError extends Error {
  constructor() {
    super("LAST_ADMIN");
    this.name = "LastAdminError";
  }
}

/**
 * Levée par les écritures de vote (vote d intérêt, de choix, final) quand le
 * projet a été clos entre la lecture de la garde et l écriture (garde atomique
 * `SELECT ... FOR SHARE` sur le projet, voir `projectWriteGuard`).
 */
export class ProjectClosedError extends Error {
  constructor() {
    super("PROJECT_CLOSED");
    this.name = "ProjectClosedError";
  }
}

/** Tranche 9 (R-1020, R-1030, R-1043) : modification partielle des paramètres d'annonces d'un groupe. */
export interface AnnouncementSettingsPatch {
  moderateursPeuventPublierUrgent?: boolean;
  annonceLectureInformation?: boolean;
  annonceLectureImportant?: boolean;
  annonceLectureUrgent?: boolean;
  annonceDureeJours?: number;
}

/** Tranche 11 (§8, R-1091) : paramètres des sondages d'un groupe. */
export interface PollSettingsPatch {
  sondageDureeJours?: number;
  sondageSeuilDebatPct?: number;
  sondageSeuilAnonyme?: number;
}

/** Lectures et écritures disponibles sous le verrou d'un groupe (tranche 17). Les lectures sont BRUTES : le statut est celui de la base. */
export interface RoleChangeTx {
  /** Adhésion de la personne dans le groupe verrouillé (brute, sans substitution de suspension). */
  findMembershipByUser(userId: string): Promise<Membership | null>;
  /** Vrai si une Sanction(SUSPENSION) est en cours pour la personne dans ce groupe. */
  hasActiveSuspension(userId: string, now: Date): Promise<boolean>;
  /** Vrai si la personne a demandé la suppression de son compte (et qu'il n'est pas encore anonymisé). */
  isAccountDeletionPending(userId: string): Promise<boolean>;
  /** Vrai s'il existe un administrateur ACTIF du groupe autre que cette adhésion. */
  hasOtherActiveAdmin(exceptMembershipId: string, now: Date): Promise<boolean>;
  setRole(membershipId: string, role: MembershipRole): Promise<void>;
  addRoleJournalEntry(data: { authorUserId: string; resumeJson: Record<string, unknown>; now: Date }): Promise<void>;
}

export interface GroupRepository {
  createGroup(data: { name: string; type?: string }): Promise<Group>;

  /** Tranche 11 : paramètres des sondages du groupe (réservé à un administrateur, voir pollService.ts). */
  updateGroupPollSettings(groupId: string, patch: PollSettingsPatch): Promise<Group>;

  /** Tranche 9 : paramètres des annonces du groupe (réservé à un administrateur, voir announcementService.ts). */
  updateGroupAnnouncementSettings(groupId: string, patch: AnnouncementSettingsPatch): Promise<Group>;

  /**
   * Crée le groupe et le membership administrateur de son créateur en une
   * seule opération atomique (R-251) : jamais de groupe orphelin sans
   * administrateur en cas d'échec partiel (ex. coupure réseau entre les deux
   * écritures).
   */
  createGroupWithAdminMembership(data: {
    name: string;
    type?: string;
    adminUserId: string;
  }): Promise<{ group: Group; membership: Membership }>;

  findGroupById(id: string): Promise<Group | null>;

  /** Tranche 5 : change le mode d'anonymat du groupe (§14, réservé à un administrateur, voir groupService.ts). */
  updateGroupAnonymatMode(groupId: string, mode: AnonymatMode): Promise<Group>;

  /** Tranche 5 : change le seuil de masquage automatique du groupe (§15, réservé à un administrateur). */
  updateGroupSeuilMasquageAuto(groupId: string, seuil: number): Promise<Group>;

  createMembership(data: {
    userId: string;
    groupId: string;
    role: MembershipRole;
    status: MembershipStatus;
  }): Promise<Membership>;

  /**
   * Tranche 5 (R-131/§4.2) : si `now` est fourni et qu'une
   * `Sanction(niveau=SUSPENSION, expireAt > now)` est active pour (userId,
   * groupId), le membership renvoyé a son `status` forcé à `"SUSPENDU"`
   * (copie en mémoire ; le statut réel stocké n'est jamais modifié par cette
   * lecture). C'est le point central unique où l'extension "membre Actif
   * suspendu" est appliquée (voir `permissions.isActiveMemberNotSuspended`)
   * : tout appelant existant ou futur de `findMembership` en bénéficie sans
   * avoir à dupliquer la vérification. `now` est **obligatoire** (itération
   * 002 : rendu obligatoire après une régression où la majorité des services
   * de domaine omettaient de le transmettre, laissant un membre Suspendu
   * agir presque partout hors du module de modération) précisément pour que
   * le compilateur TypeScript casse sur tout appelant qui ne le fournit pas.
   */
  findMembership(userId: string, groupId: string, now: Date): Promise<Membership | null>;

  findMembershipById(id: string): Promise<Membership | null>;

  /**
   * Écriture brute du statut. Si elle retire (statut != ACTIF) le dernier
   * administrateur Actif du groupe, lève `LastAdminError` (même verrou par
   * groupe que `leaveMembershipUnlessLastAdmin`).
   */
  updateMembershipStatus(id: string, status: MembershipStatus, now?: Date): Promise<Membership>;

  /**
   * Tranche 5 (R-1257) : exclusion définitive — transition conditionnelle
   * ACTIF|SUSPENDU -> PARTI avec `exclu=true` (réutilise le statut PARTI
   * existant plutôt que d'ajouter un statut dédié, voir gan-harness/spec.md).
   * Renvoie `null` si le membre n'est dans aucun de ces deux états (déjà
   * parti, jamais actif, etc.), même mécanique de concurrence optimiste que
   * `updateMembershipStatusIfCurrent`. Lève `LastAdminError` (sous le verrou
   * par groupe) si le membre est le dernier administrateur Actif.
   */
  excludeMembership(membershipId: string, now: Date): Promise<Membership | null>;

  /**
   * Transition conditionnelle : ne change le statut que si le statut actuel
   * vaut `from`. Renvoie `null` si la condition n'est pas remplie (demande
   * déjà traitée, ou membre dans un état inattendu), sans rien modifier.
   * Protège contre le rejeu d'une validation (ex. double-clic, requête
   * dupliquée) qui réactiverait silencieusement un membre Suspendu ou Parti.
   */
  updateMembershipStatusIfCurrent(
    id: string,
    from: MembershipStatus,
    to: MembershipStatus,
  ): Promise<Membership | null>;

  /**
   * Tranche 8 (R-300/R-301) : départ volontaire, ATOMIQUE. Sous un verrou
   * consultatif par groupe, l'implémentation relit le membership, refuse
   * (`LAST_ADMIN`) si c'est le dernier administrateur au statut Actif — jamais
   * zéro administrateur, même si deux administrateurs quittent en même
   * temps — sinon passe le statut à PARTI (`exclu` reste faux : un départ
   * volontaire n'est pas une exclusion, R-1257). `NOT_ACTIVE` si le membre
   * n'est ni Actif ni Suspendu au moment de l'écriture.
   */
  leaveMembershipUnlessLastAdmin(
    membershipId: string,
    now?: Date,
  ): Promise<{ outcome: "LEFT"; membership: Membership } | { outcome: "LAST_ADMIN" } | { outcome: "NOT_ACTIVE" }>;

  /**
   * Tranche 17 (R-03, R-301, R-1240) : exécute `fn` dans UNE transaction qui prend d'abord le verrou du groupe
   * (`lockGroupMembership`, le même que le départ, l'exclusion et l'anonymisation d'un compte), AVANT toute lecture.
   * Les écritures de rôle et d'entrée de journal faites par `fn` s'engagent ensemble ; si `fn` lève, rien n'est écrit.
   * Les règles de droit restent dans le domaine (`rolePolicy.ts`) : le dépôt ne fournit que les lectures et écritures sous verrou.
   */
  runLockedRoleChange<T>(groupId: string, fn: (tx: RoleChangeTx) => Promise<T>): Promise<T>;

  /**
   * Tranche 17 : tient le verrou du groupe (le même) pendant que `fn` s'exécute avec les dépôts habituels. Sert à la modération : une
   * suspension qui vise un administrateur est contrôlée et écrite sous ce verrou, donc sérialisée avec les changements de rôle, les départs
   * et les exclusions. Ordre des verrous : verrou du groupe d'abord, jamais l'inverse (pas d'interblocage).
   */
  withMembershipLock<T>(groupId: string, fn: () => Promise<T>): Promise<T>;

  /** Vrai s'il existe un administrateur effectivement actif (statut Actif, sans suspension en cours) autre que cette adhésion. À appeler sous `withMembershipLock`. */
  hasOtherEffectiveAdmin(groupId: string, exceptMembershipId: string, now: Date): Promise<boolean>;

  /** Tranche 8 : annulation d'une demande — supprime la ligne seulement si elle est encore En attente ; `false` sinon. */
  deleteMembershipIfPending(membershipId: string): Promise<boolean>;

  /** Tranche 8 : refus d'une demande, EN_ATTENTE -> PARTI (non exclu) avec `refuseAt`; `null` si elle n'est plus En attente. */
  refuseMembershipIfPending(membershipId: string, now: Date): Promise<Membership | null>;

  /** Tranche 8 : pose `refusVuAt` une seule fois (idempotent) sur une demande refusée ; `null` si le membership n'a pas été refusé. */
  acknowledgeRefusal(membershipId: string, now: Date): Promise<Membership | null>;

  /**
   * Tranche 8 : retour d'un ancien membre (départ volontaire ou demande
   * refusée) par invitation — PARTI non exclu -> EN_ATTENTE, rôle Membre,
   * champs de refus effacés. `null` si le membership n'est pas dans cet état
   * (jamais pour un exclu, R-1257).
   */
  reopenFormerMembership(membershipId: string): Promise<Membership | null>;

  listMembershipsForUser(userId: string): Promise<Membership[]>;

  listMembershipsForGroupByStatus(
    groupId: string,
    status: MembershipStatus,
  ): Promise<Membership[]>;

  /** Tous les memberships d'un groupe, quel que soit leur statut. */
  listMembershipsForGroup(groupId: string): Promise<Membership[]>;

  /** Tranche 15 : les adhésions de ces personnes dans CE groupe (une requête) ; celles qui n'en font pas partie sont absentes. */
  findMembershipsByUserIds(groupId: string, userIds: string[]): Promise<Membership[]>;

  /**
   * Tranche 15 : execute `fn` en tenant le verrou des NOMS de ces groupes (un verrou consultatif par groupe, pris dans l'ordre des identifiants) :
   * la verification d'unicite d'un nom et son ecriture ne peuvent pas s'entrelacer avec celles d'une autre personne.
   */
  withNamesLock<T>(groupIds: string[], fn: () => Promise<T>): Promise<T>;

  /** Tranche 15 (R-1301) : fixe (ou efface avec `null`) le nom choisi dans le groupe. */
  setMembershipDisplayName(membershipId: string, displayName: string | null): Promise<Membership>;

  /**
   * Tranche 15 (R-1242) : exige (ou non) un nom et un prénom. En l'exigeant, les noms par groupe déjà choisis sont effacés dans la MÊME
   * transaction (le nom principal s'affiche de nouveau) : jamais un surnom survivant à la règle.
   */
  setGroupNomPrenomExiges(groupId: string, value: boolean): Promise<Group>;

  /** Tranche 15 (R-1725) : ferme la carte « Prochaines étapes » (idempotent : la première date est conservée). */
  closeCreatorSteps(groupId: string, now: Date): Promise<void>;

  createInvitation(data: {
    groupId: string;
    token: string;
    expiresAt: Date | null;
    createdByUserId: string;
  }): Promise<Invitation>;

  findInvitationByToken(token: string): Promise<Invitation | null>;

  findInvitationById(id: string): Promise<Invitation | null>;

  revokeInvitation(id: string, revokedAt: Date): Promise<Invitation>;

  /** Tranche 19 : invitations ACTIVES du groupe (ni révoquées ni expirées à `now`), la plus récente d'abord. */
  listActiveInvitations(groupId: string, now: Date): Promise<Invitation[]>;
}

// ---------------------------------------------------------------------------
// Slice 2a : Projet, cycle de vie du Sujet (jusqu'à Débat), Argument, Question.
// ---------------------------------------------------------------------------

export interface ProjectRepository {
  createProject(data: {
    groupId: string;
    name: string;
    pourquoi?: string | null;
    quoi?: string | null;
    qui?: string | null;
    quand?: string | null;
    createdByUserId: string;
  }): Promise<Project>;

  findProjectById(id: string): Promise<Project | null>;

  listProjectsForGroup(groupId: string): Promise<Project[]>;
  /** Les projets d'un groupe parmi `ids` (une requête) ; ceux d'un autre groupe ou inconnus sont absents. */
  findProjectsByIds(groupId: string, ids: string[]): Promise<Project[]>;

  /**
   * Tranche 8 (R-321) : EN_COURS -> CLOS (date et auteur de la clôture),
   * transition conditionnelle (même mécanique que `updateMembershipStatusIfCurrent`) :
   * renvoie `null` si le projet était déjà clos, sans rien modifier.
   */
  closeProjectIfOpen(id: string, closedByUserId: string, now: Date): Promise<Project | null>;

  /** Tranche 8 (R-322) : CLOS -> EN_COURS (efface date et auteur de la clôture) ; `null` si le projet n'était pas clos. */
  reopenProjectIfClosed(id: string): Promise<Project | null>;
}

// ---------------------------------------------------------------------------
// Slice 8 : navigation, accueil, groupes épinglés.
// ---------------------------------------------------------------------------

export type PinMoveOutcome = "MOVED" | "AT_BOUNDARY" | "NOT_PINNED";

/**
 * Groupes épinglés par utilisateur (R-220). Invariant garanti par
 * l'implémentation : pour un utilisateur donné, les positions forment la
 * suite dense 0..n-1 (0 = en haut), y compris sous requêtes concurrentes
 * (verrou par utilisateur, transaction).
 */
export interface PinRepository {
  /** Épingles de l'utilisateur, par position croissante. */
  listForUser(userId: string): Promise<GroupPin[]>;

  /**
   * Épingle en haut (les autres descendent d'un cran). Idempotent : déjà épinglé -> renvoie l'épingle existante sans rien changer.
   * L'appartenance (Actif ou Suspendu) est vérifiée SOUS le verrou des épingles : `null` si l'utilisateur n'est pas membre
   * (jamais d'épingle orpheline, même face à un départ concurrent).
   */
  pinToTop(userId: string, groupId: string, now: Date): Promise<GroupPin | null>;

  /** Retire l'épingle et recompacte les positions ; `false` si le groupe n'était pas épinglé. */
  unpin(userId: string, groupId: string): Promise<boolean>;

  /** Déplace d'un cran vers le haut (`UP`) ou le bas (`DOWN`) ; les positions sont réécrites par index (répare aussi les trous). `AT_BOUNDARY` si déjà à la borne. */
  move(userId: string, groupId: string, direction: "UP" | "DOWN"): Promise<PinMoveOutcome>;

  /** Supprime, sous le verrou des épingles, celles des groupes où l'utilisateur n'est plus membre (Actif ou Suspendu) et recompacte ; renvoie le nombre supprimé. */
  pruneOrphans(userId: string): Promise<number>;
}

/** Faits « actions attendues » (votes non faits, désignations en attente), lus pour un utilisateur. */
export type HomeActionFacts = Pick<HomeFacts, "openVoteInteret" | "openVoteFinal" | "pendingResponsabilites" | "pendingAnnouncements" | "pendingEventResponses" | "pendingEventProposals" | "pendingPolls">;

/**
 * Lecture agrégée de l'accueil (tranche 8). Contrat : un nombre CONSTANT de
 * requêtes quel que soit le nombre de groupes (pas de N+1), et uniquement des
 * données de l'utilisateur demandé (groupes dont il est membre, ses propres
 * votes, ses propres notifications).
 */
export interface HomeRepository {
  loadHomeFacts(userId: string, now: Date): Promise<HomeFacts>;

  /** Mêmes faits d'action, restreints à un groupe (cartes projet de la page du groupe). */
  loadGroupActionFacts(userId: string, groupId: string, now: Date): Promise<HomeActionFacts>;

  /** Tranche 18 : noms de projets (une seule lecture, quel que soit le nombre d'identifiants). Les identifiants inconnus sont absents. */
  loadProjectNames(projectIds: string[]): Promise<Map<string, string>>;
}

export interface SujetRepository {
  createSujet(data: {
    projectId: string;
    groupId: string;
    title: string;
    description: string;
    authorUserId: string;
    status: SujetStatus;
    /** Passerelle sondage -> sujet : si un sujet porte déjà cette clé, il est RENVOYÉ (aucun doublon, même en parallèle). */
    sourcePollId?: string;
  }): Promise<Sujet>;

  findSujetById(id: string): Promise<Sujet | null>;

  listSujetsForProject(projectId: string): Promise<Sujet[]>;
  /** Sujets au vote final dont l'échéance est passée (dépouillement planifié) ; les plus anciens d'abord. */
  listVoteFinalDue(now: Date, limit: number): Promise<Sujet[]>;

  /**
   * Transition conditionnelle : ne modifie le sujet que si son statut actuel
   * vaut l'un de ceux listés dans `from`. Renvoie `null` si la condition
   * n'est pas remplie (protège contre le rejeu d'une action après une
   * transition concurrente, même mécanique que `updateMembershipStatusIfCurrent`).
   */
  updateSujetStatusIfCurrent(
    id: string,
    from: SujetStatus[],
    to: SujetStatus,
    extra?: Partial<
      Pick<
        Sujet,
        | "voteInteretOuvertAt"
        | "voteInteretDeadlineAt"
        | "debatOuvertAt"
        | "debatDeadlineAt"
        | "refusMotif"
        | "relectureDeadline"
        | "voteFinalOuvertAt"
        | "voteFinalDeadline"
        | "voteFinalProlongeAt"
      >
    >,
  ): Promise<Sujet | null>;

  /**
   * Tranche 8 (R-325) : nombre de sujets par (projet, statut) pour tous les
   * projets d'un groupe, en une seule requête agrégée (pas de N+1).
   */
  countSujetsByProjectAndStatus(groupId: string): Promise<Array<{ projectId: string; status: SujetStatus; count: number }>>;

  /** Nombre de membres au statut Actif dans le groupe (dénominateur du seuil de participation, R-32 simplifié). */
  countActiveMembers(groupId: string): Promise<number>;

  /**
   * Tranche 5 (§14) : change le mode d'anonymat d'un sujet, seulement si son
   * statut courant figure dans `allowedStatuses` (EN_ATTENTE_VALIDATION ou
   * PROPOSE) — verrouillé dès VOTE_INTERET/DEBAT. Même mécanique de
   * concurrence optimiste que `updateSujetStatusIfCurrent` : renvoie `null`
   * si le sujet a changé de statut entre la vérification et l'écriture.
   */
  updateSujetAnonymatModeIfStatusIn(
    sujetId: string,
    allowedStatuses: SujetStatus[],
    mode: AnonymatMode,
  ): Promise<Sujet | null>;

  upsertAvis(data: {
    sujetId: string;
    userId: string;
    valeur: AvisValeur;
    now: Date;
  }): Promise<SujetAvis>;

  findAvis(sujetId: string, userId: string): Promise<SujetAvis | null>;

  listAvisForSujet(sujetId: string): Promise<SujetAvis[]>;

  upsertVoteInteret(data: {
    sujetId: string;
    userId: string;
    valeur: VoteInteretValeur;
    now: Date;
  }): Promise<VoteInteret>;

  findVoteInteret(sujetId: string, userId: string): Promise<VoteInteret | null>;

  listVoteInteretForSujet(sujetId: string): Promise<VoteInteret[]>;

  /** R-672 : suivi implicite d'un sujet, idempotent (ne duplique pas une ligne existante). */
  recordFollow(sujetId: string, userId: string): Promise<void>;
}

export interface ArgumentRepository {
  createArgument(data: {
    sujetId: string;
    authorUserId: string;
    orientation: ArgumentOrientation;
    text: string;
    detail?: string | null;
    linkedFromArgumentId?: string | null;
    /** Tranche 5 (§14) : déjà résolu (forcé/ignoré/respecté) par argumentService avant l'écriture. */
    estAnonyme?: boolean;
  }): Promise<ArgumentContribution>;

  /**
   * Tranche 5 (R-130) : masque le contenu, seulement s'il n'était pas déjà
   * masqué (`masqueAt IS NULL`) — protège contre la double exécution
   * concurrente du masquage automatique au seuil (`updateMany` conditionnel,
   * même famille de garde que `updateMembershipStatusIfCurrent`). `applied`
   * vaut `false` si un autre appel avait déjà masqué le contenu entre-temps.
   */
  setMasqueIfNotAlready(
    id: string,
    data: { motif: string | null; automatique: boolean; byUserId: string | null; now: Date },
  ): Promise<{ applied: boolean; argument: ArgumentContribution }>;

  /** Rétablit un contenu masqué (efface les 5 champs masque*). */
  retablirMasque(id: string): Promise<ArgumentContribution>;

  findArgumentById(id: string): Promise<ArgumentContribution | null>;

  listArgumentsForSujet(sujetId: string): Promise<ArgumentContribution[]>;

  updateArgumentText(
    id: string,
    data: { text: string; detail: string | null },
  ): Promise<ArgumentContribution>;

  withdrawArgument(
    id: string,
    data: { withdrawnAt: Date; clearText: boolean },
  ): Promise<ArgumentContribution>;

  deleteArgument(id: string): Promise<void>;

  /**
   * Retrait d'un argument (R-659), décision et action combinées de façon
   * atomique pour éviter une course TOCTOU : si l'argument n'a toujours
   * aucune réaction ni réponse au moment de l'opération, il est supprimé ;
   * si une réaction ou une réponse est apparue entre-temps (concurrence),
   * bascule sur un retrait avec texte masqué plutôt que de perdre
   * silencieusement cette contribution. Le recomptage et l'écriture doivent
   * être effectués dans la même transaction par l'implémentation.
   */
  withdrawOrDeleteArgument(
    id: string,
    withdrawnAt: Date,
  ): Promise<{ deleted: true } | { deleted: false; argument: ArgumentContribution }>;

  /**
   * `camp` (R-640 corrigé) n'est appliqué qu'à la création de la réaction :
   * si une réaction existait déjà pour (argumentId, userId) (changement de
   * D'accord <-> Pas d'accord), son camp déjà figé n'est jamais modifié,
   * même si `camp` fourni ici diffère (le dépôt doit l'ignorer sur la
   * branche "update").
   */
  upsertReaction(data: {
    argumentId: string;
    userId: string;
    type: ArgumentReactionType;
    camp: ArgumentReactionCamp | null;
  }): Promise<ArgumentReaction>;

  findReaction(argumentId: string, userId: string): Promise<ArgumentReaction | null>;

  countReactions(argumentId: string): Promise<{ dAccord: number; pasDAccord: number }>;

  addReply(data: { argumentId: string; authorUserId: string; text: string }): Promise<ArgumentReply>;

  listReplies(argumentId: string): Promise<ArgumentReply[]>;

  countReplies(argumentId: string): Promise<number>;

  /**
   * Toutes les réactions d'un argument avec l'identifiant du réacteur (pas
   * seulement le total agrégé de `countReactions`) : nécessaire pour la
   * tranche 3, qui doit répartir ces réactions par camp Pour/Contre selon le
   * `SujetAvis` de chaque réacteur (R-640, point d'accord).
   */
  listReactionsForArgument(argumentId: string): Promise<ArgumentReaction[]>;

  /**
   * Même chose que `listReactionsForArgument`, mais pour plusieurs arguments
   * en un seul aller-retour DB (évite un N+1 lors de la construction de la
   * vue "Points d'accord" d'un sujet entier, qui porte sur tous ses
   * arguments).
   */
  listReactionsForArguments(argumentIds: string[]): Promise<ArgumentReaction[]>;
}

export interface QuestionRepository {
  createQuestion(data: {
    sujetId: string;
    authorUserId: string;
    title: string;
    detail?: string | null;
    now: Date;
  }): Promise<Question>;

  findQuestionById(id: string): Promise<Question | null>;

  listQuestionsForSujet(sujetId: string): Promise<Question[]>;

  updateQuestionStatusIfCurrent(
    id: string,
    from: QuestionStatus[],
    to: QuestionStatus,
    extra: {
      retainedResponseId?: string | null;
      closedAt?: Date | null;
      closedByUserId?: string | null;
      closureComment?: string | null;
    },
  ): Promise<Question | null>;

  addInterest(data: { questionId: string; userId: string; now: Date }): Promise<QuestionInterest>;

  findInterest(questionId: string, userId: string): Promise<QuestionInterest | null>;

  /** Utilisateurs distincts ayant marqué un intérêt OU répondu (dénominateur du seuil de clôture). */
  listInterestedUserIds(questionId: string): Promise<string[]>;

  addResponse(data: {
    questionId: string;
    authorUserId: string;
    text: string;
    now: Date;
  }): Promise<QuestionResponse>;

  findResponseById(id: string): Promise<QuestionResponse | null>;

  listResponses(questionId: string): Promise<QuestionResponse[]>;

  addSupport(data: { responseId: string; userId: string; now: Date }): Promise<QuestionResponseSupport>;

  findSupport(responseId: string, userId: string): Promise<QuestionResponseSupport | null>;

  /** Nombre de soutiens par réponse, pour toutes les réponses d'une question. */
  countSupportByResponse(questionId: string): Promise<Record<string, number>>;

  /** Dernière activité connue sur la question (création, réponse, soutien, intérêt) ; pour R-780. */
  lastActivityAt(questionId: string): Promise<Date>;
}

// ---------------------------------------------------------------------------
// Slice 3 : Problème à résoudre, Choix à faire, Points d'accord.
// ---------------------------------------------------------------------------

export interface ProblemeRepository {
  createProbleme(data: {
    sujetId: string;
    authorUserId: string;
    title: string;
    detail?: string | null;
    now: Date;
  }): Promise<Probleme>;

  findProblemeById(id: string): Promise<Probleme | null>;

  listProblemesForSujet(sujetId: string): Promise<Probleme[]>;

  /** Même mécanique que `updateQuestionStatusIfCurrent` (concurrence optimiste). */
  updateProblemeStatusIfCurrent(
    id: string,
    from: ProblemeStatus[],
    to: ProblemeStatus,
    extra: {
      retainedSolutionId?: string | null;
      closedAt?: Date | null;
      closedByUserId?: string | null;
      closureComment?: string | null;
    },
  ): Promise<Probleme | null>;

  upsertAvis(data: {
    problemeId: string;
    userId: string;
    valeur: ProblemeAvisValeur;
    now: Date;
  }): Promise<ProblemeAvis>;

  findAvis(problemeId: string, userId: string): Promise<ProblemeAvis | null>;

  listAvisForProbleme(problemeId: string): Promise<ProblemeAvis[]>;

  createSolution(data: {
    problemeId: string;
    authorUserId: string;
    title: string;
    detail?: string | null;
    parentSolutionId?: string | null;
    now: Date;
  }): Promise<Solution>;

  findSolutionById(id: string): Promise<Solution | null>;

  listSolutionsForProbleme(problemeId: string): Promise<Solution[]>;

  addSupport(data: { solutionId: string; userId: string; now: Date }): Promise<SolutionSupport>;

  findSupport(solutionId: string, userId: string): Promise<SolutionSupport | null>;

  /** Nombre de soutiens par solution, pour toutes les solutions d'un problème. */
  countSupportBySolution(problemeId: string): Promise<Record<string, number>>;

  addReply(data: { solutionId: string; authorUserId: string; text: string; now: Date }): Promise<SolutionReply>;

  listReplies(solutionId: string): Promise<SolutionReply[]>;

  /** Dernière activité connue (création, avis, solution, soutien, réponse) ; pour la clôture manuelle après inactivité. */
  lastActivityAt(problemeId: string): Promise<Date>;
}

export interface ChoixRepository {
  createChoix(data: {
    sujetId: string;
    authorUserId: string;
    title: string;
    detail?: string | null;
    options: string[];
    voteDebutAt: Date;
    now: Date;
  }): Promise<{ choix: Choix; options: ChoixOption[] }>;

  findChoixById(id: string): Promise<Choix | null>;

  listChoixForSujet(sujetId: string): Promise<Choix[]>;

  listOptions(choixId: string): Promise<ChoixOption[]>;

  findOptionById(optionId: string): Promise<ChoixOption | null>;

  countOptions(choixId: string): Promise<number>;

  addOption(data: { choixId: string; label: string; ordre: number }): Promise<ChoixOption>;

  /** Même mécanique que `updateQuestionStatusIfCurrent` (concurrence optimiste). */
  updateChoixStatusIfCurrent(
    id: string,
    from: ChoixStatus[],
    to: ChoixStatus,
    extra: {
      voteDeadlineAt?: Date | null;
      retainedOptionId?: string | null;
      closedAt?: Date | null;
    },
  ): Promise<Choix | null>;

  addAvantageInconvenient(data: {
    choixOptionId: string;
    authorUserId: string;
    type: ChoixAvantageInconvenientType;
    text: string;
    now: Date;
  }): Promise<ChoixAvantageInconvenient>;

  findAvantageInconvenientById(id: string): Promise<ChoixAvantageInconvenient | null>;

  /** Tous les avantages/inconvénients de toutes les options d'un Choix (pour construire la balance par option). */
  listAvantagesInconvenientsForChoix(choixId: string): Promise<ChoixAvantageInconvenient[]>;

  upsertReaction(data: { itemId: string; userId: string; type: ChoixReactionType }): Promise<ChoixAvantageInconvenientReaction>;

  findReaction(itemId: string, userId: string): Promise<ChoixAvantageInconvenientReaction | null>;

  countReactions(itemId: string): Promise<{ dAccord: number; pasDAccord: number }>;

  upsertAvisRapide(data: {
    choixId: string;
    userId: string;
    optionId: string | null;
    jeNeSaisPas: boolean;
    now: Date;
  }): Promise<ChoixAvisRapide>;

  findAvisRapide(choixId: string, userId: string): Promise<ChoixAvisRapide | null>;

  listAvisRapideForChoix(choixId: string): Promise<ChoixAvisRapide[]>;

  /**
   * Remplace l'état complet du vote d'un utilisateur (options cochées,
   * "les deux conviennent", "aucune ne convient") de façon atomique — un
   * vote est modifiable jusqu'à l'échéance (R-758), ce qui implique de
   * pouvoir changer le jeu d'options cochées en approbation.
   */
  upsertVote(data: {
    choixId: string;
    userId: string;
    optionIds: string[];
    lesDeuxConvient: boolean;
    aucuneConvient: boolean;
    now: Date;
  }): Promise<ChoixVote>;

  findVote(choixId: string, userId: string): Promise<ChoixVote | null>;

  listVotesForChoix(choixId: string): Promise<ChoixVote[]>;
}

export interface PointAccordRepository {
  findByArgumentId(argumentId: string): Promise<PointAccord | null>;

  /**
   * Même chose que `findByArgumentId`, mais pour plusieurs arguments en un
   * seul aller-retour DB (évite un N+1 lors de la construction de la vue
   * "Points d'accord" d'un sujet entier).
   */
  listByArgumentIds(argumentIds: string[]): Promise<PointAccord[]>;

  /** Idempotent : ne crée une ligne "En cours" que si aucune n'existe déjà pour cet argument. */
  findOrCreateEnCours(argumentId: string, now: Date): Promise<PointAccord>;

  /** Même mécanique que `updateQuestionStatusIfCurrent` (concurrence optimiste) : EN_COURS -> VALIDE uniquement. */
  validateIfCurrent(
    argumentId: string,
    validatedByUserId: string,
    now: Date,
    snapshot: {
      snapshotPourDAccord: number;
      snapshotPourPasDAccord: number;
      snapshotContreDAccord: number;
      snapshotContrePasDAccord: number;
    },
  ): Promise<PointAccord | null>;
}

// ---------------------------------------------------------------------------
// Slice 4 : Relecture, compte rendu, vote final, réalisation.
// ---------------------------------------------------------------------------

export interface CompteRenduRepository {
  create(data: {
    sujetId: string;
    contenu: CompteRenduContenu;
    relectureDeadline: Date;
    now: Date;
  }): Promise<CompteRendu>;

  findBySujetId(sujetId: string): Promise<CompteRendu | null>;

  findById(id: string): Promise<CompteRendu | null>;

  /** Même mécanique que `updateQuestionStatusIfCurrent` (concurrence optimiste). */
  updateStatutIfCurrent(
    id: string,
    from: CompteRenduStatut[],
    to: CompteRenduStatut,
    extra?: { approuveAt?: Date; approuveByUserId?: string },
  ): Promise<CompteRendu | null>;

  /** Les notes (introduction/conclusion/note signée) sont stockées à part et affichées en plus des sections générées ; elles ne modifient jamais `contenuOrigine` ni `contenuActuel`. */
  addNote(data: {
    compteRenduId: string;
    type: CompteRenduNoteType;
    text: string;
    authorUserId: string;
    now: Date;
  }): Promise<CompteRenduNote>;

  listNotes(compteRenduId: string): Promise<CompteRenduNote[]>;

  /**
   * R-830/831 : enregistre le retrait et met à jour `contenuActuel` dans la
   * même transaction. Idempotent par construction (contrainte d'unicité sur
   * (compteRenduId, sectionCle, ligneCle)) : si la ligne a déjà été retirée,
   * `applied` est `false` et rien n'est modifié (pas d'erreur).
   */
  applyRetrait(data: {
    compteRenduId: string;
    sectionCle: string;
    ligneCle: string;
    retireByUserId: string;
    now: Date;
    newContenuActuel: CompteRenduContenu;
  }): Promise<{ applied: boolean; compteRendu: CompteRendu }>;

  listRetraits(compteRenduId: string): Promise<CompteRenduRetrait[]>;

  addSignalement(data: {
    compteRenduId: string;
    sectionCle: string;
    authorUserId: string;
    motif: CompteRenduSignalementMotif;
    commentaire: string;
    now: Date;
  }): Promise<CompteRenduSignalement>;

  findSignalementById(id: string): Promise<CompteRenduSignalement | null>;

  listSignalements(compteRenduId: string): Promise<CompteRenduSignalement[]>;

  /** Même mécanique que `updateQuestionStatusIfCurrent` : ne répond qu'un signalement encore EN_ATTENTE (protège contre une double réponse concurrente). */
  respondToSignalementIfPending(
    id: string,
    data: { reponseAdmin: string; reponseStatut: "CORRIGE" | "NON_CORRIGE"; repondByUserId: string },
  ): Promise<CompteRenduSignalement | null>;

  /** Applique le résultat du vote final à `contenuOrigine` ET `contenuActuel` (enrichissement après coup, pas une édition de relecture). */
  setResultatVote(id: string, resultatVote: CompteRenduResultatVote): Promise<CompteRendu>;
}

/** Decompte en clair, calcule en memoire a la cloture (jamais stocke tel quel avant le scellement). */
export interface VoteTally {
  pour: number;
  contre: number;
  abstention: number;
}

export type VoteSealOutcome =
  /** `decide` a refuse de clore (prolongation) : rien n'est ecrit, les enveloppes restent. */
  | { kind: "OPEN"; tally: VoteTally }
  /** Scelle (maintenant ou deja avant) : `sealedNow` vrai pour l'appel qui a ecrit les bulletins. */
  | { kind: "SEALED"; seal: VoteFinalSeal; sealedNow: boolean };

/**
 * Vote final SECRET (tranche 14, voir domain/voteSecret.ts). Le depot ne retourne JAMAIS le couple (personne, valeur) en dehors de
 * `findOwnVote` (la valeur de la personne elle-meme, tant que le vote est ouvert).
 */
export interface VoteFinalRepository {
  /**
   * Enregistre ou remplace le vote de la personne (enveloppe chiffree). `SEALED` : le vote est deja scelle (cloture), rien n'est ecrit.
   * Leve ProjectClosedError si le projet est clos.
   */
  castVote(data: { sujetId: string; userId: string; valeur: VoteFinalValeur; commentaire: string | null; now: Date }): Promise<"SAVED" | "SEALED">;

  /** Vote de la personne tant qu'il est ouvert (enveloppe ouverte). `null` si elle n'a pas vote, ou si le vote est scelle. */
  findOwnVote(sujetId: string, userId: string): Promise<{ valeur: VoteFinalValeur } | null>;

  /** Nombre de personnes ayant vote (avant ET apres le scellement). */
  countParticipants(sujetId: string): Promise<number>;

  /**
   * Clot le vote : sous verrou exclusif, ouvre toutes les enveloppes EN MEMOIRE, calcule le decompte et demande a `decide` s'il faut
   * clore. Si oui, ecrit d'un coup (UNE transaction, un seul xmin) les bulletins dans un ordre aleatoire avec des identifiants
   * aleatoires, le sceau, et vide les enveloppes. Idempotent : un vote deja scelle retourne son sceau. Leve VoteSealingBlockedError,
   * sans rien ecrire, si une enveloppe est illisible.
   */
  sealIfDecided(sujetId: string, now: Date, decide: (tally: VoteTally) => boolean): Promise<VoteSealOutcome>;

  findSeal(sujetId: string): Promise<VoteFinalSeal | null>;

  /** Vrai tant qu'il reste des votes de l'ancienne table non convertis pour ce sujet (les routes répondent alors 503 CONVERSION_PENDING). */
  conversionPending(sujetId: string): Promise<boolean>;

  listBallots(sujetId: string): Promise<VoteFinalBallot[]>;

  findBallotById(id: string): Promise<VoteFinalBallot | null>;

  /** Ne masque que si le commentaire n'etait pas deja masque (meme mecanique de concurrence optimiste). */
  maskCommentIfNotAlready(id: string, data: { motif: string; maskedByUserId: string; now: Date }): Promise<VoteFinalBallot | null>;

  /**
   * Conversion au demarrage des votes de l'ANCIENNE table `votes_finaux` : EN COURS -> enveloppes ; TERMINES -> scelles (bulletins
   * anonymes + agregats, lien supprime). Idempotente, reprenable apres un arret en plein milieu. Retourne le nombre de votes traites.
   */
  convertLegacyVotes(now: Date): Promise<{ converted: number; sealed: number; failed: number; skippedOrphans: number }>;
}

export interface RealisationRepository {
  createResponsable(data: { sujetId: string; userId: string; proposedByUserId: string; now: Date }): Promise<Responsable>;

  findResponsable(sujetId: string, userId: string): Promise<Responsable | null>;

  findResponsableById(id: string): Promise<Responsable | null>;

  listResponsablesForSujet(sujetId: string): Promise<Responsable[]>;

  /** Même mécanique que `updateQuestionStatusIfCurrent` : PROPOSE -> ACCEPTE/REFUSE uniquement. */
  updateResponsableStatusIfCurrent(
    id: string,
    from: ResponsableStatut[],
    to: ResponsableStatut,
    now: Date,
  ): Promise<Responsable | null>;

  createTache(data: {
    sujetId: string;
    titre: string;
    type: TacheType;
    description: string | null;
    echeance: Date | null;
    chercheDeLAide: boolean;
    createdByUserId: string;
    now: Date;
  }): Promise<Tache>;

  findTacheById(id: string): Promise<Tache | null>;

  listTachesForSujet(sujetId: string): Promise<Tache[]>;

  /** Même mécanique que `updateQuestionStatusIfCurrent` (concurrence optimiste). */
  updateTacheStatutIfCurrent(id: string, from: TacheStatut[], to: TacheStatut): Promise<Tache | null>;

  createTacheResponsable(data: { tacheId: string; userId: string; estCoResponsable: boolean; now: Date }): Promise<TacheResponsable>;

  listResponsablesForTache(tacheId: string): Promise<TacheResponsable[]>;

  createTacheAide(data: { tacheId: string; userId: string; now: Date }): Promise<TacheAide>;

  findTacheAideById(id: string): Promise<TacheAide | null>;

  listAideForTache(tacheId: string): Promise<TacheAide[]>;

  /**
   * Accepter ou décliner une aide proposée, et (si acceptée) créer le
   * `TacheResponsable` correspondant dans la même transaction — pas de
   * co-responsable orphelin si l'écriture s'interrompait entre les deux.
   * Même mécanique de concurrence optimiste que `updateQuestionStatusIfCurrent` (PROPOSE -> ACCEPTE/DECLINE uniquement).
   */
  respondToAideIfProposed(
    id: string,
    data: { statut: "ACCEPTE" | "DECLINE"; now: Date },
  ): Promise<TacheAide | null>;

  createTacheLieu(data: {
    tacheId: string;
    niveau: TacheLieuNiveau;
    lieuTexte: string;
    nomLieu: string | null;
    precisions: string | null;
  }): Promise<TacheLieu>;

  findTacheLieuByTacheId(tacheId: string): Promise<TacheLieu | null>;

  createCreneau(data: { tacheId: string; debut: Date; fin: Date; placesDisponibles: number }): Promise<TacheBenevolesCreneau>;

  findCreneauById(id: string): Promise<TacheBenevolesCreneau | null>;

  listCreneauxForTache(tacheId: string): Promise<TacheBenevolesCreneau[]>;

  listInscriptionsForCreneau(creneauId: string): Promise<TacheBenevolesInscription[]>;

  /**
   * Vérifie l'espace disponible et crée/met à jour l'inscription dans la
   * même transaction (évite une course TOCTOU entre la vérification "Complet"
   * et l'écriture) ; renvoie `null` si la quantité demandée dépasse les
   * places restantes (compte tenu des autres inscriptions déjà en base au
   * moment de la transaction).
   */
  upsertInscriptionIfRoom(data: {
    creneauId: string;
    userId: string;
    quantite: number;
    now: Date;
  }): Promise<TacheBenevolesInscription | null>;

  addNouvelle(data: { tacheId: string; authorUserId: string; texte: string; now: Date }): Promise<TacheNouvelle>;

  listNouvellesForTache(tacheId: string): Promise<TacheNouvelle[]>;
}

// ---------------------------------------------------------------------------
// Slice 5 : Modération et anonymat.
// Voir gan-harness/spec.md pour le détail des règles (R-xx).
// ---------------------------------------------------------------------------

export interface ModerationRepository {
  findPseudonyme(sujetId: string, userId: string): Promise<SujetPseudonyme | null>;

  /**
   * Attribution au premier besoin (R-120), numéro incrémental par sujet.
   * Race-safe : si deux contributions anonymes concurrentes du même sujet
   * (utilisateurs différents) calculent le même prochain numéro, la
   * contrainte d'unicité (sujetId, numero) fait échouer l'une des deux
   * écritures ; l'implémentation retente alors avec le numéro suivant
   * plutôt que de renvoyer une erreur à l'appelant.
   */
  findOrCreatePseudonyme(sujetId: string, userId: string, now: Date): Promise<SujetPseudonyme>;

  /**
   * Lance une erreur dont le message contient `"UNIQUE_CONSTRAINT"` (même
   * convention que `GroupRepository.createMembership`) si ce reporter a déjà
   * signalé ce contenu — R-1250, contrainte (contentType, contentId, reporterUserId).
   */
  createSignalement(data: {
    contentType: SignalementContentType;
    contentId: string;
    groupId: string;
    reporterUserId: string;
    motif: SignalementMotif;
    commentaire: string | null;
    now: Date;
  }): Promise<Signalement>;

  /** Nombre de signalements distincts (garanti par la contrainte unique) pour un contenu donné, tous statuts confondus. */
  countReportersForContent(contentType: SignalementContentType, contentId: string): Promise<number>;

  findSignalementById(id: string): Promise<Signalement | null>;

  listSignalementsForContent(contentType: SignalementContentType, contentId: string): Promise<Signalement[]>;

  listSignalementsForGroup(groupId: string, statut?: SignalementStatut): Promise<Signalement[]>;

  /** Concurrence optimiste : ne traite qu'un signalement encore EN_ATTENTE (même mécanique que `updateQuestionStatusIfCurrent`). */
  markSignalementTraiteIfPending(
    id: string,
    data: { actionPrise: SignalementAction; traiteByUserId: string; now: Date },
  ): Promise<Signalement | null>;

  /** Idempotent : ne révèle (et n'enregistre l'auteur/la date de révélation) que si pas déjà révélé pour ce signalement. */
  revealIdentiteIfNotAlready(id: string, byUserId: string, now: Date): Promise<Signalement | null>;

  createSanction(data: {
    groupId: string;
    userId: string;
    niveau: SanctionNiveau;
    motif: string;
    dureeJours: number | null;
    sujetId: string | null;
    expireAt: Date | null;
    appliedByUserId: string;
    now: Date;
  }): Promise<Sanction>;

  findSanctionById(id: string): Promise<Sanction | null>;

  listSanctionsForGroup(groupId: string): Promise<Sanction[]>;

  listSanctionsForUser(userId: string, groupId: string): Promise<Sanction[]>;

  /** `Sanction(niveau=RESTRICTION, sujetId, expireAt > now)` active, le cas échéant (R-696). */
  findActiveRestriction(userId: string, sujetId: string, now: Date): Promise<Sanction | null>;

  /**
   * Concurrence optimiste + unicité "une contestation par sanction" (R-1260) :
   * ne pose la contestation (`EN_ATTENTE`) que si `contestationStatut` vaut
   * encore `AUCUNE`.
   */
  fileContestationIfNone(id: string, data: { commentaire: string; now: Date }): Promise<Sanction | null>;

  /** Ne résout la contestation que si elle est encore `EN_ATTENTE` (même mécanique de concurrence optimiste). */
  resolveContestationIfPending(
    id: string,
    data: {
      statut: "MAINTENUE" | "REDUITE" | "ANNULEE";
      reponse: string;
      examineByUserId: string;
      now: Date;
      nouvelleDureeJours?: number | null;
      nouvelExpireAt?: Date | null;
    },
  ): Promise<Sanction | null>;

  addJournalEntry(data: {
    groupId: string;
    type: ModerationJournalType;
    authorUserId: string;
    resumeJson: Record<string, unknown>;
    now: Date;
  }): Promise<ModerationJournalEntry>;

  listJournalForGroup(groupId: string): Promise<ModerationJournalEntry[]>;
}

// ---------------------------------------------------------------------------
// Slice 6 : Notifications et temps réel (SSE).
// Voir gan-harness/spec.md pour le détail des règles (R-16xx).
// ---------------------------------------------------------------------------

export interface NotificationRepository {
  /**
   * R-1610/1611 : notification non lue la plus récente pour
   * (userId, type, groupId, sujetId) — `sujetId` vaut `null` pour les types
   * qui n'en portent pas (ex. SANCTION_APPLIQUEE). `groupId` fait partie de
   * la clé de regroupement (décision d'implémentation documentée,
   * gan-harness/spec.md ne tranche que `type` + `sujetId` mais deux
   * notifications de groupes différents sans `sujetId` ne doivent jamais se
   * confondre). L'appelant applique ensuite `notificationLifecycle.isGroupable`
   * avec `now` pour décider d'incrémenter ou de créer une nouvelle ligne.
   */
  findLatestForGroupingKey(input: {
    userId: string;
    type: NotificationType;
    groupId: string;
    sujetId: string | null;
  }): Promise<Notification | null>;

  create(data: {
    userId: string;
    groupId: string;
    sujetId: string | null;
    type: NotificationType;
    titre: string;
    lienUrl: string;
    important: boolean;
    now: Date;
  }): Promise<Notification>;

  /**
   * R-1610/1611 : incrémente `groupedCount` et remplace `titre`, en rebasant
   * `createdAt`/`updatedAt` sur `now` (pour que la notification regroupée
   * remonte en tête du centre, comme la dernière activité connue). Remplace
   * aussi `lienUrl` par celui de l'événement le plus récent (itération 2,
   * correction d'un bug trouvé par l'évaluateur, R-1602) : un appui sur une
   * notification regroupée doit toujours renvoyer vers le dernier élément
   * concerné, jamais vers le premier qui a créé la ligne. Concurrence
   * optimiste : n'incrémente que si la ligne est toujours non lue au moment de
   * l'écriture (même famille de garde que `updateMembershipStatusIfCurrent`) ;
   * renvoie `null` si elle a été lue entre-temps (l'appelant doit alors créer
   * une nouvelle ligne plutôt que de regrouper sur une notification déjà vue).
   */
  incrementGroupIfUnread(id: string, data: { titre: string; lienUrl: string; now: Date }): Promise<Notification | null>;

  /**
   * R-1610/1611 (itération 3, correction de la course de regroupement, revue
   * #6) : encapsule ATOMIQUEMENT la séquence "lire l'existante -> décider ->
   * incrémenter ou créer" que `findLatestForGroupingKey` +
   * `incrementGroupIfUnread`/`create` appelés séparément par le service
   * laissaient racer. Deux appels concurrents pour la même clé de
   * regroupement (userId, type, groupId, sujetId) ne peuvent plus manquer
   * l'existence l'un de l'autre et créer deux notifications séparées au lieu
   * d'une regroupée.
   *
   * `isGroupable`/`renderTitre` restent des fonctions PURES fournies par
   * l'appelant (notificationService, qui les dérive de
   * `notificationLifecycle.isGroupable`/`renderTitre` + `now`/`actorLabel`/
   * `context`) : cette méthode ne fait que garantir l'atomicité de leur
   * application contre la table, jamais la logique de regroupement
   * elle-même (qui reste testable en isolation, sans accès base).
   */
  createOrIncrementGrouped(input: {
    userId: string;
    type: NotificationType;
    groupId: string;
    sujetId: string | null;
    lienUrl: string;
    important: boolean;
    now: Date;
    isGroupable: (existing: Notification) => boolean;
    renderTitre: (groupedCount: number) => string;
  }): Promise<Notification>;

  findById(id: string): Promise<Notification | null>;

  /**
   * Notification d'annonce IDEMPOTENTE : une seule par (personne, annonce) garantie par la base (unique).
   * `created: false` = elle existait déjà (rejeu d'une diffusion interrompue) : l'appelant ne doit pas la
   * ré-annoncer en temps réel ni la renvoyer à nouveau si son e-mail est déjà parti.
   */
  /**
   * Tranche 10 : notification IDEMPOTENTE par clé de déduplication (objet source + occurrence), unique par personne en base.
   * Généralise `createForAnnouncementOnce` : `created: false` = une diffusion précédente l'a déjà créée (rejeu).
   */
  createOnceByKey(input: {
    userId: string;
    groupId: string;
    type: NotificationType;
    dedupKey: string;
    titre: string;
    lienUrl: string;
    important: boolean;
    now: Date;
  }): Promise<{ notification: Notification; created: boolean }>;

  createForAnnouncementOnce(input: {
    userId: string;
    groupId: string;
    announcementId: string;
    titre: string;
    lienUrl: string;
    important: boolean;
    now: Date;
  }): Promise<{ notification: Notification; created: boolean }>;

  /** R-1601/1605 : centre de notifications, plus récent en tête ; filtre optionnel par groupe. */
  /** Du plus récent au plus ancien (ordre stable : date puis identifiant) ; `page` borne la lecture (jamais toute la table d'une personne). */
  listForUser(userId: string, groupId?: string | null, page?: { limit: number; offset: number }): Promise<Notification[]>;
  /** Nombre total de notifications de la personne (éventuellement d'un seul groupe), pour la pagination. */
  countForUser(userId: string, groupId?: string | null): Promise<number>;
  /**
   * « Tout lire » global en UNE requête : marque lues les notifications non lues des groupes où la personne est membre ACTIF et non
   * suspendue (les autres restent non lues). Retourne le nombre de lignes réellement touchées par CET appel.
   */
  markAllReadForActiveMemberships(userId: string, now: Date): Promise<number>;

  countUnreadForUser(userId: string): Promise<number>;

  /** R-1602 : marque lue, seulement si elle appartient à `userId` (jamais les notifications d'un autre). */
  markReadIfOwned(id: string, userId: string, now: Date): Promise<Notification | null>;

  /**
   * R-1603 : "Tout lire", protégé contre la double exécution concurrente par
   * un `updateMany` conditionnel (`luAt IS NULL`) — un second appel simultané
   * ne marque que les lignes encore non lues au moment de son exécution,
   * jamais d'erreur ni de double traitement. Renvoie le nombre de lignes
   * effectivement marquées par CET appel.
   *
   * `excludeGroupIds` (itération 2, correction Bug Critique #1 du feedback) :
   * quand `groupId` n'est pas précisé (portée globale, le chemin par défaut
   * du bouton "Tout lire" côté web), `notificationService.markAllRead`
   * calcule la liste des groupes où l'appelant n'est *pas* membre Actif
   * (suspendu, exclu, etc.) et les passe ici pour qu'ils soient exclus du
   * périmètre marqué lu — jamais la garde "membre Actif" n'est contournée en
   * omettant simplement `groupId`.
   */
  markAllReadForUser(userId: string, now: Date, groupId?: string | null, excludeGroupIds?: string[]): Promise<number>;

  /**
   * Marque lues (pour tous les destinataires) les notifications non lues d'un type donné dans un groupe.
   * Sert à « résoudre » une notification devenue sans objet (ex. toutes les demandes d'adhésion ont été annulées).
   * Renvoie le nombre de lignes touchées par CET appel.
   */
  markTypeReadForGroup(groupId: string, type: NotificationType, now: Date): Promise<number>;

  getPreference(userId: string): Promise<NotificationPreference | null>;

  upsertPreference(userId: string, canalEmail: NotificationCanalEmail, now: Date): Promise<NotificationPreference>;

  getGroupPreference(userId: string, groupId: string): Promise<GroupNotificationPreference | null>;

  listGroupPreferencesForUser(userId: string): Promise<GroupNotificationPreference[]>;

  upsertGroupPreference(
    userId: string,
    groupId: string,
    mode: GroupNotificationPreference["mode"],
    now: Date,
  ): Promise<GroupNotificationPreference>;

  markEmailSent(id: string, now: Date): Promise<void>;
}

// ---------------------------------------------------------------------------
// Slice 9 : annonces et bloc « À la une ».
// ---------------------------------------------------------------------------

export type AnnouncementListSection = "EN_COURS" | "ARCHIVEES" | "PROGRAMMEES" | "RETIREES";

export interface AnnouncementListFilter {
  groupId: string;
  section: AnnouncementListSection;
  projectId?: string;
  niveau?: AnnouncementLevel;
  /** Recherche par mot-clé (titre et texte), insensible à la casse ; les jokers LIKE (% et _) sont traités comme du texte. */
  q?: string;
  /** Programmées et retirées : réservées à l'auteur et aux administrateurs. */
  viewer: { userId: string; isAdministrator: boolean };
  now: Date;
  limit: number;
  offset: number;
}

export interface NewAnnouncementData {
  groupId: string;
  projectId: string | null;
  createdByUserId: string;
  titre: string;
  texte: string;
  niveau: AnnouncementLevel;
  publishAt: Date;
  endsAt: Date | null;
  readConfirmationRequired: boolean;
  now: Date;
}

export interface AnnouncementQuota {
  authorSince: Date;
  authorMax: number;
  /** Annonce Urgent : plafond du groupe sur la période. */
  urgentGroup?: { since: Date; max: number };
}

export interface AnnouncementPatch {
  titre?: string;
  texte?: string;
  niveau?: AnnouncementLevel;
  projectId?: string | null;
  publishAt?: Date;
  endsAt?: Date | null;
  readConfirmationRequired?: boolean;
}

export interface AnnouncementRepository {
  create(data: NewAnnouncementData): Promise<Announcement>;

  /**
   * Création SOUS plafond, atomique : verrou consultatif par auteur (et par groupe pour l'Urgent) pendant le contrôle ET
   * l'écriture, pour que des créations parallèles ne dépassent jamais le plafond.
   */
  createWithinQuota(data: NewAnnouncementData, quota: AnnouncementQuota): Promise<{ created: Announcement } | { exceeded: "AUTHOR" | "URGENT_GROUP" }>;

  findById(id: string): Promise<Announcement | null>;

  /** Optimiste : ne modifie que si l'annonce n'est pas retirée ; `null` sinon (aucune écriture). */
  updateIfNotRetired(id: string, patch: AnnouncementPatch, now: Date): Promise<Announcement | null>;

  /** Optimiste : retire une seule fois ; `null` si elle est déjà retirée. `byUserId = null` : retrait par le système. */
  retireIfActive(id: string, byUserId: string | null, now: Date): Promise<Announcement | null>;

  /** Épingle (date) ou désépingle (`null`) ; `null` si l'annonce est retirée. */
  setPinnedIfNotRetired(id: string, pinnedAt: Date | null, now: Date): Promise<Announcement | null>;

  list(filter: AnnouncementListFilter): Promise<{ items: Announcement[]; total: number }>;

  /** Annonces EN COURS du groupe (publiée, non retirée, non terminée), au plus `take`, la plus récente d'abord. */
  listCurrentForGroup(groupId: string, now: Date, take: number): Promise<Announcement[]>;

  /**
   * Revendication ATOMIQUE de la diffusion : pose `notifyClaimedAt = now` seulement si l'annonce est publiée
   * (`publishAt <= now`), non retirée, non terminée, jamais notifiée (`notifiedAt` vide) ET sans revendication
   * plus récente que `retryAfterMs` ; `null` sinon. Deux appels concurrents ne peuvent jamais la revendiquer
   * ensemble ; une revendication expirée (crash du travailleur) peut être reprise.
   */
  claimNotification(id: string, now: Date, retryAfterMs: number): Promise<Announcement | null>;

  /** Fin de la diffusion : pose `notifiedAt` si la revendication `claimedAt` est toujours la nôtre ; `false` sinon. */
  completeNotification(id: string, claimedAt: Date, now: Date): Promise<boolean>;

  /** Abandonne la revendication `claimedAt` (échec total) pour qu'une nouvelle tentative puisse la reprendre aussitôt. */
  releaseNotificationClaim(id: string, claimedAt: Date): Promise<void>;

  /** Annonces dues jamais notifiées, sans revendication récente (reprise `retryAfterMs`) : filet de sécurité. */
  listDueUnnotified(now: Date, limit: number, retryAfterMs: number): Promise<Announcement[]>;

  /** Upsert idempotent d'une vue (n'écrase pas la première date). */
  recordView(announcementId: string, userId: string, now: Date): Promise<void>;

  /** Confirmation idempotente ; `true` si CET appel l'a créée. */
  confirmRead(announcementId: string, userId: string, now: Date): Promise<boolean>;

  countViews(announcementId: string): Promise<number>;

  listConfirmedUserIds(announcementId: string): Promise<string[]>;

  /** Parmi `announcementIds`, ceux que `userId` a confirmés (une seule requête). */
  listConfirmedAmong(announcementIds: string[], userId: string): Promise<Set<string>>;

  /** Annonces Urgent créées dans le groupe strictement après `since` (retirées comprises) : plafond de débit. */
  countUrgentCreatedSince(groupId: string, since: Date): Promise<number>;

  /** Annonces créées par cet auteur strictement après `since` (retirées comprises) : plafond de débit. */
  countCreatedByAuthorSince(userId: string, since: Date): Promise<number>;

  /** Annonces urgentes dont la notification a été émise depuis `since` (R-1022). */
  countUrgentNotifiedSince(groupId: string, since: Date): Promise<number>;
}

// ---------------------------------------------------------------------------
// Slice 10 : événements et agenda.
// ---------------------------------------------------------------------------

export type EventListSection = "A_VENIR" | "PASSES" | "MOIS" | "PROPOSITIONS";

export interface EventListFilter {
  groupId: string;
  section: EventListSection;
  /** Section MOIS : événements qui chevauchent [from, to[ (début avant `to` et fin après `from`). */
  month?: { from: Date; to: Date };
  projectId?: string;
  categorie?: EventCategory;
  /** Propositions : les administrateurs/modérateurs voient toutes celles du groupe, les autres seulement les leurs. */
  viewer: { userId: string; isManager: boolean };
  now: Date;
  limit: number;
  offset: number;
}

export interface NewEventData {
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
  placesMax: number | null;
  repondreAvant: Date | null;
  listeAttenteActive: boolean;
  visibiliteParticipants: EventParticipantsVisibility;
  personnesMax: number;
  /** PROPOSE (membre simple) ou PUBLIE (administrateur/modérateur). */
  status: "PROPOSE" | "PUBLIE";
  /** Rappel de la veille (PUBLIE seulement), `null` si l'heure est déjà passée. */
  rappelAt: Date | null;
  /** Passerelle sondage -> événement : si un événement porte déjà cette clé, il est RENVOYÉ (aucun doublon, même en parallèle). */
  sourcePollId?: string;
  now: Date;
}

export interface EventQuota {
  /** Événements créés ou proposés par l'auteur strictement après cet instant : au plus `max`. */
  since: Date;
  max: number;
  /** Propositions encore PROPOSE de l'auteur : au plus `maxOpenProposals` (propositions de membres seulement). */
  maxOpenProposals?: number;
}

export interface EventPatch {
  projectId?: string | null;
  titre?: string;
  description?: string | null;
  categorie?: EventCategory;
  startsAt?: Date;
  endsAt?: Date | null;
  lieu?: string | null;
  inscriptionActive?: boolean;
  placesMax?: number | null;
  repondreAvant?: Date | null;
  listeAttenteActive?: boolean;
  visibiliteParticipants?: EventParticipantsVisibility;
  personnesMax?: number;
  status?: EventStoredStatus;
  organizerUserId?: string;
  motifRefus?: string | null;
  motifAnnulation?: string | null;
  annuleAt?: Date | null;
  /** Replanifie le rappel : remet à zéro l'envoi et la revendication (nouvelle date = nouveau rappel). */
  rappelAt?: Date | null;
  /** Incrémente la révision à notifier (+1) et enregistre le type et le détail de l'avis. */
  notice?: { kind: EventNoticeKind; detail: EventNoticeDetail | null };
  /** Avec `notice` : pas de diffusion avant cet instant (fenêtre de calme des modifications) ; absent = tout de suite. */
  noticeDueAt?: Date | null;
  /** Plafond d'avis de modification par heure : début de la fenêtre et nombre d'avis déjà créés dedans. */
  noticeBudget?: { since: Date; count: number };
}

export interface EventResponseWrite {
  userId: string;
  reponse: EventResponseKind;
  personnes: number;
  respondedAt: Date;
  /** Vrai : la personne vient d'être promue depuis la liste d'attente (pose `promuAt`, efface `promuNotifieAt`). */
  promotedAt?: Date | null;
}

/**
 * Opérations exécutées SOUS le verrou consultatif de l'événement (une transaction en base) : la lecture des
 * réponses, la décision (domaine pur) et l'écriture sont atomiques pour un même événement.
 */
export interface EventSeatTx {
  /** Relit l'événement sous le verrou (limite de places, statut à jour). */
  findEvent(): Promise<CalendarEvent | null>;
  listResponses(): Promise<CalendarEventResponse[]>;
  upsertResponse(write: EventResponseWrite): Promise<CalendarEventResponse>;
  /** Supprime la réponse de `userId` (retrait par un organisateur, départ du groupe) ; `null` s'il n'y en avait pas. */
  deleteResponse(userId: string): Promise<CalendarEventResponse | null>;
  /** Mise à jour conditionnelle au statut stocké (voir `EventRepository.updateIfStatus`). */
  updateIfStatus(allowed: EventStoredStatus[], patch: EventPatch, now: Date): Promise<CalendarEvent | null>;
}

export interface EventSeatTotals {
  /** Personnes inscrites (VIENT), en liste d'attente (EN_ATTENTE) et « peut-être » (PEUT_ETRE). */
  vient: number;
  peutEtre: number;
  enAttente: number;
  /** Nombre de réponses (personnes distinctes) par catégorie. */
  reponsesVient: number;
  reponsesPeutEtre: number;
  reponsesEnAttente: number;
}

export interface EventRepository {
  create(data: NewEventData): Promise<CalendarEvent>;

  /**
   * Création SOUS plafond, atomique : verrou consultatif par auteur pendant le contrôle (créations de l'heure, et
   * propositions ouvertes) ET l'écriture ; des créations parallèles ne dépassent jamais le plafond.
   */
  createWithinQuota(data: NewEventData, quota: EventQuota): Promise<{ created: CalendarEvent } | { exceeded: "HOURLY" | "OPEN_PROPOSALS" }>;

  findById(id: string): Promise<CalendarEvent | null>;

  /** Optimiste : n'écrit que si le statut stocké est l'un de `allowed` ; `null` sinon (aucune écriture). */
  updateIfStatus(id: string, allowed: EventStoredStatus[], patch: EventPatch, now: Date): Promise<CalendarEvent | null>;

  /** Événements publiés à venir du groupe où `userId` a une réponse (libération des places d'un membre parti). */
  listUpcomingEventIdsWithResponseOf(groupId: string, userId: string, now: Date): Promise<string[]>;
  /** Réponses à des événements publiés à venir dont l'auteur n'est plus membre ACTIF du groupe (filet périodique). */
  listInactiveResponders(now: Date, limit: number): Promise<Array<{ eventId: string; groupId: string; userId: string }>>;

  /** Supprime une proposition encore en attente (retrait par son auteur) ; `false` si elle a été décidée entre-temps. */
  deleteProposalIfPending(id: string): Promise<boolean>;

  /** Exécute `fn` sous le verrou consultatif de l'événement (`pg_advisory_xact_lock`), en une transaction. */
  withSeatLock<T>(eventId: string, fn: (tx: EventSeatTx) => Promise<T>): Promise<T>;

  list(filter: EventListFilter): Promise<{ items: CalendarEvent[]; total: number }>;

  /** Prochain événement publié (non terminé) du groupe, pour « À la une ». */
  nextForGroup(groupId: string, now: Date): Promise<CalendarEvent | null>;

  /** Événements créés ou proposés par cet auteur strictement après `since` : plafond de débit. */
  countCreatedByAuthorSince(userId: string, since: Date): Promise<number>;

  // Avis (publication, modification, annulation, proposition, décision) — mêmes garanties que les annonces.
  /** Revendique l'avis de la révision courante si elle n'est pas encore diffusée ni revendiquée récemment ; `null` sinon. */
  claimNotice(id: string, now: Date, retryAfterMs: number): Promise<CalendarEvent | null>;
  /** Marque la révision `revision` diffusée si la revendication `claimedAt` est toujours la nôtre. */
  completeNotice(id: string, claimedAt: Date, revision: number): Promise<boolean>;
  /** Libère la revendication après un échec (total ou partiel) et compte la tentative (`noticeAttempts`). */
  releaseNoticeClaim(id: string, claimedAt: Date): Promise<void>;
  listNoticePending(now: Date, limit: number, retryAfterMs: number): Promise<CalendarEvent[]>;

  // Rappel de la veille.
  /** Revendique le rappel s'il est dû (publié, `rappelAt <= now`, événement pas commencé, jamais envoyé) ; `null` sinon. */
  claimReminder(id: string, now: Date, retryAfterMs: number): Promise<CalendarEvent | null>;
  completeReminder(id: string, claimedAt: Date, now: Date): Promise<boolean>;
  releaseReminderClaim(id: string, claimedAt: Date): Promise<void>;
  listReminderDue(now: Date, limit: number, retryAfterMs: number): Promise<CalendarEvent[]>;

  // Réponses.
  listResponses(eventId: string): Promise<CalendarEventResponse[]>;
  findResponse(eventId: string, userId: string): Promise<CalendarEventResponse | null>;
  /** Réponses de `userId` à plusieurs événements (une requête). */
  findResponsesOfUser(eventIds: string[], userId: string): Promise<Map<string, CalendarEventResponse>>;
  /** Totaux par événement (une requête). */
  totalsFor(eventIds: string[]): Promise<Map<string, EventSeatTotals>>;

  // Promotions depuis la liste d'attente : notification à reprendre après un crash.
  listPendingPromotions(promotedBefore: Date, limit: number): Promise<CalendarEventResponse[]>;
  markPromotionNotified(eventId: string, userId: string, promuAt: Date, now: Date): Promise<void>;
  /** Compte un échec de notification de promotion (ordre du balayage, abandon après N échecs). */
  recordPromotionFailure(eventId: string, userId: string, promuAt: Date): Promise<void>;
}

// ---------------------------------------------------------------------------
// Tranche 11 : sondages rapides.
// ---------------------------------------------------------------------------

export type PollListSection = "EN_COURS" | "TERMINES";

export interface PollListFilter {
  groupId: string;
  section: PollListSection;
  projectId?: string;
  format?: PollFormat;
  now: Date;
  limit: number;
  offset: number;
}

export interface NewPollData {
  groupId: string;
  projectId: string | null;
  createdByUserId: string;
  question: string;
  format: PollFormat;
  multiple: boolean;
  anonyme: boolean;
  resultatsApresReponse: boolean;
  /** Seuil de répondants des résultats anonymes (copie du réglage du groupe, figée). */
  anonMinRespondents: number;
  endsAt: Date;
  /** Rappel 24 h avant l'échéance, `null` si cet instant est déjà passé. */
  reminderAt: Date | null;
  options: Array<{ label: string | null; startsAt: Date | null; endsAt: Date | null }>;
  now: Date;
}

export interface PollQuota {
  /** Sondages créés par l'auteur strictement après cet instant : au plus `max`. */
  since: Date;
  max: number;
  /** Plafonds PAR GROUPE : sondages EN COURS, et sondages créés depuis `daySince` (terminés compris). */
  groupOpenMax: number;
  groupDayMax: number;
  daySince: Date;
  /** Instant de référence pour décider « en cours » (fin > now). */
  now: Date;
}

/** Les trois diffusions d'un sondage, chacune avec sa revendication atomique puis sa marque posée APRÈS l'émission. */
export type PollDeliveryStage = "publish" | "reminder" | "results";

export type PollSaveOutcome = "SAVED" | "CLOSED";

export interface PollRepository {
  /** Création SOUS plafond, atomique (verrou consultatif par auteur pendant le contrôle ET l'écriture). */
  createWithinQuota(data: NewPollData, quota: PollQuota): Promise<{ created: Poll; options: PollOption[] } | { exceeded: "HOURLY" | "GROUP_OPEN" | "GROUP_DAY" }>;

  findById(id: string): Promise<Poll | null>;
  listOptions(pollId: string): Promise<PollOption[]>;
  listOptionsFor(pollIds: string[]): Promise<Map<string, PollOption[]>>;
  list(filter: PollListFilter): Promise<{ items: Poll[]; total: number }>;
  /** Sondages EN COURS d'un groupe (non terminés), au plus `take`, le plus récent d'abord. */
  listCurrentForGroup(groupId: string, now: Date, take: number): Promise<Poll[]>;

  /** Clôture anticipée : `null` si le sondage est déjà terminé (échéance atteinte ou déjà clôturé). */
  closeIfOpen(id: string, byUserId: string, now: Date): Promise<Poll | null>;

  /**
   * Enregistre la réponse d'UNE personne (verrou consultatif, sondage relu et refusé s'il est terminé : échéance, clôture,
   * horloge de la base) :
   *  - sondage NOMINATIF : participation + lignes `PollAnswer`, remplacées en bloc, dans UNE transaction ;
   *  - sondage ANONYME : le choix est chiffré par le dépôt (enveloppe) et écrit - ou remplacé - dans la ligne de participation :
   *    AUCUN bulletin clair n'existe avant la clôture. Un ancien bulletin clair de la personne (sondage commencé avant les
   *    enveloppes) est supprimé dans la même transaction.
   */
  saveAnswer(input: { pollId: string; userId: string; anonymous: boolean; lines: PollLine[]; now: Date }): Promise<PollSaveOutcome>;

  /**
   * Scelle un sondage anonyme TERMINÉ, dans UNE transaction : déchiffre toutes les enveloppes (membres et personnes extérieures),
   * insère les bulletins dans un ordre aléatoire avec des identifiants aléatoires, puis vide les enveloppes. Idempotent ;
   * `false` si rien à faire. Une enveloppe illisible (clé perdue) fait ÉCHOUER le scellement sans rien écrire.
   */
  sealBallots(pollId: string, now: Date): Promise<boolean>;

  /** Réponse de la personne (pour préremplir le formulaire) ; `null` si elle n'a pas répondu ou si l'enveloppe est illisible. */
  findOwnAnswer(input: { pollId: string; userId: string; anonymous: boolean }): Promise<PollLine[] | null>;

  /**
   * Conversion des sondages anonymes EN COURS commencés avant les enveloppes : leurs bulletins clairs deviennent des enveloppes
   * (un sondage par transaction, idempotent). Renvoie le nombre de participations converties.
   */
  convertLegacyBallots(now: Date): Promise<number>;

  /** Parmi `pollIds`, ceux auxquels `userId` a répondu (une requête). */
  participatedAmong(pollIds: string[], userId: string): Promise<Set<string>>;
  /** Identifiants des personnes ayant répondu à ce sondage (une requête) : qui, jamais quoi. */
  listParticipantIds(pollId: string): Promise<Set<string>>;
  /** Nombre de personnes ayant répondu, par sondage (une requête). Les réponses d'un membre parti restent comptées (sondage indicatif, historique). */
  countParticipants(pollIds: string[]): Promise<Map<string, number>>;
  /**
   * Nombre de RÉPONDANTS d'après le contenu (dénominateur des pourcentages) : anonyme = nombre de bulletins (ils survivent à la
   * suppression d'un compte), nominatif = personnes distinctes ayant au moins une ligne de réponse.
   */
  countRespondents(pollId: string, anonymous: boolean): Promise<number>;
  /** Totaux par (option, valeur) : AUCUNE information sur les personnes, nominatif ou anonyme. */
  tally(pollId: string, anonymous: boolean): Promise<PollTallyRow[]>;
  /** Réponses nominatives (sondage nominatif seulement). */
  listNominativeAnswers(pollId: string): Promise<Array<{ userId: string; optionId: string; value: PollAnswerValue }>>;

  countCreatedByAuthorSince(userId: string, since: Date): Promise<number>;

  /**
   * Passerelles : rattache le sujet de débat / l'événement créé depuis ce sondage. Idempotent : `true` seulement pour l'appel qui
   * a posé le lien (le sujet / l'événement lui-même est protégé des doublons par sa clé `sourcePollId` unique, voir
   * `SujetRepository.createSujet` et `EventRepository.createWithinQuota`). Aucune transaction n'est tenue pendant l'appel au
   * service externe.
   */
  linkDebat(pollId: string, sujetId: string): Promise<boolean>;
  linkEvenement(pollId: string, eventId: string): Promise<boolean>;

  // Diffusions (publication, rappel, résultats) : mêmes garanties que les annonces et les événements.
  /** Revendication ATOMIQUE de l'étape si elle est due et jamais terminée (ni revendiquée depuis moins de `retryAfterMs`) ; `null` sinon. */
  claimDelivery(stage: PollDeliveryStage, id: string, now: Date, retryAfterMs: number): Promise<Poll | null>;
  /** Marque l'étape terminée si la revendication `claimedAt` est toujours la nôtre. */
  completeDelivery(stage: PollDeliveryStage, id: string, claimedAt: Date, now: Date): Promise<boolean>;
  /** Libère la revendication après un échec et compte la tentative. */
  releaseDeliveryClaim(stage: PollDeliveryStage, id: string, claimedAt: Date): Promise<void>;
  /** Abandonne la publication et le rappel des sondages déjà TERMINÉS (marque posée à leur fin) ; renvoie le nombre d'étapes abandonnées. */
  abandonEndedStages(now: Date): Promise<number>;
  /** Sondages dont l'étape est due, jamais terminée, sans revendication récente (filet du balayage). */
  listDeliveryDue(stage: PollDeliveryStage, now: Date, limit: number, retryAfterMs: number): Promise<Poll[]>;
}
