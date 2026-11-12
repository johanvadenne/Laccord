/**
 * Contrat partagé entre l'API (Hono) et le web (SvelteKit).
 *
 * Ce module ne dépend ni de Prisma ni de Node (aucun accès disque ou
 * réseau) : il peut être importé tel quel depuis `web/`, pour que les deux
 * côtés valident exactement les mêmes formes de données (pas de `any`, pas
 * de divergence de schéma entre le client et le serveur).
 */
import { z } from "@hono/zod-openapi";
import { deletionStatusSchema, displayNameSchema, preferencesResponseSchema } from "./contractAccount";
import { hasLineBreak, hasTab, hasUnsafeTextChars } from "./domain/textSafety";

export { hasLineBreak, hasTab, hasUnsafeTextChars };
// Fuseau du groupe (Europe/Paris) : une seule implémentation, partagée par l'API et le web.
export { EVENT_TIME_ZONE, parisLocalKind, parisLocalToUtc, parisParts } from "./domain/parisTime";
export type { ParisLocalKind, ParisParts } from "./domain/parisTime";
// Visibilité des participants par défaut selon la catégorie : une seule règle pour l'API et le formulaire web.
export { defaultVisibility } from "./domain/eventValidation";

export const emailSchema = z
  .string()
  .trim()
  .min(3)
  .max(254)
  .email("L'adresse doit contenir un @ et un domaine valide.");

export const sixDigitCodeSchema = z
  .string()
  .trim()
  .regex(/^[0-9]{6}$/, "Le code doit contenir exactement 6 chiffres.");

// displayNameSchema : défini dans contractAccount.ts (évite un import circulaire), réexporté par `export *` ci-dessous.

export const groupNameSchema = z
  .string()
  .trim()
  .min(2, "Le nom du groupe doit contenir au moins 2 caractères.")
  .max(120, "Le nom du groupe est trop long (120 caractères maximum).");

export const requestCodeBodySchema = z.object({
  email: emailSchema,
  invitationToken: z.string().optional(),
});
export type RequestCodeBody = z.infer<typeof requestCodeBodySchema>;

export const requestCodeResponseSchema = z.object({
  message: z.string(),
});
export type RequestCodeResponse = z.infer<typeof requestCodeResponseSchema>;

export const verifyCodeBodySchema = z.object({
  email: emailSchema,
  code: sixDigitCodeSchema,
});
export type VerifyCodeBody = z.infer<typeof verifyCodeBodySchema>;

export const sessionResponseSchema = z.object({
  isNewUser: z.boolean(),
  invitationToken: z.string().nullable(),
});
export type SessionResponse = z.infer<typeof sessionResponseSchema>;

export const verifyLinkQuerySchema = z.object({
  token: z.string().min(1),
});

export const verifyLinkInfoResponseSchema = z.object({
  valid: z.literal(true),
  email: z.string(),
});
export type VerifyLinkInfoResponse = z.infer<typeof verifyLinkInfoResponseSchema>;

export const consumeLinkBodySchema = z.object({
  token: z.string().min(1),
});
export type ConsumeLinkBody = z.infer<typeof consumeLinkBodySchema>;

export const completeProfileBodySchema = z.object({
  name: displayNameSchema,
});
export type CompleteProfileBody = z.infer<typeof completeProfileBodySchema>;

export const membershipSummarySchema = z.object({
  membershipId: z.string(),
  groupId: z.string(),
  groupName: z.string(),
  role: z.enum(["ADMINISTRATEUR", "MODERATEUR", "MEMBRE"]),
  status: z.enum(["INVITE", "EN_ATTENTE", "ACTIF", "SUSPENDU", "PARTI"]),
});
export type MembershipSummary = z.infer<typeof membershipSummarySchema>;

export const meResponseSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string().nullable(),
  memberships: z.array(membershipSummarySchema),
  /** Tranche 15 : préférences d'affichage (thème, palette, bulles) et explications vues, lues avec le profil (aucun appel de plus). */
  preferences: preferencesResponseSchema.optional(),
  /** Tranche 15 : suppression du compte demandée (la session ne peut alors plus qu'annuler) ; absent ou null sinon. */
  suppression: deletionStatusSchema.nullable().optional(),
});
export type MeResponse = z.infer<typeof meResponseSchema>;

export const authMeResponseSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string().nullable(),
  /** Session courante (libellé d'appareil et dates ; jamais le jeton). */
  session: z.object({ id: z.string(), device: z.string(), createdAt: z.string(), lastSeenAt: z.string(), expiresAt: z.string() }),
});
export type AuthMeResponse = z.infer<typeof authMeResponseSchema>;

export const authSessionSchema = z.object({
  /** Identifiant de la LIGNE de session (sert à la révoquer) ; ce n'est pas le jeton du cookie. */
  id: z.string(),
  device: z.string(),
  createdAt: z.string(),
  lastSeenAt: z.string(),
  expiresAt: z.string(),
  current: z.boolean(),
});
export const authSessionsResponseSchema = z.object({ sessions: z.array(authSessionSchema) });
export type AuthSessionsResponse = z.infer<typeof authSessionsResponseSchema>;

export const createGroupBodySchema = z.object({
  name: groupNameSchema,
});
export type CreateGroupBody = z.infer<typeof createGroupBodySchema>;

export const groupResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  role: z.enum(["ADMINISTRATEUR", "MODERATEUR", "MEMBRE"]),
  status: z.enum(["INVITE", "EN_ATTENTE", "ACTIF", "SUSPENDU", "PARTI"]),
  anonymatMode: z.enum(["NOMINATIF", "ANONYME", "MIXTE"]).optional(),
  seuilMasquageAuto: z.number().optional(),
  /** Tranche 15 (R-1242) : le groupe exige un nom et un prénom (pas de nom par groupe). */
  nomPrenomExiges: z.boolean().optional(),
});
export type GroupResponse = z.infer<typeof groupResponseSchema>;

export const updateGroupAnonymatModeBodySchema = z.object({ mode: z.enum(["NOMINATIF", "ANONYME", "MIXTE"]) });
export type UpdateGroupAnonymatModeBody = z.infer<typeof updateGroupAnonymatModeBodySchema>;

export const updateSeuilMasquageAutoBodySchema = z.object({ seuil: z.number().int().min(1).max(50) });
export type UpdateSeuilMasquageAutoBody = z.infer<typeof updateSeuilMasquageAutoBodySchema>;

export const groupsListResponseSchema = z.array(groupResponseSchema);

// ---------------------------------------------------------------------------
// Slice 8 : accueil, groupes épinglés, quitter / annuler / refuser une adhésion.
// ---------------------------------------------------------------------------

export const homeIndicatorSchema = z.object({
  type: z.enum(["ACTION", "NOUVEAUTE", "AUCUN"]),
  compte: z.number().int(),
  /** Texte de la bulle : « 99+ » au-delà de 99 (R-231). */
  affichage: z.string(),
  /** Équivalent texte accessible (« 2 actions attendues »), jamais porté par la couleur seule. */
  texte: z.string(),
});

export const homeInfoLineSchema = z.object({
  type: z.enum(["ACTION", "EVENEMENT", "AUCUNE", "ATTENTE", "REFUS", "SUSPENSION"]),
  texte: z.string(),
  echeance: z.string().nullable(),
});

export const homeGroupSchema = z.object({
  groupId: z.string(),
  name: z.string(),
  type: z.string(),
  role: z.enum(["ADMINISTRATEUR", "MODERATEUR", "MEMBRE"]),
  status: z.enum(["ACTIF", "SUSPENDU", "EN_ATTENTE", "REFUSE"]),
  epingle: z.boolean(),
  positionEpingle: z.number().int().nullable(),
  nouveautes: z.number().int(),
  actionsAttendues: z.number().int(),
  indicateur: homeIndicatorSchema,
  ligneInfo: homeInfoLineSchema,
  derniereActiviteAt: z.string().nullable(),
});
export type HomeGroupResponse = z.infer<typeof homeGroupSchema>;

export const homeResponseSchema = z.object({
  groupes: z.array(homeGroupSchema),
  generatedAt: z.string(),
});
export type HomeResponse = z.infer<typeof homeResponseSchema>;

/** Tranche 18 : une action de la liste « À faire maintenant ». Le web construit le lien à partir des identifiants. */
export const todoActionSchema = z.object({
  /** Stable : type + objet visé (le groupe pour les actions agrégées ADHESION et EVENEMENT_VALIDATION). */
  id: z.string(),
  kind: z.enum(["VOTE_FINAL", "VOTE_INTERET", "RESPONSABLE", "ADHESION", "ANNONCE_LECTURE", "EVENEMENT_REPONSE", "EVENEMENT_VALIDATION", "SONDAGE_REPONSE"]),
  groupId: z.string(),
  groupName: z.string(),
  projectId: z.string().nullable(),
  projectName: z.string().nullable(),
  sujetId: z.string().nullable(),
  announcementId: z.string().nullable(),
  eventId: z.string().nullable(),
  pollId: z.string().nullable(),
  /** Texte produit par un membre ou un animateur, tel que stocké (vide pour les actions agrégées). */
  title: z.string(),
  /** Phrase d'état (« Vote : …, se termine demain »). */
  libelle: z.string(),
  echeance: z.string().nullable(),
  /** 1, sauf pour les actions agrégées (nombre de demandes ou de propositions). */
  count: z.number().int(),
  /** Annonce de niveau Urgent à confirmer. */
  urgent: z.boolean(),
});
export type TodoActionDto = z.infer<typeof todoActionSchema>;

export const todoResponseSchema = z.object({
  /** Du plus urgent au moins urgent (ordre de l'accueil). */
  actions: z.array(todoActionSchema),
  /** Somme des `count` : égale à la somme des `actionsAttendues` de `GET /accueil`. */
  total: z.number().int(),
  nouveautes: z.array(z.object({ groupId: z.string(), groupName: z.string(), count: z.number().int() })),
  generatedAt: z.string(),
});
export type TodoResponse = z.infer<typeof todoResponseSchema>;

export const participantSchema = z.object({
  userId: z.string(),
  /** Nom affiché dans le groupe (nom choisi, sinon nom principal). */
  name: z.string().nullable(),
  /** R-1303 : nom principal du compte, visible des seuls administrateurs et seulement s'il diffère du nom affiché. */
  principalName: z.string().nullable().optional(),
  role: z.enum(["ADMINISTRATEUR", "MODERATEUR", "MEMBRE"]),
  /** Tranche 17 : suspension en cours (sanction non expirée) : la personne ne peut pas recevoir de rôle et un administrateur suspendu n'est pas compté. */
  suspended: z.boolean(),
});
export type ParticipantDto = z.infer<typeof participantSchema>;
export const participantsResponseSchema = z.array(participantSchema);

export const projectActionSchema = z.object({
  kind: z.enum(["VOTE_FINAL", "VOTE_INTERET", "RESPONSABLE"]),
  sujetId: z.string(),
  title: z.string(),
  libelle: z.string(),
  bouton: z.string(),
  echeance: z.string().nullable(),
});
export type ProjectActionDto = z.infer<typeof projectActionSchema>;
export const projectActionsResponseSchema = z.array(projectActionSchema);

export const pinResponseSchema = z.object({ groupId: z.string(), epingle: z.boolean() });
export const pinMoveResponseSchema = z.object({ groupId: z.string(), moved: z.boolean() });
export const leaveGroupResponseSchema = z.object({ groupId: z.string(), status: z.literal("PARTI") });
export const groupActionResponseSchema = z.object({ groupId: z.string() });

/** Tranche 17 : les trois rôles du doc §4.2 (aucun autre). */
export const membershipRoleSchema = z.enum(["ADMINISTRATEUR", "MODERATEUR", "MEMBRE"]);
export const changeMemberRoleBodySchema = z.object({ role: membershipRoleSchema });
export type ChangeMemberRoleBody = z.infer<typeof changeMemberRoleBodySchema>;
export const changeMemberRoleResponseSchema = z.object({
  userId: z.string(),
  role: membershipRoleSchema,
  previousRole: membershipRoleSchema,
});
export type ChangeMemberRoleResponse = z.infer<typeof changeMemberRoleResponseSchema>;
export const transferAdministrationBodySchema = z.object({ userId: z.string().trim().min(1).max(64) });
export type TransferAdministrationBody = z.infer<typeof transferAdministrationBodySchema>;
export const transferAdministrationResponseSchema = z.object({
  userId: z.string(),
  role: z.literal("ADMINISTRATEUR"),
  previousRole: membershipRoleSchema,
  /** Rôle pris par l'ancien administrateur (l'appelant) : MODERATEUR par défaut. */
  formerAdministratorRole: membershipRoleSchema,
});
export type TransferAdministrationResponse = z.infer<typeof transferAdministrationResponseSchema>;

export const createInvitationResponseSchema = z.object({
  id: z.string(),
  token: z.string(),
  url: z.string(),
  expiresAt: z.string().nullable(),
});
export type CreateInvitationResponse = z.infer<typeof createInvitationResponseSchema>;

/** Tranche 19 : lien d'invitation ACTIF (administrateur). Aucune information sur les personnes qui l'ont utilisé. */
export const activeInvitationSchema = z.object({
  id: z.string(),
  url: z.string(),
  expiresAt: z.string().nullable(),
  createdAt: z.string(),
});
export const activeInvitationsResponseSchema = z.array(activeInvitationSchema);
export type ActiveInvitation = z.infer<typeof activeInvitationSchema>;

export const invitationPublicInfoResponseSchema = z.object({
  groupId: z.string(),
  groupName: z.string(),
});
export type InvitationPublicInfoResponse = z.infer<typeof invitationPublicInfoResponseSchema>;

export const joinResponseSchema = z.object({
  membershipId: z.string(),
  status: z.enum(["INVITE", "EN_ATTENTE", "ACTIF", "SUSPENDU", "PARTI"]),
});
export type JoinResponse = z.infer<typeof joinResponseSchema>;

export const membershipRequestItemSchema = z.object({
  membershipId: z.string(),
  userId: z.string(),
  userName: z.string().nullable(),
  /** R-1303 : nom principal du compte, seulement s'il diffère du nom choisi dans le groupe (le demandeur est un ancien membre). */
  principalName: z.string().nullable().optional(),
  createdAt: z.string(),
});
export type MembershipRequestItem = z.infer<typeof membershipRequestItemSchema>;

export const membershipRequestsResponseSchema = z.array(membershipRequestItemSchema);

export const validateMembershipResponseSchema = z.object({
  membershipId: z.string(),
  status: z.literal("ACTIF"),
});

/**
 * Résolution userId -> nom affiché pour les membres d'un groupe (R-25 : pas
 * d'anonymisation dans cette tranche, toute contribution affiche le nom de
 * son auteur). Accessible à tout membre Actif du groupe.
 */
export const groupMemberNameSchema = z.object({
  userId: z.string(),
  /** Nom affiché dans le groupe (nom choisi dans le groupe, sinon nom principal ; « Ancien membre » pour un compte supprimé). */
  name: z.string().nullable(),
  /** R-1303 : nom principal, pour les seuls administrateurs et seulement s'il diffère du nom affiché. */
  principalName: z.string().nullable().optional(),
  /** Une fiche existe pour cette personne (membre actif ou suspendu d'un compte non supprimé) ; jamais pour un ancien membre. */
  linkable: z.boolean().optional(),
});
export type GroupMemberName = z.infer<typeof groupMemberNameSchema>;
export const groupMemberNamesResponseSchema = z.array(groupMemberNameSchema);

export const errorResponseSchema = z.object({
  error: z.string(),
  message: z.string(),
  /** Présent sur les erreurs de validation (INVALID_INPUT) : un élément par champ refusé. */
  fields: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
// Tranche 12 : accès des personnes extérieures (schémas dans leur propre module).
export * from "./contractExternal";
export * from "./contractAccount";

// ---------------------------------------------------------------------------
// Slice 2a : Projet, cycle de vie du Sujet (jusqu'à Débat), Argument, Question.
// ---------------------------------------------------------------------------

export const sujetStatusSchema = z.enum([
  "EN_ATTENTE_VALIDATION",
  "PROPOSE",
  "VOTE_INTERET",
  "DEBAT",
  "RELECTURE",
  "VOTE_FINAL",
  "VALIDE",
  "REFUSE_AU_VOTE",
  "REALISATION",
  "TERMINE",
  "PAS_RETENU",
  "REFUSE",
]);

export const projectNameSchema = z
  .string()
  .trim()
  .min(2, "Le nom du projet doit contenir au moins 2 caractères.")
  .max(120, "Le nom du projet est trop long (120 caractères maximum).");

export const createProjectBodySchema = z.object({
  name: projectNameSchema,
  pourquoi: z.string().trim().max(2000).optional(),
  quoi: z.string().trim().max(2000).optional(),
  qui: z.string().trim().max(2000).optional(),
  quand: z.string().trim().max(2000).optional(),
});
export type CreateProjectBody = z.infer<typeof createProjectBodySchema>;

export const projectStatusSchema = z.enum(["EN_COURS", "CLOS"]);

export const projectResponseSchema = z.object({
  id: z.string(),
  groupId: z.string(),
  name: z.string(),
  pourquoi: z.string().nullable(),
  quoi: z.string().nullable(),
  qui: z.string().nullable(),
  quand: z.string().nullable(),
  createdByUserId: z.string(),
  /** Tranche 8 (R-320 à R-322) : un projet clos est en lecture seule. */
  status: projectStatusSchema,
  closedAt: z.string().nullable(),
  closedByUserId: z.string().nullable(),
  createdAt: z.string(),
});
export type ProjectResponse = z.infer<typeof projectResponseSchema>;

/** Tranche 8 (R-325) : résumé des sujets d'un projet (les propositions en attente de validation n'y sont jamais comptées). */
export const projectResumeSchema = z.object({
  enCours: z.number().int(),
  valides: z.number().int(),
  refuses: z.number().int(),
});
export type ProjectResumeDto = z.infer<typeof projectResumeSchema>;

export const projectOverviewResponseSchema = projectResponseSchema.extend({
  resume: projectResumeSchema,
  /** Actions attendues de l'utilisateur courant dans ce projet (votes non faits, désignation) — jamais celles d'un autre. */
  actionsAttendues: z.number().int(),
  /** Texte de l'action la plus urgente du projet, `null` s'il n'y en a pas. */
  ligneAction: z.string().nullable(),
});
export type ProjectOverviewResponse = z.infer<typeof projectOverviewResponseSchema>;

export const projectsListResponseSchema = z.array(projectOverviewResponseSchema);

export const sujetTitleSchema = z.string().trim().min(1, "Le titre est obligatoire.").max(200);
export const sujetDescriptionSchema = z.string().trim().min(1, "La description est obligatoire.").max(5000);

export const proposeSujetBodySchema = z.object({
  title: sujetTitleSchema,
  description: sujetDescriptionSchema,
});
export type ProposeSujetBody = z.infer<typeof proposeSujetBodySchema>;

export const refuseSujetBodySchema = z.object({
  motif: z.string().trim().min(1, "Le motif de refus est obligatoire.").max(2000),
});
export type RefuseSujetBody = z.infer<typeof refuseSujetBodySchema>;

export const anonymatModeSchema = z.enum(["NOMINATIF", "ANONYME", "MIXTE"]);
export type AnonymatModeDto = z.infer<typeof anonymatModeSchema>;

export const sujetResponseSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  groupId: z.string(),
  title: z.string(),
  description: z.string(),
  authorUserId: z.string(),
  status: sujetStatusSchema,
  voteInteretOuvertAt: z.string().nullable(),
  voteInteretDeadlineAt: z.string().nullable(),
  debatOuvertAt: z.string().nullable(),
  debatDeadlineAt: z.string().nullable(),
  refusMotif: z.string().nullable(),
  relectureDeadline: z.string().nullable(),
  voteFinalOuvertAt: z.string().nullable(),
  voteFinalDeadline: z.string().nullable(),
  voteFinalProlongeAt: z.string().nullable(),
  anonymatMode: anonymatModeSchema.nullable(),
  /** Tranche 8 (R-320) : date de clôture du projet du sujet (lecture seule), `null` si le projet est en cours. */
  projectClosedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type SujetResponse = z.infer<typeof sujetResponseSchema>;

export const updateSujetAnonymatModeBodySchema = z.object({ mode: anonymatModeSchema });
export type UpdateSujetAnonymatModeBody = z.infer<typeof updateSujetAnonymatModeBodySchema>;

export const sujetsListResponseSchema = z.array(sujetResponseSchema);

export const voteInteretValeurSchema = z.enum(["OUI", "NON"]);
export type VoteInteretValeur = z.infer<typeof voteInteretValeurSchema>;

export const voteInteretBodySchema = z.object({ valeur: voteInteretValeurSchema });
export type VoteInteretBody = z.infer<typeof voteInteretBodySchema>;

export const voteInteretSummaryResponseSchema = z.object({
  participantCount: z.number(),
  ownVote: voteInteretValeurSchema.nullable(),
  breakdown: z.object({ oui: z.number(), non: z.number() }).nullable(),
});
export type VoteInteretSummaryResponse = z.infer<typeof voteInteretSummaryResponseSchema>;

export const avisValeurSchema = z.enum(["POUR", "CONTRE", "SANS_AVIS"]);
export type AvisValeur = z.infer<typeof avisValeurSchema>;

export const giveAvisBodySchema = z.object({ valeur: avisValeurSchema });
export type GiveAvisBody = z.infer<typeof giveAvisBodySchema>;

export const avisSummaryResponseSchema = z.object({
  hasGiven: z.boolean(),
  ownValeur: avisValeurSchema.nullable(),
  breakdown: z
    .object({ pour: z.number(), contre: z.number(), sansAvis: z.number() })
    .nullable(),
});
export type AvisSummaryResponse = z.infer<typeof avisSummaryResponseSchema>;

export const argumentOrientationSchema = z.enum(["POUR", "CONTRE"]);

export const argumentTextSchema = z.string().trim().min(1, "Le texte est obligatoire.").max(200);
export const argumentDetailSchema = z.string().trim().max(2000).optional();
export const argumentReplyTextSchema = z.string().trim().min(1, "Le texte est obligatoire.").max(300);

export const createArgumentBodySchema = z.object({
  orientation: argumentOrientationSchema,
  text: argumentTextSchema,
  detail: argumentDetailSchema,
  /** Tranche 5 (R-120) : « Publier anonymement », respecté seulement si le mode effectif du sujet est Mixte. */
  estAnonyme: z.boolean().optional(),
});
export type CreateArgumentBody = z.infer<typeof createArgumentBodySchema>;

export const editArgumentBodySchema = z.object({
  text: argumentTextSchema,
  detail: argumentDetailSchema,
});
export type EditArgumentBody = z.infer<typeof editArgumentBodySchema>;

export const preciseArgumentBodySchema = z.object({ text: argumentTextSchema });
export type PreciseArgumentBody = z.infer<typeof preciseArgumentBodySchema>;

export const argumentReactionTypeSchema = z.enum(["D_ACCORD", "PAS_D_ACCORD"]);

export const reactToArgumentBodySchema = z.object({ type: argumentReactionTypeSchema });
export type ReactToArgumentBody = z.infer<typeof reactToArgumentBodySchema>;

export const replyToArgumentBodySchema = z.object({ text: argumentReplyTextSchema });
export type ReplyToArgumentBody = z.infer<typeof replyToArgumentBodySchema>;

export const argumentWithCountsResponseSchema = z.object({
  id: z.string(),
  sujetId: z.string(),
  // Tranche 5 (R-120) : `authorUserId` reste présent pour compatibilité
  // interne, mais vaut toujours la valeur déjà redigée côté serveur
  // (identique à `displayAuthorUserId`) — ne jamais exposer l'id réel d'un
  // auteur anonyme à qui que ce soit d'autre que lui-même.
  authorUserId: z.string().nullable(),
  orientation: argumentOrientationSchema,
  text: z.string().nullable(),
  detail: z.string().nullable(),
  linkedFromArgumentId: z.string().nullable(),
  withdrawnAt: z.string().nullable(),
  withdrawnTextCleared: z.boolean(),
  createdAt: z.string(),
  dAccordCount: z.number(),
  pasDAccordCount: z.number(),
  replyCount: z.number(),
  locked: z.boolean(),
  precisedByArgumentId: z.string().nullable(),
  ownReaction: argumentReactionTypeSchema.nullable(),
  estAnonyme: z.boolean(),
  displayAuthorUserId: z.string().nullable(),
  pseudonymeNumero: z.number().nullable(),
  isOwnContribution: z.boolean(),
  isMasked: z.boolean(),
  maskedReason: z.string().nullable(),
});
export type ArgumentWithCountsResponse = z.infer<typeof argumentWithCountsResponseSchema>;

export const balanceSideResponseSchema = z.object({
  shown: z.array(argumentWithCountsResponseSchema),
  remainingCount: z.number(),
  totalCount: z.number(),
});

export const balanceResponseSchema = z.object({
  pour: balanceSideResponseSchema,
  contre: balanceSideResponseSchema,
});
export type BalanceResponse = z.infer<typeof balanceResponseSchema>;

export const argumentReplyResponseSchema = z.object({
  id: z.string(),
  /** `null` quand l'anonymat du sujet (ou de la contribution) l'impose, sauf pour ses propres réponses. */
  authorUserId: z.string().nullable(),
  text: z.string(),
  createdAt: z.string(),
});
export type ArgumentReplyDto = z.infer<typeof argumentReplyResponseSchema>;
export const argumentRepliesListResponseSchema = z.array(argumentReplyResponseSchema);

export const questionStatusSchema = z.enum(["OUVERTE", "REPONDUE", "SANS_REPONSE"]);

export const questionTitleSchema = z.string().trim().min(1, "L'énoncé de la question est obligatoire.").max(300);
export const questionDetailSchema = z.string().trim().max(2000).optional();
export const questionResponseTextSchema = z.string().trim().min(1, "Le texte de la réponse est obligatoire.").max(2000);

export const createQuestionBodySchema = z.object({
  title: questionTitleSchema,
  detail: questionDetailSchema,
});
export type CreateQuestionBody = z.infer<typeof createQuestionBodySchema>;

export const questionDtoSchema = z.object({
  id: z.string(),
  sujetId: z.string(),
  authorUserId: z.string(),
  title: z.string(),
  detail: z.string().nullable(),
  status: questionStatusSchema,
  retainedResponseId: z.string().nullable(),
  closedAt: z.string().nullable(),
  closedByUserId: z.string().nullable(),
  closureComment: z.string().nullable(),
  createdAt: z.string(),
  interestedCount: z.number().optional(),
  ownInterest: z.boolean().optional(),
});
export type QuestionDto = z.infer<typeof questionDtoSchema>;

export const questionsListResponseSchema = z.array(questionDtoSchema);

export const respondToQuestionBodySchema = z.object({ text: questionResponseTextSchema });
export type RespondToQuestionBody = z.infer<typeof respondToQuestionBodySchema>;

export const responseWithSupportSchema = z.object({
  id: z.string(),
  questionId: z.string(),
  authorUserId: z.string(),
  text: z.string(),
  createdAt: z.string(),
  supportCount: z.number(),
  ownSupport: z.boolean(),
});
export type ResponseWithSupportDto = z.infer<typeof responseWithSupportSchema>;
export const responsesWithSupportListResponseSchema = z.array(responseWithSupportSchema);

export const retainResponseBodySchema = z.object({ responseId: z.string() });
export type RetainResponseBody = z.infer<typeof retainResponseBodySchema>;

export const manualClosureOutcomeSchema = z.enum(["REPONDUE", "SANS_REPONSE"]);

export const closeQuestionManuallyBodySchema = z.object({
  outcome: manualClosureOutcomeSchema,
  retainedResponseId: z.string().optional(),
  comment: z.string().trim().max(2000).optional(),
});
export type CloseQuestionManuallyBody = z.infer<typeof closeQuestionManuallyBodySchema>;

export const interestResponseSchema = z.object({ interestedCount: z.number() });
export const supportResponseSchema = z.object({ supportCount: z.number() });
export const reactionCountsResponseSchema = z.object({ dAccord: z.number(), pasDAccord: z.number() });

// ---------------------------------------------------------------------------
// Slice 3 : Problème à résoudre, Choix à faire, Points d'accord.
// ---------------------------------------------------------------------------

export const problemeStatusSchema = z.enum(["OUVERT", "RESOLU", "NON_RESOLU"]);
export const problemeAvisValeurSchema = z.enum(["OUI", "NON", "JE_NE_SAIS_PAS"]);

export const problemeTitleSchema = z.string().trim().min(1, "Le titre du problème est obligatoire.").max(200);
export const problemeDetailSchema = z.string().trim().max(2000).optional();

export const createProblemeBodySchema = z.object({ title: problemeTitleSchema, detail: problemeDetailSchema });
export type CreateProblemeBody = z.infer<typeof createProblemeBodySchema>;

export const problemeDtoSchema = z.object({
  id: z.string(),
  sujetId: z.string(),
  authorUserId: z.string(),
  title: z.string(),
  detail: z.string().nullable(),
  status: problemeStatusSchema,
  retainedSolutionId: z.string().nullable(),
  closedAt: z.string().nullable(),
  closedByUserId: z.string().nullable(),
  closureComment: z.string().nullable(),
  createdAt: z.string(),
  ownAvis: problemeAvisValeurSchema.nullable().optional(),
});
export type ProblemeDto = z.infer<typeof problemeDtoSchema>;
export const problemesListResponseSchema = z.array(problemeDtoSchema);

export const giveProblemeAvisBodySchema = z.object({ valeur: problemeAvisValeurSchema });
export type GiveProblemeAvisBody = z.infer<typeof giveProblemeAvisBodySchema>;

export const problemeAvisSummaryResponseSchema = z.object({
  hasGiven: z.boolean(),
  ownValeur: problemeAvisValeurSchema.nullable(),
  breakdown: z.object({ oui: z.number(), non: z.number(), jeNeSaisPas: z.number() }).nullable(),
});
export type ProblemeAvisSummaryResponse = z.infer<typeof problemeAvisSummaryResponseSchema>;

export const solutionTitleSchema = z.string().trim().min(1, "Le titre de la solution est obligatoire.").max(200);
export const solutionDetailSchema = z.string().trim().max(2000).optional();
export const solutionReplyTextSchema = z.string().trim().min(1, "Le texte est obligatoire.").max(300);

export const createSolutionBodySchema = z.object({ title: solutionTitleSchema, detail: solutionDetailSchema });
export type CreateSolutionBody = z.infer<typeof createSolutionBodySchema>;

export const proposeImprovementBodySchema = z.object({ title: solutionTitleSchema, detail: solutionDetailSchema });
export type ProposeImprovementBody = z.infer<typeof proposeImprovementBodySchema>;

export const replyToSolutionBodySchema = z.object({ text: solutionReplyTextSchema });
export type ReplyToSolutionBody = z.infer<typeof replyToSolutionBodySchema>;

export const solutionWithCountsResponseSchema = z.object({
  id: z.string(),
  problemeId: z.string(),
  authorUserId: z.string(),
  title: z.string(),
  detail: z.string().nullable(),
  parentSolutionId: z.string().nullable(),
  createdAt: z.string(),
  supportCount: z.number(),
  ownSupport: z.boolean(),
  replyCount: z.number(),
  improvedByIds: z.array(z.string()),
  remainingForRetention: z.number(),
});
export type SolutionWithCountsDto = z.infer<typeof solutionWithCountsResponseSchema>;
export const solutionsListResponseSchema = z.array(solutionWithCountsResponseSchema);

export const solutionReplyResponseSchema = z.object({ id: z.string(), authorUserId: z.string(), text: z.string(), createdAt: z.string() });
export type SolutionReplyDto = z.infer<typeof solutionReplyResponseSchema>;
export const solutionRepliesListResponseSchema = z.array(solutionReplyResponseSchema);

export const manualProblemeClosureOutcomeSchema = z.enum(["RESOLU", "NON_RESOLU"]);
export const closeProblemeManuallyBodySchema = z.object({
  outcome: manualProblemeClosureOutcomeSchema,
  retainedSolutionId: z.string().optional(),
  comment: z.string().trim().max(2000).optional(),
});
export type CloseProblemeManuallyBody = z.infer<typeof closeProblemeManuallyBodySchema>;

// -- Choix à faire ----------------------------------------------------------

export const choixStatusSchema = z.enum(["DISCUSSION", "VOTE", "OPTION_RETENUE", "NON_DETERMINE"]);
export const choixAvantageInconvenientTypeSchema = z.enum(["AVANTAGE", "INCONVENIENT"]);
export const choixReactionTypeSchema = z.enum(["D_ACCORD", "PAS_D_ACCORD"]);

export const choixTitleSchema = z.string().trim().min(1, "Le titre du choix à faire est obligatoire.").max(200);
export const choixDetailSchema = z.string().trim().max(2000).optional();
export const choixOptionLabelSchema = z.string().trim().min(1, "Le libellé de l'option est obligatoire.").max(100);

export const createChoixBodySchema = z.object({
  title: choixTitleSchema,
  detail: choixDetailSchema,
  options: z.array(choixOptionLabelSchema).min(2, "Un choix à faire doit avoir au moins 2 options.").max(4, "Un choix à faire ne peut pas avoir plus de 4 options."),
  voteDebutAt: z.string().optional(),
});
export type CreateChoixBody = z.infer<typeof createChoixBodySchema>;

export const choixDtoSchema = z.object({
  id: z.string(),
  sujetId: z.string(),
  authorUserId: z.string(),
  title: z.string(),
  detail: z.string().nullable(),
  status: choixStatusSchema,
  voteDebutAt: z.string(),
  voteDeadlineAt: z.string().nullable(),
  retainedOptionId: z.string().nullable(),
  closedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type ChoixDto = z.infer<typeof choixDtoSchema>;
export const choixListResponseSchema = z.array(choixDtoSchema);

export const choixOptionDtoSchema = z.object({
  id: z.string(),
  choixId: z.string(),
  label: z.string(),
  ordre: z.number(),
  createdAt: z.string(),
});
export type ChoixOptionDto = z.infer<typeof choixOptionDtoSchema>;
export const choixOptionsListResponseSchema = z.array(choixOptionDtoSchema);

export const createChoixResponseSchema = z.object({ choix: choixDtoSchema, options: choixOptionsListResponseSchema });
export type CreateChoixResponse = z.infer<typeof createChoixResponseSchema>;

export const addChoixOptionBodySchema = z.object({ label: choixOptionLabelSchema });
export type AddChoixOptionBody = z.infer<typeof addChoixOptionBodySchema>;

export const choixItemTextSchema = z.string().trim().min(1, "Le texte est obligatoire.").max(200);
export const addAvantageInconvenientBodySchema = z.object({ type: choixAvantageInconvenientTypeSchema, text: choixItemTextSchema });
export type AddAvantageInconvenientBody = z.infer<typeof addAvantageInconvenientBodySchema>;

export const choixItemWithCountsResponseSchema = z.object({
  id: z.string(),
  choixOptionId: z.string(),
  authorUserId: z.string(),
  type: choixAvantageInconvenientTypeSchema,
  text: z.string(),
  createdAt: z.string(),
  dAccordCount: z.number(),
  pasDAccordCount: z.number(),
  ownReaction: choixReactionTypeSchema.nullable(),
});
export type ChoixItemWithCountsDto = z.infer<typeof choixItemWithCountsResponseSchema>;

export const choixBalanceSideResponseSchema = z.object({
  shown: z.array(choixItemWithCountsResponseSchema),
  remainingCount: z.number(),
  totalCount: z.number(),
});

export const choixOptionBalanceResponseSchema = z.object({
  avantage: choixBalanceSideResponseSchema,
  inconvenient: choixBalanceSideResponseSchema,
});
export const choixBalanceResponseSchema = z.record(z.string(), choixOptionBalanceResponseSchema);
export type ChoixBalanceResponse = z.infer<typeof choixBalanceResponseSchema>;

export const reactToChoixItemBodySchema = z.object({ type: choixReactionTypeSchema });
export type ReactToChoixItemBody = z.infer<typeof reactToChoixItemBodySchema>;

export const giveChoixAvisRapideBodySchema = z.object({
  optionId: z.string().nullable().optional(),
  jeNeSaisPas: z.boolean(),
});
export type GiveChoixAvisRapideBody = z.infer<typeof giveChoixAvisRapideBodySchema>;

export const choixAvisRapideSummaryResponseSchema = z.object({
  hasGiven: z.boolean(),
  ownOptionId: z.string().nullable(),
  ownJeNeSaisPas: z.boolean(),
  breakdown: z.object({ perOption: z.record(z.string(), z.number()), jeNeSaisPas: z.number() }).nullable(),
});
export type ChoixAvisRapideSummaryResponse = z.infer<typeof choixAvisRapideSummaryResponseSchema>;

export const choixAvisRapideResponseSchema = z.object({
  id: z.string(),
  choixId: z.string(),
  userId: z.string(),
  optionId: z.string().nullable(),
  jeNeSaisPas: z.boolean(),
  firstGivenAt: z.string(),
  updatedAt: z.string(),
});
export type ChoixAvisRapideDto = z.infer<typeof choixAvisRapideResponseSchema>;

export const castChoixVoteBodySchema = z.object({
  // Défense en profondeur : borne au nombre maximal d'options d'un Choix
  // (CHOIX_MAX_OPTIONS dans choixService.ts, dupliqué ici car contract.ts
  // n'importe volontairement rien du domaine) ; le domaine revalide de toute
  // façon que chaque id correspond bien à une option du Choix concerné.
  optionIds: z.array(z.string()).max(4).default([]),
  lesDeuxConvient: z.boolean().default(false),
  aucuneConvient: z.boolean().default(false),
});
export type CastChoixVoteBody = z.infer<typeof castChoixVoteBodySchema>;

export const choixOutcomeSchema = z.object({
  kind: z.enum(["OPTION_RETENUE", "NON_DETERMINE"]),
  optionId: z.string().optional(),
});
export type ChoixOutcomeDto = z.infer<typeof choixOutcomeSchema>;

export const choixVoteResultsResponseSchema = z.object({
  participantCount: z.number(),
  ownVote: z.object({ optionIds: z.array(z.string()), lesDeuxConvient: z.boolean(), aucuneConvient: z.boolean() }).nullable(),
  revealed: z.boolean(),
  tally: z
    .object({ perOption: z.record(z.string(), z.number()), lesDeuxConvient: z.number().optional(), aucuneConvient: z.number() })
    .nullable(),
  outcome: choixOutcomeSchema.nullable(),
});
export type ChoixVoteResultsResponse = z.infer<typeof choixVoteResultsResponseSchema>;

// -- Points d'accord ---------------------------------------------------------

export const pointAccordStatutSchema = z.enum(["EN_COURS", "VALIDE"]);
export const campTallySchema = z.object({ dAccord: z.number(), pasDAccord: z.number() });

export const pointAccordViewResponseSchema = z.object({
  argumentId: z.string(),
  // Orientation et extrait du texte de l'argument concerné : nécessaires au
  // client web pour construire un lien d'ancre fiable (?voir=pour|contre,
  // même mécanisme que "voir la nouvelle version") et un libellé de lien
  // distinct par point d'accord (revue a11y : plusieurs points d'accord
  // avaient jusqu'ici le même intitulé de lien "Voir la contribution concernée").
  argumentOrientation: argumentOrientationSchema,
  argumentText: z.string(),
  statut: pointAccordStatutSchema,
  pour: campTallySchema,
  contre: campTallySchema,
  minRatio: z.number(),
  validatedAt: z.string().nullable(),
  validatedByUserId: z.string().nullable(),
});
export type PointAccordViewDto = z.infer<typeof pointAccordViewResponseSchema>;

export const pointAccordTopResponseSchema = z.object({
  top: z.array(pointAccordViewResponseSchema),
  othersCount: z.number(),
});
export type PointAccordTopResponse = z.infer<typeof pointAccordTopResponseSchema>;

export const pointAccordOthersResponseSchema = z.array(pointAccordViewResponseSchema);

// ---------------------------------------------------------------------------
// Slice 4 : Relecture, compte rendu, vote final, réalisation.
// ---------------------------------------------------------------------------

export const compteRenduStatutSchema = z.enum(["BROUILLON", "EN_RELECTURE", "APPROUVE"]);
export const compteRenduSectionKeySchema = z.enum([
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
]);
export type CompteRenduSectionKeyDto = z.infer<typeof compteRenduSectionKeySchema>;

export const compteRenduLigneSchema = z.object({
  cle: z.string(),
  texte: z.string(),
  meta: z.record(z.string(), z.unknown()).optional(),
});

export const compteRenduSectionSchema = z.object({
  titre: z.string(),
  lignes: z.array(compteRenduLigneSchema),
});

export const compteRenduResultatVoteMotifSchema = z.enum([
  "MAJORITE_POUR",
  "QUORUM_NON_ATTEINT",
  "MAJORITE_CONTRE",
  "EGALITE_PERSISTANTE",
]);

export const compteRenduResultatVoteSchema = z.object({
  verdict: z.enum(["VALIDE", "REFUSE_AU_VOTE"]),
  motif: compteRenduResultatVoteMotifSchema,
  motifLabel: z.string(),
  pour: z.number(),
  contre: z.number(),
  abstention: z.number(),
  activeMemberCount: z.number(),
  participationRatio: z.number(),
  quorumRatio: z.number(),
  prolonge: z.boolean(),
  evolutionAvis: z.object({
    eligible: z.boolean(),
    avantPourRatio: z.number().nullable(),
    apresPourRatio: z.number().nullable(),
    qualifiedCount: z.number(),
  }),
  closedAt: z.string(),
});

export const compteRenduContenuSchema = z.object({
  enBref: z.array(z.string()),
  sections: z.record(compteRenduSectionKeySchema, compteRenduSectionSchema),
  resultatVote: compteRenduResultatVoteSchema.nullable(),
});

export const compteRenduDtoSchema = z.object({
  id: z.string(),
  sujetId: z.string(),
  statut: compteRenduStatutSchema,
  contenuOrigine: compteRenduContenuSchema,
  contenuActuel: compteRenduContenuSchema,
  relectureDeadline: z.string().nullable(),
  approuveAt: z.string().nullable(),
  approuveByUserId: z.string().nullable(),
  createdAt: z.string(),
});
export type CompteRenduDto = z.infer<typeof compteRenduDtoSchema>;

export const compteRenduNoteTypeSchema = z.enum(["INTRODUCTION", "CONCLUSION", "NOTE"]);
export const compteRenduNoteTextSchema = z.string().trim().min(1, "Le texte de la note est obligatoire.").max(2000);

export const compteRenduNoteDtoSchema = z.object({
  id: z.string(),
  compteRenduId: z.string(),
  type: compteRenduNoteTypeSchema,
  text: z.string(),
  authorUserId: z.string(),
  createdAt: z.string(),
});
export type CompteRenduNoteDto = z.infer<typeof compteRenduNoteDtoSchema>;

export const addCompteRenduNoteBodySchema = z.object({ type: compteRenduNoteTypeSchema, text: compteRenduNoteTextSchema });
export type AddCompteRenduNoteBody = z.infer<typeof addCompteRenduNoteBodySchema>;

export const retireLigneBodySchema = z.object({ sectionCle: z.string(), ligneCle: z.string() });
export type RetireLigneBody = z.infer<typeof retireLigneBodySchema>;

export const compteRenduSignalementMotifSchema = z.enum(["ERREUR", "OUBLI", "REFORMULATION", "AUTRE"]);
export const compteRenduSignalementReponseStatutSchema = z.enum(["EN_ATTENTE", "CORRIGE", "NON_CORRIGE"]);
export const compteRenduSignalementCommentaireSchema = z.string().trim().min(1, "Le commentaire du signalement est obligatoire.").max(1000);

export const reportSignalementBodySchema = z.object({
  sectionCle: z.string(),
  motif: compteRenduSignalementMotifSchema,
  commentaire: compteRenduSignalementCommentaireSchema,
});
export type ReportSignalementBody = z.infer<typeof reportSignalementBodySchema>;

export const compteRenduSignalementDtoSchema = z.object({
  id: z.string(),
  compteRenduId: z.string(),
  sectionCle: z.string(),
  authorUserId: z.string(),
  motif: compteRenduSignalementMotifSchema,
  commentaire: z.string(),
  reponseAdmin: z.string().nullable(),
  reponseStatut: compteRenduSignalementReponseStatutSchema,
  repondByUserId: z.string().nullable(),
  createdAt: z.string(),
});
export type CompteRenduSignalementDto = z.infer<typeof compteRenduSignalementDtoSchema>;

export const respondSignalementBodySchema = z.object({
  reponseStatut: z.enum(["CORRIGE", "NON_CORRIGE"]),
  reponseAdmin: z.string().trim().min(1, "La réponse est obligatoire.").max(1000),
});
export type RespondSignalementBody = z.infer<typeof respondSignalementBodySchema>;

export const compteRenduViewResponseSchema = z.object({
  compteRendu: compteRenduDtoSchema,
  notes: z.array(compteRenduNoteDtoSchema),
  signalements: z.array(compteRenduSignalementDtoSchema),
});
export type CompteRenduViewResponse = z.infer<typeof compteRenduViewResponseSchema>;

// -- Vote final --------------------------------------------------------------

export const voteFinalValeurSchema = z.enum(["POUR", "CONTRE", "ABSTENTION"]);
export const voteFinalCommentaireSchema = z
  .string()
  .trim()
  .max(1000)
  .refine((v) => !hasUnsafeTextChars(v), "Le commentaire contient un caractère non autorisé.")
  .optional();

export const castVoteFinalBodySchema = z.object({ valeur: voteFinalValeurSchema, commentaire: voteFinalCommentaireSchema });
export type CastVoteFinalBody = z.infer<typeof castVoteFinalBodySchema>;

export const voteFinalParticipationResponseSchema = z.object({
  participantCount: z.number(),
  ownVote: voteFinalValeurSchema.nullable(),
  activeMemberCount: z.number(),
  warnLowParticipation: z.boolean(),
});
export type VoteFinalParticipationResponse = z.infer<typeof voteFinalParticipationResponseSchema>;

export const voteFinalCommentGroupSchema = z.object({
  count: z.number(),
  comments: z.array(z.object({ id: z.string(), text: z.string(), masked: z.boolean() })).nullable(),
});

export const voteFinalResultsResponseSchema = z.object({
  revealed: z.boolean(),
  participantCount: z.number(),
  ownVote: voteFinalValeurSchema.nullable(),
  activeMemberCount: z.number(),
  warnLowParticipation: z.boolean(),
  verdict: z.enum(["VALIDE", "REFUSE_AU_VOTE"]).nullable(),
  motif: compteRenduResultatVoteMotifSchema.nullable(),
  motifLabel: z.string().nullable(),
  tally: z.object({ pour: z.number(), contre: z.number(), abstention: z.number() }).nullable(),
  quorumRatio: z.number().nullable(),
  participationRatio: z.number().nullable(),
  prolonge: z.boolean(),
  evolutionAvis: z
    .object({ eligible: z.boolean(), avantPourRatio: z.number().nullable(), apresPourRatio: z.number().nullable(), qualifiedCount: z.number() })
    .nullable(),
  commentsByReponse: z.record(voteFinalValeurSchema, voteFinalCommentGroupSchema).nullable(),
});
export type VoteFinalResultsResponse = z.infer<typeof voteFinalResultsResponseSchema>;

export const maskVoteCommentBodySchema = z.object({ motif: z.string().trim().min(1, "Le motif du masquage est obligatoire.").max(500).refine((v) => !hasUnsafeTextChars(v), "Le motif contient un caractère non autorisé.") });
export type MaskVoteCommentBody = z.infer<typeof maskVoteCommentBodySchema>;

// -- Réalisation --------------------------------------------------------------

export const responsableStatutSchema = z.enum(["PROPOSE", "ACCEPTE", "REFUSE"]);

export const responsableDtoSchema = z.object({
  id: z.string(),
  sujetId: z.string(),
  userId: z.string(),
  statut: responsableStatutSchema,
  proposedByUserId: z.string(),
  createdAt: z.string(),
  respondedAt: z.string().nullable(),
});
export type ResponsableDto = z.infer<typeof responsableDtoSchema>;

export const designateResponsableBodySchema = z.object({ userId: z.string().min(1, "L'identifiant du membre désigné est obligatoire.") });
export type DesignateResponsableBody = z.infer<typeof designateResponsableBodySchema>;

export const respondResponsableBodySchema = z.object({ accept: z.boolean() });
export type RespondResponsableBody = z.infer<typeof respondResponsableBodySchema>;

export const tacheTypeSchema = z.enum(["SIMPLE", "LIEU", "BENEVOLES"]);
export const tacheStatutSchema = z.enum(["A_FAIRE", "EN_COURS", "FAIT"]);
export const tacheTitreSchema = z.string().trim().min(1, "Le titre de la tâche est obligatoire.").max(200);
export const tacheDescriptionSchema = z.string().trim().max(2000).optional();

export const createTacheBodySchema = z.object({
  titre: tacheTitreSchema,
  type: tacheTypeSchema.default("SIMPLE"),
  description: tacheDescriptionSchema,
  echeance: z.string().optional(),
  chercheDeLAide: z.boolean().default(false),
});
export type CreateTacheBody = z.infer<typeof createTacheBodySchema>;

export const tacheDtoSchema = z.object({
  id: z.string(),
  sujetId: z.string(),
  titre: z.string(),
  type: tacheTypeSchema,
  description: z.string().nullable(),
  statut: tacheStatutSchema,
  echeance: z.string().nullable(),
  chercheDeLAide: z.boolean(),
  createdByUserId: z.string(),
  createdAt: z.string(),
});
export type TacheDto = z.infer<typeof tacheDtoSchema>;
export const tachesListResponseSchema = z.array(tacheDtoSchema);

export const updateTacheStatutBodySchema = z.object({ statut: tacheStatutSchema });
export type UpdateTacheStatutBody = z.infer<typeof updateTacheStatutBodySchema>;

export const tacheLieuNiveauSchema = z.enum(["PAYS", "REGION", "DEPARTEMENT", "VILLE", "ADRESSE"]);
export const tacheLieuTexteSchema = z.string().trim().min(1, "Le lieu est obligatoire.").max(300);

export const setTacheLieuBodySchema = z.object({
  niveau: tacheLieuNiveauSchema,
  lieuTexte: tacheLieuTexteSchema,
  nomLieu: z.string().trim().max(200).optional(),
  precisions: z.string().trim().max(1000).optional(),
});
export type SetTacheLieuBody = z.infer<typeof setTacheLieuBodySchema>;

export const tacheLieuDtoSchema = z.object({
  id: z.string(),
  tacheId: z.string(),
  niveau: tacheLieuNiveauSchema,
  lieuTexte: z.string(),
  nomLieu: z.string().nullable(),
  precisions: z.string().nullable(),
});
export type TacheLieuDto = z.infer<typeof tacheLieuDtoSchema>;

export const createCreneauBodySchema = z.object({
  debut: z.string().min(1, "La date de début est obligatoire."),
  fin: z.string().min(1, "La date de fin est obligatoire."),
  placesDisponibles: z.number().int().min(1, "Le nombre de places doit être d'au moins 1."),
});
export type CreateCreneauBody = z.infer<typeof createCreneauBodySchema>;

export const creneauDtoSchema = z.object({
  id: z.string(),
  tacheId: z.string(),
  debut: z.string(),
  fin: z.string(),
  placesDisponibles: z.number(),
  placesRestantes: z.number(),
  complet: z.boolean(),
});
export type CreneauDto = z.infer<typeof creneauDtoSchema>;
export const creneauxListResponseSchema = z.array(creneauDtoSchema);

export const inscrireCreneauBodySchema = z.object({ quantite: z.number().int().min(1).max(50).default(1) });
export type InscrireCreneauBody = z.infer<typeof inscrireCreneauBodySchema>;

export const inscriptionDtoSchema = z.object({
  id: z.string(),
  creneauId: z.string(),
  userId: z.string(),
  quantite: z.number(),
  createdAt: z.string(),
});
export type InscriptionDto = z.infer<typeof inscriptionDtoSchema>;

export const tacheAideStatutSchema = z.enum(["PROPOSE", "ACCEPTE", "DECLINE"]);

export const tacheAideDtoSchema = z.object({
  id: z.string(),
  tacheId: z.string(),
  userId: z.string(),
  statut: tacheAideStatutSchema,
  createdAt: z.string(),
  respondedAt: z.string().nullable(),
});
export type TacheAideDto = z.infer<typeof tacheAideDtoSchema>;

export const respondAideBodySchema = z.object({ accept: z.boolean() });
export type RespondAideBody = z.infer<typeof respondAideBodySchema>;

export const addNouvelleBodySchema = z.object({ texte: z.string().trim().min(1, "Le texte de la mise à jour est obligatoire.").max(2000) });
export type AddNouvelleBody = z.infer<typeof addNouvelleBodySchema>;

export const tacheNouvelleDtoSchema = z.object({
  id: z.string(),
  tacheId: z.string(),
  authorUserId: z.string(),
  texte: z.string(),
  createdAt: z.string(),
});
export type TacheNouvelleDto = z.infer<typeof tacheNouvelleDtoSchema>;
export const nouvellesListResponseSchema = z.array(tacheNouvelleDtoSchema);

export const tacheResponsableRefSchema = z.object({ userId: z.string(), estCoResponsable: z.boolean() });

export const tacheDetailResponseSchema = z.object({
  tache: tacheDtoSchema,
  lieu: tacheLieuDtoSchema.nullable(),
  responsables: z.array(tacheResponsableRefSchema),
  aides: z.array(tacheAideDtoSchema),
  nouvelles: z.array(tacheNouvelleDtoSchema),
  isResponsable: z.boolean(),
});
export type TacheDetailResponse = z.infer<typeof tacheDetailResponseSchema>;

// ---------------------------------------------------------------------------
// Slice 5 : Modération et anonymat.
// ---------------------------------------------------------------------------

export const signalementContentTypeSchema = z.enum(["ARGUMENT", "QUESTION", "PROBLEME", "CHOIX"]);
export const signalementMotifSchema = z.enum(["INSULTE", "HORS_SUJET", "INFO_FAUSSE", "DONNEES_PERSO", "AUTRE"]);
export const signalementStatutSchema = z.enum(["EN_ATTENTE", "TRAITE"]);
export const signalementActionSchema = z.enum(["MASQUE", "RETABLI", "IGNORE"]);

export const reportContentBodySchema = z.object({
  motif: signalementMotifSchema,
  commentaire: z.string().trim().max(1000).optional(),
});
export type ReportContentBody = z.infer<typeof reportContentBodySchema>;

export const signalementDtoSchema = z.object({
  id: z.string(),
  contentType: signalementContentTypeSchema,
  contentId: z.string(),
  groupId: z.string(),
  reporterUserId: z.string(),
  motif: signalementMotifSchema,
  commentaire: z.string().nullable(),
  createdAt: z.string(),
  statut: signalementStatutSchema,
  traiteAt: z.string().nullable(),
  traiteByUserId: z.string().nullable(),
  actionPrise: signalementActionSchema.nullable(),
  identiteReveleeAt: z.string().nullable(),
  identiteReveleeByUserId: z.string().nullable(),
});
export type SignalementDto = z.infer<typeof signalementDtoSchema>;
export const signalementsListResponseSchema = z.array(signalementDtoSchema);

export const reportContentResponseSchema = z.object({ signalement: signalementDtoSchema, autoMasked: z.boolean() });
export type ReportContentResponse = z.infer<typeof reportContentResponseSchema>;

export const treatSignalementBodySchema = z.object({
  action: signalementActionSchema,
  motif: z.string().trim().max(500).optional(),
});
export type TreatSignalementBody = z.infer<typeof treatSignalementBodySchema>;

export const revealIdentiteResponseSchema = z.object({
  signalement: signalementDtoSchema,
  authorUserId: z.string(),
  authorName: z.string().nullable(),
});
export type RevealIdentiteResponse = z.infer<typeof revealIdentiteResponseSchema>;

export const sanctionNiveauSchema = z.enum(["AVERTISSEMENT", "RESTRICTION", "SUSPENSION", "EXCLUSION"]);
export const contestationStatutSchema = z.enum(["AUCUNE", "EN_ATTENTE", "MAINTENUE", "REDUITE", "ANNULEE"]);

export const applySanctionBodySchema = z.object({
  targetUserId: z.string().min(1, "Le membre ciblé est obligatoire."),
  niveau: sanctionNiveauSchema,
  motif: z.string().trim().min(1, "Le motif de la sanction est obligatoire.").max(1000),
  dureeJours: z.number().int().positive().optional(),
  sujetId: z.string().optional(),
});
export type ApplySanctionBody = z.infer<typeof applySanctionBodySchema>;

export const sanctionDtoSchema = z.object({
  id: z.string(),
  groupId: z.string(),
  userId: z.string(),
  niveau: sanctionNiveauSchema,
  motif: z.string(),
  dureeJours: z.number().nullable(),
  sujetId: z.string().nullable(),
  expireAt: z.string().nullable(),
  appliedByUserId: z.string(),
  createdAt: z.string(),
  contestationCommentaire: z.string().nullable(),
  contestationStatut: contestationStatutSchema,
  contestationAt: z.string().nullable(),
  contestationExamineByUserId: z.string().nullable(),
  contestationReponse: z.string().nullable(),
});
export type SanctionDto = z.infer<typeof sanctionDtoSchema>;
export const sanctionsListResponseSchema = z.array(sanctionDtoSchema);

export const contestSanctionBodySchema = z.object({
  commentaire: z.string().trim().min(1, "Le commentaire de contestation est obligatoire.").max(1000),
});
export type ContestSanctionBody = z.infer<typeof contestSanctionBodySchema>;

export const examineContestationBodySchema = z.object({
  decision: z.enum(["MAINTENUE", "REDUITE", "ANNULEE"]),
  reponse: z.string().trim().min(1, "La réponse à la contestation est obligatoire.").max(1000),
  nouvelleDureeJours: z.number().int().positive().optional(),
});
export type ExamineContestationBody = z.infer<typeof examineContestationBodySchema>;

export const moderationJournalTypeSchema = z.enum([
  "SIGNALEMENT_TRAITE",
  "SANCTION_APPLIQUEE",
  "CONTESTATION_EXAMINEE",
  "IDENTITE_REVELEE",
  "PARAMETRE_MODIFIE",
  "REJOINDRE_EXCLU_REFUSE",
  "ANNONCE_RETIREE_SYSTEME",
  "ANNONCE_URGENTE_PUBLIEE",
  "EVENEMENT_REPONSE_RETIREE",
  "LIEN_PUBLIC_CREE",
  "LIEN_PUBLIC_DESACTIVE",
  "LIEN_PUBLIC_EXPIRE",
  "INVITATION_EXTERIEURE_ENVOYEE",
  "INVITATION_EXTERIEURE_REVOQUEE",
  "ADMINISTRATEUR_DESIGNE_AUTO",
  "ROLE_MODIFIE",
]);

export const moderationJournalEntryDtoSchema = z.object({
  id: z.string(),
  groupId: z.string(),
  type: moderationJournalTypeSchema,
  authorUserId: z.string(),
  resumeJson: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
});
export type ModerationJournalEntryDto = z.infer<typeof moderationJournalEntryDtoSchema>;
export const moderationJournalListResponseSchema = z.array(moderationJournalEntryDtoSchema);

// ---------------------------------------------------------------------------
// Slice 6 : Notifications et temps réel (SSE).
// ---------------------------------------------------------------------------

export const notificationTypeSchema = z.enum([
  "REPONSE_CONTRIBUTION",
  "VOTE_FINAL_OUVERT",
  "RESULTATS_DISPONIBLES",
  "COMPTE_RENDU_A_RELIRE",
  "DESIGNATION_RESPONSABLE",
  "AIDE_PROPOSEE",
  "NOUVELLE_DEMANDE_ADHESION",
  "ADHESION_DECISION",
  "SANCTION_APPLIQUEE",
  "CONTENU_MASQUE",
  "ANNONCE_PUBLIEE",
  "EVENEMENT_PUBLIE",
  "EVENEMENT_MODIFIE",
  "EVENEMENT_ANNULE",
  "EVENEMENT_RAPPEL",
  "EVENEMENT_PLACE_LIBEREE",
  "EVENEMENT_PROPOSE",
  "EVENEMENT_DECISION",
  "SONDAGE_PUBLIE",
  "SONDAGE_RAPPEL",
  "SONDAGE_RESULTATS",
  "REPONSE_INVITE_EXTERIEUR",
  "RESPONSABILITE_LIBEREE",
]);
export type NotificationTypeDto = z.infer<typeof notificationTypeSchema>;

export const notificationCanalEmailSchema = z.enum(["TOUTES", "IMPORTANTES", "AUCUNE"]);
export type NotificationCanalEmailDto = z.infer<typeof notificationCanalEmailSchema>;

export const groupNotificationModeSchema = z.enum(["DEFAUT", "IMPORTANTES", "AUCUNE"]);
export type GroupNotificationModeDto = z.infer<typeof groupNotificationModeSchema>;

export const notificationDtoSchema = z.object({
  id: z.string(),
  groupId: z.string(),
  sujetId: z.string().nullable(),
  type: notificationTypeSchema,
  titre: z.string(),
  lienUrl: z.string(),
  important: z.boolean(),
  groupedCount: z.number(),
  createdAt: z.string(),
  luAt: z.string().nullable(),
});
export type NotificationDto = z.infer<typeof notificationDtoSchema>;

export const notificationDayGroupSchema = z.object({
  day: z.string(),
  notifications: z.array(notificationDtoSchema),
});
export type NotificationDayGroupDto = z.infer<typeof notificationDayGroupSchema>;
export const notificationsListResponseSchema = z.array(notificationDayGroupSchema);

export const unreadCountResponseSchema = z.object({ unreadCount: z.number() });
export type UnreadCountResponse = z.infer<typeof unreadCountResponseSchema>;

export const markAllReadResponseSchema = z.object({ count: z.number() });
export type MarkAllReadResponse = z.infer<typeof markAllReadResponseSchema>;

export const notificationPreferencesResponseSchema = z.object({
  general: notificationCanalEmailSchema,
  groups: z.array(
    z.object({
      groupId: z.string(),
      mode: groupNotificationModeSchema,
    }),
  ),
});
export type NotificationPreferencesResponse = z.infer<typeof notificationPreferencesResponseSchema>;

export const setGeneralPreferenceBodySchema = z.object({ canalEmail: notificationCanalEmailSchema });
export type SetGeneralPreferenceBody = z.infer<typeof setGeneralPreferenceBodySchema>;

export const setGroupPreferenceBodySchema = z.object({ mode: groupNotificationModeSchema });
export type SetGroupPreferenceBody = z.infer<typeof setGroupPreferenceBodySchema>;

// ---------------------------------------------------------------------------
// Slice 9 : annonces et bloc « À la une » (doc/annonces-evenements-sondages.md §3).
// ---------------------------------------------------------------------------

export const announcementLevelSchema = z.enum(["INFORMATION", "IMPORTANT", "URGENT"]);
export type AnnouncementLevelDto = z.infer<typeof announcementLevelSchema>;

/** Statut dérivé à la lecture avec l'horloge du serveur. */
export const announcementStatusSchema = z.enum(["PROGRAMMEE", "EN_COURS", "ARCHIVEE", "RETIREE"]);
export type AnnouncementStatusDto = z.infer<typeof announcementStatusSchema>;

export const ANNOUNCEMENT_TITLE_MAX = 120;
export const ANNOUNCEMENT_TEXT_MAX = 5000;

/** Chaîne sans NUL ni surrogate isolé, bornée : pour un identifiant ou un critère de recherche. */
export const safeString = (min: number, max: number) =>
  z
    .string()
    .min(min)
    .max(max)
    .refine((v) => !hasUnsafeTextChars(v), "Ce champ contient un caractère non autorisé.");

const announcementTitleSchema = z
  .string()
  .trim()
  .min(1, "Le titre est obligatoire.")
  .max(ANNOUNCEMENT_TITLE_MAX, `Le titre est limité à ${ANNOUNCEMENT_TITLE_MAX} caractères.`)
  .refine((v) => !hasUnsafeTextChars(v), "Le titre contient un caractère non autorisé.")
  .refine((v) => !hasLineBreak(v), "Le titre doit tenir sur une seule ligne.");
const announcementTextSchema = z
  .string()
  .trim()
  .min(1, "Le texte est obligatoire.")
  .max(ANNOUNCEMENT_TEXT_MAX, `Le texte est limité à ${ANNOUNCEMENT_TEXT_MAX} caractères.`)
  .refine((v) => !hasUnsafeTextChars(v), "Le texte contient un caractère non autorisé.");
const announcementIdSchema = safeString(1, 64);
const isoDateTimeSchema = z.string().datetime({ offset: true });

export const createAnnouncementBodySchema = z.object({
  titre: announcementTitleSchema,
  texte: announcementTextSchema,
  niveau: announcementLevelSchema.default("INFORMATION"),
  /** `null` ou absent : tout le groupe. */
  projectId: announcementIdSchema.nullable().optional(),
  /** Absent ou dans le passé : publication immédiate ; dans le futur : programmée. */
  publishAt: isoDateTimeSchema.optional(),
  /** Absent : durée par défaut du groupe ; `null` : sans date de fin. */
  endsAt: isoDateTimeSchema.nullable().optional(),
  /** Absent : valeur par défaut du groupe pour ce niveau. */
  readConfirmationRequired: z.boolean().optional(),
  /** Obligatoire à `true` pour le niveau URGENT (R-1021). */
  confirmeUrgent: z.boolean().optional(),
});
export type CreateAnnouncementBody = z.infer<typeof createAnnouncementBodySchema>;

export const updateAnnouncementBodySchema = z.object({
  titre: announcementTitleSchema.optional(),
  texte: announcementTextSchema.optional(),
  niveau: announcementLevelSchema.optional(),
  projectId: announcementIdSchema.nullable().optional(),
  publishAt: isoDateTimeSchema.optional(),
  endsAt: isoDateTimeSchema.nullable().optional(),
  readConfirmationRequired: z.boolean().optional(),
  confirmeUrgent: z.boolean().optional(),
});
export type UpdateAnnouncementBody = z.infer<typeof updateAnnouncementBodySchema>;

export const announcementResponseSchema = z.object({
  id: z.string(),
  groupId: z.string(),
  projectId: z.string().nullable(),
  projectName: z.string().nullable(),
  createdByUserId: z.string(),
  auteurNom: z.string().nullable(),
  titre: z.string(),
  texte: z.string(),
  niveau: announcementLevelSchema,
  statut: announcementStatusSchema,
  epingleeAt: z.string().nullable(),
  publishAt: z.string(),
  endsAt: z.string().nullable(),
  readConfirmationRequired: z.boolean(),
  /** L'utilisateur courant a confirmé sa lecture. */
  confirmeParMoi: z.boolean(),
  retireeAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type AnnouncementResponse = z.infer<typeof announcementResponseSchema>;

export const announcementDetailResponseSchema = announcementResponseSchema.extend({
  canEdit: z.boolean(),
  canManage: z.boolean(),
  canSeeReaders: z.boolean(),
  isAuthor: z.boolean(),
  /** Nombre de personnes ayant ouvert l'annonce ; `null` si l'utilisateur n'a pas le droit de le voir. */
  vuPar: z.number().int().nullable(),
});
export type AnnouncementDetailResponse = z.infer<typeof announcementDetailResponseSchema>;

export const announcementSectionSchema = z.enum(["EN_COURS", "ARCHIVEES", "PROGRAMMEES", "RETIREES"]);
export type AnnouncementSectionDto = z.infer<typeof announcementSectionSchema>;

export const listAnnouncementsQuerySchema = z.object({
  section: announcementSectionSchema.optional(),
  projectId: announcementIdSchema.optional(),
  niveau: announcementLevelSchema.optional(),
  q: safeString(0, 100).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional().openapi({ description: "Taille de page : 1 à 50 (au-delà : 400)." }),
  offset: z.coerce.number().int().min(0).max(100000).optional(),
});

export const announcementsListResponseSchema = z.object({
  items: z.array(announcementResponseSchema),
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
});
export type AnnouncementsListResponse = z.infer<typeof announcementsListResponseSchema>;

/** Bloc « À la une » du groupe : au plus 3 annonces en cours, la plus importante d'abord (vide = le bloc disparaît). */
export const groupHighlightsResponseSchema = z.object({
  annonces: z.array(announcementResponseSchema),
});
export type GroupHighlightsResponse = z.infer<typeof groupHighlightsResponseSchema>;

export const announcementReadersResponseSchema = z.object({
  vuPar: z.number().int(),
  destinataires: z.number().int(),
  confirmes: z.number().int(),
  /** `null` si l'annonce ne demande pas de confirmation de lecture. */
  nonConfirmes: z.array(z.object({ userId: z.string(), nom: z.string() })).nullable(),
});
export type AnnouncementReadersResponse = z.infer<typeof announcementReadersResponseSchema>;

export const announcementViewResponseSchema = z.object({ recorded: z.boolean() });
export const announcementConfirmReadResponseSchema = z.object({ confirmed: z.literal(true), alreadyConfirmed: z.boolean() });

export const announcementSettingsResponseSchema = z.object({
  moderateursPeuventPublierUrgent: z.boolean(),
  confirmationLectureParDefaut: z.object({ INFORMATION: z.boolean(), IMPORTANT: z.boolean(), URGENT: z.boolean() }),
  dureeParDefautJours: z.number().int(),
  /** R-1022 : annonces urgentes envoyées sur les 30 derniers jours (administrateurs uniquement, sinon `null`). */
  urgentesSur30Jours: z.number().int().nullable(),
});
export type AnnouncementSettingsResponse = z.infer<typeof announcementSettingsResponseSchema>;

export const updateAnnouncementSettingsBodySchema = z
  .object({
    moderateursPeuventPublierUrgent: z.boolean().optional(),
    confirmationLectureParDefaut: z
      .object({ INFORMATION: z.boolean().optional(), IMPORTANT: z.boolean().optional(), URGENT: z.boolean().optional() })
      .optional(),
    dureeParDefautJours: z.number().int().min(1).max(365).optional(),
  })
  .strict();
export type UpdateAnnouncementSettingsBody = z.infer<typeof updateAnnouncementSettingsBodySchema>;
export type AnnouncementViewResponse = z.infer<typeof announcementViewResponseSchema>;
export type AnnouncementConfirmReadResponse = z.infer<typeof announcementConfirmReadResponseSchema>;

// ---------------------------------------------------------------------------
// Slice 10 : événements et agenda (doc/annonces-evenements-sondages.md §4).
// ---------------------------------------------------------------------------

export const eventCategorySchema = z.enum(["FETE", "REUNION", "CHANTIER", "SORTIE", "AUTRE"]);
export type EventCategoryDto = z.infer<typeof eventCategorySchema>;
/** Statut stocké. */
export const eventStoredStatusSchema = z.enum(["PROPOSE", "PUBLIE", "REFUSE", "ANNULE"]);
/** Statut affiché, dérivé de l'horloge du serveur (Europe/Paris pour les jours et heures). */
export const eventDisplayStatusSchema = z.enum(["A_VENIR", "EN_COURS", "TERMINE", "ANNULE", "EN_ATTENTE_VALIDATION", "REFUSE"]);
export const eventVisibilitySchema = z.enum(["LISTE", "NOMBRE"]);
export const eventResponseKindSchema = z.enum(["VIENT", "PEUT_ETRE", "NE_VIENT_PAS", "EN_ATTENTE"]);
export const eventRequestedResponseSchema = z.enum(["VIENT", "PEUT_ETRE", "NE_VIENT_PAS"]);
export const eventSectionSchema = z.enum(["A_VENIR", "PASSES", "MOIS", "PROPOSITIONS"]);

const eventTitleSchema = z
  .string()
  .trim()
  .min(1, "Le titre est obligatoire.")
  .max(120, "Le titre est limité à 120 caractères.")
  .refine((v) => !hasUnsafeTextChars(v), "Le titre contient un caractère non autorisé.")
  .refine((v) => !hasLineBreak(v) && !hasTab(v), "Le titre doit tenir sur une seule ligne.");
const eventDescriptionSchema = z
  .string()
  .max(5000, "La description est limitée à 5000 caractères.")
  .refine((v) => !hasUnsafeTextChars(v), "La description contient un caractère non autorisé.");
const eventLieuSchema = z
  .string()
  .max(200, "Le lieu est limité à 200 caractères.")
  .refine((v) => !hasUnsafeTextChars(v), "Le lieu contient un caractère non autorisé.")
  .refine((v) => !hasLineBreak(v) && !hasTab(v), "Le lieu doit tenir sur une seule ligne.");
const eventMotifSchema = z
  .string()
  .max(500, "Le motif est limité à 500 caractères.")
  .refine((v) => !hasUnsafeTextChars(v), "Le motif contient un caractère non autorisé.");

const eventFieldsShape = {
  description: eventDescriptionSchema.nullable().optional(),
  endsAt: isoDateTimeSchema.nullable().optional(),
  lieu: eventLieuSchema.nullable().optional(),
  /** `null` ou absent : tout le groupe. */
  projectId: announcementIdSchema.nullable().optional(),
  inscriptionActive: z.boolean().optional(),
  /** `null` ou absent : places illimitées. */
  placesMax: z.number().int().min(1).max(10_000).nullable().optional(),
  repondreAvant: isoDateTimeSchema.nullable().optional(),
  listeAttenteActive: z.boolean().optional(),
  /** Absent : liste pour Fête, Sortie et Chantier collectif ; nombre seulement pour Réunion et Autre. */
  visibiliteParticipants: eventVisibilitySchema.optional(),
  /** Personnes maximum par réponse : 5 par défaut, jusqu'à 20 (et au plus le nombre de places). */
  personnesMax: z.number().int().min(1).max(20).optional(),
};

export const createEventBodySchema = z.object({
  titre: eventTitleSchema,
  categorie: eventCategorySchema,
  startsAt: isoDateTimeSchema,
  ...eventFieldsShape,
});
export type CreateEventBody = z.infer<typeof createEventBodySchema>;

export const updateEventBodySchema = z.object({
  titre: eventTitleSchema.optional(),
  categorie: eventCategorySchema.optional(),
  startsAt: isoDateTimeSchema.optional(),
  ...eventFieldsShape,
});
export type UpdateEventBody = z.infer<typeof updateEventBodySchema>;

export const cancelEventBodySchema = z.object({ motif: eventMotifSchema.nullable().optional() });
export const refuseEventBodySchema = z.object({ motif: eventMotifSchema.refine((v) => v.trim().length > 0, "Le motif est obligatoire.") });
export const respondEventBodySchema = z.object({
  reponse: eventRequestedResponseSchema,
  /** 1 à 20, 1 par défaut. */
  personnes: z.number().int().min(1).max(20).optional(),
});

export const listEventsQuerySchema = z.object({
  section: eventSectionSchema.optional(),
  /** Section MOIS : `AAAA-MM`, mois civil à Paris. */
  mois: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Le mois doit s'écrire AAAA-MM.")
    .optional(),
  projectId: announcementIdSchema.optional(),
  categorie: eventCategorySchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().openapi({ description: "Taille de page demandée (1 à 200). Valeur RÉELLEMENT appliquée : 50 au plus, sauf pour la section MOIS (200) ; la réponse indique la limite appliquée dans `limit`." }),
  offset: z.coerce.number().int().min(0).max(100000).optional(),
});

const eventTotalsSchema = z.object({
  /** Personnes inscrites. */
  vient: z.number().int(),
  peutEtre: z.number().int(),
  /** Personnes en liste d'attente. */
  enAttente: z.number().int(),
  reponsesVient: z.number().int(),
  reponsesPeutEtre: z.number().int(),
  reponsesEnAttente: z.number().int(),
});

export const eventResponseSchema = z.object({
  id: z.string(),
  groupId: z.string(),
  projectId: z.string().nullable(),
  projectName: z.string().nullable(),
  organizerUserId: z.string(),
  organisateurNom: z.string().nullable(),
  createdByUserId: z.string(),
  titre: z.string(),
  description: z.string().nullable(),
  categorie: eventCategorySchema,
  startsAt: z.string(),
  endsAt: z.string().nullable(),
  lieu: z.string().nullable(),
  /** Lien vers un service de cartes avec l'adresse encodée (jamais de carte embarquée). */
  itineraireUrl: z.string().nullable(),
  inscriptionActive: z.boolean(),
  placesMax: z.number().int().nullable(),
  /** `null` = places illimitées. */
  placesRestantes: z.number().int().nullable(),
  complet: z.boolean(),
  /** Personnes maximum pour UNE réponse (plafond effectif : jamais plus que les places). */
  personnesMax: z.number().int(),
  repondreAvant: z.string().nullable(),
  listeAttenteActive: z.boolean(),
  visibiliteParticipants: eventVisibilitySchema,
  statut: eventStoredStatusSchema,
  statutAffiche: eventDisplayStatusSchema,
  motifRefus: z.string().nullable(),
  motifAnnulation: z.string().nullable(),
  annuleAt: z.string().nullable(),
  totaux: eventTotalsSchema,
  maReponse: z.object({ reponse: eventResponseKindSchema, personnes: z.number().int(), positionAttente: z.number().int().nullable() }).nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type EventResponseDto = z.infer<typeof eventResponseSchema>;

export const eventDetailResponseSchema = eventResponseSchema.extend({
  canEdit: z.boolean(),
  canCancel: z.boolean(),
  /** Valider ou refuser une proposition en attente. */
  canDecide: z.boolean(),
  canRespond: z.boolean(),
  /** L'auteur d'une proposition en attente peut la retirer. */
  canWithdraw: z.boolean(),
  /** Retirer la réponse d'une personne (ou son rang en liste d'attente) : organisateur, administrateur, modérateur. */
  canRemoveResponses: z.boolean(),
  fenetreReponse: z.enum(["OUVERTE", "FERMEE", "SANS_INSCRIPTION", "NON_PUBLIE"]),
  isOrganizer: z.boolean(),
  /** Modification enregistrée mais SANS nouvel avis aux participants (plafond d'avis atteint pour cette heure). */
  avisNonEnvoye: z.boolean().optional(),
  canSeeParticipantNames: z.boolean(),
});
export type EventDetailResponse = z.infer<typeof eventDetailResponseSchema>;

export const eventsListResponseSchema = z.object({
  items: z.array(eventResponseSchema),
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
});
export type EventsListResponse = z.infer<typeof eventsListResponseSchema>;

/** Bloc « À la une » : le prochain événement, ou `null` (la ligne n'apparaît pas). */
export const eventAckResponseSchema = z.object({ ok: z.literal(true) });

export const nextEventResponseSchema = z.object({ evenement: eventResponseSchema.nullable() });
export type NextEventResponse = z.infer<typeof nextEventResponseSchema>;

const participantEntrySchema = z.object({ userId: z.string(), nom: z.string(), personnes: z.number().int() });
export const eventParticipantsResponseSchema = z.object({
  visibilite: eventVisibilitySchema,
  totaux: eventTotalsSchema,
  /** `null` : noms non visibles pour ce lecteur (mode « nombre seulement »). */
  vient: z.array(participantEntrySchema).nullable(),
  peutEtre: z.array(participantEntrySchema).nullable(),
  /** Organisateurs seulement (sinon `null`). */
  enAttente: z.array(participantEntrySchema).nullable(),
  neVientPas: z.array(participantEntrySchema).nullable(),
});
export type EventParticipantsResponse = z.infer<typeof eventParticipantsResponseSchema>;

// ---------------------------------------------------------------------------
// Tranche 11 : sondages rapides (doc/annonces-evenements-sondages.md §5).
// ---------------------------------------------------------------------------

export const pollFormatSchema = z.enum(["CHOIX", "DATES"]);
export type PollFormatDto = z.infer<typeof pollFormatSchema>;
/** Statut dérivé à la lecture avec l'horloge du serveur. */
export const pollStatusSchema = z.enum(["EN_COURS", "TERMINE"]);
export const pollAnswerValueSchema = z.enum(["OUI", "SI_BESOIN", "NON"]);
export type PollAnswerValueDto = z.infer<typeof pollAnswerValueSchema>;
export const pollSectionSchema = z.enum(["EN_COURS", "TERMINES"]);
export const pollHiddenReasonSchema = z.enum(["REPONDRE_D_ABORD", "A_LA_FIN", "SEUIL", "SCELLEMENT"]);

export const POLL_QUESTION_MAX_LENGTH = 200;
export const POLL_OPTION_MAX_LENGTH = 100;
// Bornes partagées avec le web (une seule définition) : nombre de réponses, durée maximale, seuil anonyme par défaut.
export { POLL_MIN_OPTIONS, POLL_MAX_OPTIONS, POLL_MAX_DURATION_DAYS, ANON_MIN_RESPONDENTS as POLL_ANON_MIN_DEFAULT } from "./domain/pollLifecycle";

const pollQuestionSchema = z
  .string()
  .trim()
  .min(1, "La question est obligatoire.")
  .max(POLL_QUESTION_MAX_LENGTH, `La question est limitée à ${POLL_QUESTION_MAX_LENGTH} caractères.`)
  .refine((v) => !hasUnsafeTextChars(v), "La question contient un caractère non autorisé.")
  .refine((v) => !hasLineBreak(v) && !hasTab(v), "La question doit tenir sur une seule ligne.");
const pollOptionLabelSchema = z
  .string()
  .max(POLL_OPTION_MAX_LENGTH + 40, `Une réponse est limitée à ${POLL_OPTION_MAX_LENGTH} caractères.`)
  .refine((v) => !hasUnsafeTextChars(v), "Une réponse contient un caractère non autorisé.")
  .refine((v) => !hasLineBreak(v) && !hasTab(v), "Une réponse doit tenir sur une seule ligne.");

export const createPollBodySchema = z.object({
  question: pollQuestionSchema,
  format: pollFormatSchema,
  /** Question à choix : 2 à 10 réponses (le domaine applique les bornes et refuse les doublons). */
  options: z.array(pollOptionLabelSchema).max(20).optional(),
  /** Sondage de dates : 2 à 10 dates ou créneaux. */
  dates: z.array(z.object({ startsAt: isoDateTimeSchema, endsAt: isoDateTimeSchema.nullable().optional() })).max(20).optional(),
  /** Question à choix : plusieurs réponses possibles (faux par défaut). */
  multiple: z.boolean().optional(),
  /** Absent : anonyme pour une question à choix, nominatif pour des dates. */
  anonyme: z.boolean().optional(),
  /** Absent : « après avoir répondu » (nominatif) ; un sondage anonyme n'affiche ses résultats qu'à la fin. */
  resultatsApresReponse: z.boolean().optional(),
  /** Durée en jours (1 à 90) ; absent : durée par défaut du groupe. Exclusif avec `endsAt`. */
  dureeJours: z.number().int().min(1).max(90).optional(),
  endsAt: isoDateTimeSchema.optional(),
  /** `null` ou absent : tout le groupe. */
  projectId: announcementIdSchema.nullable().optional(),
});
export type CreatePollBody = z.infer<typeof createPollBodySchema>;

export const respondPollBodySchema = z.object({
  /** Question à choix : les options cochées (une seule si le choix n'est pas multiple). Dates : une valeur par date. */
  reponses: z.array(z.object({ optionId: announcementIdSchema, valeur: pollAnswerValueSchema.optional() })).max(10),
});

export const listPollsQuerySchema = z.object({
  section: pollSectionSchema.optional(),
  projectId: announcementIdSchema.optional(),
  format: pollFormatSchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).optional().openapi({ description: "Taille de page : 1 à 50 (au-delà : 400)." }),
  offset: z.coerce.number().int().min(0).max(100000).optional(),
});

export const createPollDebateBodySchema = z.object({ projectId: announcementIdSchema });
export const createPollEventBodySchema = z.object({ optionId: announcementIdSchema.optional(), categorie: eventCategorySchema.optional() });

export const updatePollSettingsBodySchema = z
  .object({
    dureeParDefautJours: z.number().int().min(1).max(90).optional(),
    seuilDebatPct: z.number().int().min(50).max(99).optional(),
    /** Répondants minimum pour publier les résultats d'un sondage anonyme (3 à 50, défaut 5). */
    seuilAnonymeMin: z.number().int().min(3).max(50).optional(),
  })
  .strict();
export const pollSettingsResponseSchema = z.object({ dureeParDefautJours: z.number().int(), seuilDebatPct: z.number().int(), seuilAnonymeMin: z.number().int() });

export const pollOptionResponseSchema = z.object({
  id: z.string(),
  position: z.number().int(),
  /** Question à choix. */
  label: z.string().nullable(),
  /** Sondage de dates. */
  startsAt: z.string().nullable(),
  endsAt: z.string().nullable(),
});

export const pollResponseSchema = z.object({
  id: z.string(),
  groupId: z.string(),
  projectId: z.string().nullable(),
  projectName: z.string().nullable(),
  createdByUserId: z.string(),
  auteurNom: z.string().nullable(),
  question: z.string(),
  format: pollFormatSchema,
  multiple: z.boolean(),
  /** Mode d'anonymat : affiché AVANT de répondre (R-1095). */
  anonyme: z.boolean(),
  resultatsApresReponse: z.boolean(),
  endsAt: z.string(),
  closedAt: z.string().nullable(),
  statut: pollStatusSchema,
  /** Nombre de personnes ayant répondu (la participation est publique, jamais le contenu). */
  participantCount: z.number().int().nullable(),
  aRepondu: z.boolean(),
  /** Sujet de débat et événement déjà créés depuis ce sondage. */
  debatSujetId: z.string().nullable(),
  evenementId: z.string().nullable(),
  options: z.array(pollOptionResponseSchema),
  createdAt: z.string(),
});
export type PollResponseDto = z.infer<typeof pollResponseSchema>;

const pollLineResponseSchema = z.object({ optionId: z.string(), valeur: pollAnswerValueSchema });

export const pollDetailResponseSchema = pollResponseSchema.extend({
  /** Réponse de l'utilisateur courant (lui seul la voit). */
  monChoix: z.array(pollLineResponseSchema).nullable(),
  canRespond: z.boolean(),
  canClose: z.boolean(),
  /** Les résultats sont consultables par cet utilisateur maintenant. */
  resultatsVisibles: z.boolean(),
  resultatsMasquesRaison: pollHiddenReasonSchema.nullable(),
  /** Nombre minimal de répondants pour qu'un sondage anonyme montre ses résultats. */
  seuilAnonymeMin: z.number().int(),
  canSeeNames: z.boolean(),
  /** Gestionnaire, sondage terminé, résultats visibles : aucune réponse ne dépasse le seuil du groupe. Sinon `null`. */
  desaccord: z.boolean().nullable(),
  seuilDebatPct: z.number().int(),
  canCreateDebate: z.boolean(),
  canCreateEvent: z.boolean(),
});
export type PollDetailResponse = z.infer<typeof pollDetailResponseSchema>;

export const pollsListResponseSchema = z.object({
  items: z.array(pollResponseSchema),
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
});
export const pollForUneResponseSchema = z.object({ sondage: pollResponseSchema.nullable() });

export const pollResultsResponseSchema = z.object({
  visible: z.boolean(),
  raison: pollHiddenReasonSchema.nullable(),
  /** `null` pour un sondage anonyme en cours (un compteur qui bouge permettrait de déduire une réponse). */
  participantCount: z.number().int().nullable(),
  seuilAnonymeMin: z.number().int(),
  seuilDebatPct: z.number().int(),
  /** `null` tant que l'accès est refusé : AUCUN total n'est calculé ni renvoyé. */
  resultats: z
    .object({
      repondants: z.number().int(),
      options: z.array(
        z.object({
          optionId: z.string(),
          position: z.number().int(),
          /** Personnes ayant choisi l'option / répondu « Oui » à la date. */
          nombre: z.number().int(),
          siBesoin: z.number().int(),
          non: z.number().int(),
          pourcentage: z.number().int(),
          pourcentageSiBesoin: z.number().int(),
          meilleure: z.boolean(),
        }),
      ),
      meilleuresOptions: z.array(z.string()),
      enTete: z.array(z.string()),
    })
    .nullable(),
  desaccord: z.boolean().nullable(),
});
export type PollResultsResponse = z.infer<typeof pollResultsResponseSchema>;

export const pollParticipantsResponseSchema = z.object({
  participants: z.array(z.object({ userId: z.string(), nom: z.string(), reponses: z.array(pollLineResponseSchema) })),
});
export const pollDebateResponseSchema = z.object({ sujetId: z.string(), projectId: z.string(), created: z.boolean() });
export const pollEventResponseSchema = z.object({ eventId: z.string(), created: z.boolean() });

export type PollsListResponseDto = z.infer<typeof pollsListResponseSchema>;
export type PollForUneResponseDto = z.infer<typeof pollForUneResponseSchema>;
export type PollSettingsResponseDto = z.infer<typeof pollSettingsResponseSchema>;
export type PollParticipantsResponseDto = z.infer<typeof pollParticipantsResponseSchema>;
export type PollDebateResponseDto = z.infer<typeof pollDebateResponseSchema>;
export type PollEventResponseDto = z.infer<typeof pollEventResponseSchema>;
