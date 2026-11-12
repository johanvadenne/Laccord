import type { RequestEvent } from "@sveltejs/kit";
import type {
  CreatorStepsResponse,
  DeletionStatusResponse,
  ExportStatusResponse,
  GroupNamesResponse,
  ChangeMemberRoleResponse,
  TransferAdministrationResponse,
  MemberCardResponse,
  PreferencesResponse,
  UpdatePreferencesBody,
  AuthSessionsResponse,
  AddAvantageInconvenientBody,
  AnnouncementConfirmReadResponse,
  AnnouncementDetailResponse,
  AnnouncementReadersResponse,
  AnnouncementSectionDto,
  AnnouncementSettingsResponse,
  AnnouncementLevelDto,
  AnnouncementsListResponse,
  CreateAnnouncementBody,
  GroupHighlightsResponse,
  CreateEventBody,
  EventCategoryDto,
  EventDetailResponse,
  EventParticipantsResponse,
  EventsListResponse,
  NextEventResponse,
  UpdateEventBody,
  UpdateAnnouncementBody,
  UpdateAnnouncementSettingsBody,
  AddChoixOptionBody,
  AddCompteRenduNoteBody,
  AddNouvelleBody,
  AnonymatModeDto,
  ApplySanctionBody,
  ArgumentReplyDto,
  ArgumentWithCountsResponse,
  AvisSummaryResponse,
  AvisValeur,
  BalanceResponse,
  CastChoixVoteBody,
  CastVoteFinalBody,
  GroupNotificationModeDto,
  MarkAllReadResponse,
  NotificationCanalEmailDto,
  NotificationDayGroupDto,
  NotificationDto,
  NotificationPreferencesResponse,
  SetGeneralPreferenceBody,
  SetGroupPreferenceBody,
  UnreadCountResponse,
  ChoixAvisRapideDto,
  ChoixAvisRapideSummaryResponse,
  ChoixBalanceResponse,
  ChoixDto,
  ChoixItemWithCountsDto,
  ChoixOptionDto,
  ChoixVoteResultsResponse,
  CloseProblemeManuallyBody,
  CloseQuestionManuallyBody,
  CompteRenduDto,
  CompteRenduNoteDto,
  CompteRenduSignalementDto,
  CompteRenduViewResponse,
  ConsumeLinkBody,
  ContestSanctionBody,
  CreateArgumentBody,
  CreateChoixBody,
  CreateChoixResponse,
  CreateCreneauBody,
  CreateGroupBody,
  ActiveInvitation,
  CreateInvitationResponse,
  CreateProblemeBody,
  CreateProjectBody,
  CreateQuestionBody,
  CreateSolutionBody,
  CreateTacheBody,
  CreneauDto,
  DesignateResponsableBody,
  EditArgumentBody,
  ExamineContestationBody,
  GiveChoixAvisRapideBody,
  GiveProblemeAvisBody,
  GroupMemberName,
  GroupResponse,
  HomeResponse,
  TodoResponse,
  ParticipantDto,
  ProjectActionDto,
  ProjectOverviewResponse,
  InscrireCreneauBody,
  InscriptionDto,
  InvitationPublicInfoResponse,
  JoinResponse,
  MaskVoteCommentBody,
  MeResponse,
  MembershipRequestItem,
  ModerationJournalEntryDto,
  PointAccordTopResponse,
  PointAccordViewDto,
  ProblemeAvisSummaryResponse,
  ProblemeDto,
  ProjectResponse,
  ProposeImprovementBody,
  ProposeSujetBody,
  QuestionDto,
  ReactToChoixItemBody,
  ReplyToSolutionBody,
  ReportContentBody,
  ReportContentResponse,
  ReportSignalementBody,
  RequestCodeBody,
  RequestCodeResponse,
  RespondAideBody,
  RespondResponsableBody,
  RespondSignalementBody,
  RespondToQuestionBody,
  ResponsableDto,
  ResponseWithSupportDto,
  RetireLigneBody,
  RevealIdentiteResponse,
  SanctionDto,
  SessionResponse,
  SetTacheLieuBody,
  SignalementDto,
  SolutionReplyDto,
  SolutionWithCountsDto,
  SujetResponse,
  TacheAideDto,
  TacheDetailResponse,
  TacheDto,
  TacheLieuDto,
  TacheNouvelleDto,
  TreatSignalementBody,
  UpdateTacheStatutBody,
  VerifyCodeBody,
  VerifyLinkInfoResponse,
  VoteFinalParticipationResponse,
  VoteFinalResultsResponse,
  VoteInteretSummaryResponse,
  VoteInteretValeur,
} from "@laccord/api/contract";
import type {
  CreatePollBody,
  PollDebateResponseDto,
  PollDetailResponse,
  PollEventResponseDto,
  PollForUneResponseDto,
  PollFormatDto,
  CreatePublicLinkBody,
  CreatePublicLinkResponse,
  ExternalTotalsResponse,
  InvitationSummaryDto,
  InviteBody,
  JoinFromLinkResponse,
  PublicLinkSummaryDto,
  PollParticipantsResponseDto,
  PollResultsResponse,
  PollSettingsResponseDto,
  PollsListResponseDto,
} from "@laccord/api/contract";
import { apiFetch, apiJsonWithHeaders, deleteJson, getJson, patchJson, postJson, putJson } from "./apiClient";
import { u, withQuery } from "./apiPath";

type Event = Pick<RequestEvent, "request" | "cookies">;

export const api = {
  // -- Tranche 15 : profil, parametres, mes donnees, fiche membre, decouverte ---------------------------------------

  updateProfile: (event: Event, name: string) => patchJson<{ name: string }>(event, "/me/profile", { name }),

  getGroupNames: (event: Event) => getJson<GroupNamesResponse>(event, "/me/group-names"),

  setGroupName: (event: Event, groupId: string, name: string | null) => putJson<{ displayName: string | null }>(event, u`/groups/${groupId}/me/display-name`, { name }),

  setNomPrenomExiges: (event: Event, groupId: string, value: boolean) => postJson<GroupResponse>(event, u`/groups/${groupId}/noms-exiges`, { value }),

  getMemberCard: (event: Event, groupId: string, userId: string) => getJson<MemberCardResponse>(event, u`/groups/${groupId}/members/${userId}/fiche`),

  getPreferences: (event: Event) => getJson<PreferencesResponse>(event, "/me/preferences"),

  updatePreferences: (event: Event, body: UpdatePreferencesBody) => patchJson<PreferencesResponse>(event, "/me/preferences", body),

  markDiscoverySeen: (event: Event, key: string) => postJson<PreferencesResponse>(event, u`/me/decouverte/${key}/vue`, {}),

  resetDiscovery: (event: Event) => postJson<PreferencesResponse>(event, "/me/decouverte/reinitialiser", {}),

  requestEmailChange: (event: Event, newEmail: string) => postJson<{ message: string; expiresAt: string }>(event, "/me/email/demande", { newEmail }),

  confirmEmailChange: (event: Event, code: string) => postJson<{ email: string }>(event, "/me/email/confirmation", { code }),

  getExportStatus: (event: Event) => getJson<ExportStatusResponse>(event, "/me/export"),

  requestExport: (event: Event) => postJson<ExportStatusResponse>(event, "/me/export", {}),

  revokeExport: (event: Event, exportId: string) => postJson<ExportStatusResponse>(event, u`/me/export/${exportId}/revoquer`, {}),

  getDeletionStatus: (event: Event) => getJson<DeletionStatusResponse>(event, "/me/suppression"),

  requestDeletion: (event: Event, confirmation: string) => postJson<DeletionStatusResponse>(event, "/me/suppression", { confirmation }),

  cancelDeletion: (event: Event) => postJson<DeletionStatusResponse>(event, "/me/suppression/annuler", {}),

  getCreatorSteps: (event: Event, groupId: string) => getJson<CreatorStepsResponse>(event, u`/groups/${groupId}/etapes-createur`),

  closeCreatorSteps: (event: Event, groupId: string) => postJson<CreatorStepsResponse>(event, u`/groups/${groupId}/etapes-createur/fermer`, {}),

  // -- Tranche 12 : accès des personnes extérieures (organisateurs et demande d'adhésion) -------------------

  createPublicLink: (event: Event, body: CreatePublicLinkBody) => postJson<CreatePublicLinkResponse>(event, "/acces-exterieur/liens", body),

  listPublicLinks: (event: Event, cible: "ANNONCE" | "EVENEMENT", cibleId: string) =>
    getJson<PublicLinkSummaryDto[]>(event, withQuery("/acces-exterieur/liens", { cible, cibleId })),

  disablePublicLink: (event: Event, linkId: string) => postJson<PublicLinkSummaryDto>(event, u`/acces-exterieur/liens/${linkId}/desactiver`, {}),

  inviteExternal: (event: Event, body: InviteBody) => postJson<InvitationSummaryDto>(event, "/acces-exterieur/invitations", body),

  listExternalInvitations: (event: Event, cible: "EVENEMENT" | "SONDAGE", cibleId: string) =>
    getJson<InvitationSummaryDto[]>(event, withQuery("/acces-exterieur/invitations", { cible, cibleId })),

  /** Totaux des invités extérieurs (vivants + totaux anonymes conservés après l'effacement des données). */
  getExternalTotals: (event: Event, cible: "EVENEMENT" | "SONDAGE", cibleId: string) =>
    getJson<ExternalTotalsResponse>(event, withQuery("/acces-exterieur/totaux", { cible, cibleId })),

  revokeExternalInvitation: (event: Event, invitationId: string) => postJson<InvitationSummaryDto>(event, u`/acces-exterieur/invitations/${invitationId}/revoquer`, {}),

  resendExternalInvitation: (event: Event, invitationId: string) => postJson<InvitationSummaryDto>(event, u`/acces-exterieur/invitations/${invitationId}/renvoyer`, {}),

  /** Le jeton du lien public voyage dans le CORPS (jamais dans l'URL de l'API). */
  joinFromPublicLink: (event: Event, token: string) => postJson<JoinFromLinkResponse>(event, "/acces-exterieur/adhesion", { token }),

  // -- Tranche 11 : sondages rapides ------------------------------------------

  listPolls: (
    event: Event,
    groupId: string,
    query: { section?: "EN_COURS" | "TERMINES"; projectId?: string; format?: PollFormatDto; limit?: number; offset?: number } = {},
  ) =>
    getJson<PollsListResponseDto>(
      event,
      withQuery(u`/groups/${groupId}/sondages`, {
        section: query.section,
        projectId: query.projectId,
        format: query.format,
        limit: query.limit === undefined ? undefined : String(query.limit),
        offset: query.offset === undefined ? undefined : String(query.offset),
      }),
    ),

  getPollForUne: (event: Event, groupId: string) => getJson<PollForUneResponseDto>(event, u`/groups/${groupId}/sondage-a-la-une`),

  getPollSettings: (event: Event, groupId: string) => getJson<PollSettingsResponseDto>(event, u`/groups/${groupId}/sondages/parametres`),

  updatePollSettings: (event: Event, groupId: string, body: { dureeParDefautJours?: number; seuilDebatPct?: number; seuilAnonymeMin?: number }) =>
    patchJson<PollSettingsResponseDto>(event, u`/groups/${groupId}/sondages/parametres`, body),

  createPoll: (event: Event, groupId: string, body: CreatePollBody) => postJson<PollDetailResponse>(event, u`/groups/${groupId}/sondages`, body),

  getPoll: (event: Event, pollId: string) => getJson<PollDetailResponse>(event, u`/sondages/${pollId}`),

  respondToPoll: (event: Event, pollId: string, reponses: Array<{ optionId: string; valeur?: "OUI" | "SI_BESOIN" | "NON" }>) =>
    putJson<PollDetailResponse>(event, u`/sondages/${pollId}/reponse`, { reponses }),

  getPollResults: (event: Event, pollId: string) => getJson<PollResultsResponse>(event, u`/sondages/${pollId}/resultats`),

  closePoll: (event: Event, pollId: string) => postJson<PollDetailResponse>(event, u`/sondages/${pollId}/cloturer`, {}),

  getPollParticipants: (event: Event, pollId: string) => getJson<PollParticipantsResponseDto>(event, u`/sondages/${pollId}/participants-nominatifs`),

  createPollDebate: (event: Event, pollId: string, projectId: string) =>
    postJson<PollDebateResponseDto>(event, u`/sondages/${pollId}/sujet`, { projectId }),

  createPollEvent: (event: Event, pollId: string, body: { optionId?: string; categorie?: EventCategoryDto }) =>
    postJson<PollEventResponseDto>(event, u`/sondages/${pollId}/evenement`, body),

  // -- Slice 10 : événements et agenda ----------------------------------------

  getNextEvent: (event: Event, groupId: string) => getJson<NextEventResponse>(event, u`/groups/${groupId}/prochain-evenement`),

  listEvents: (
    event: Event,
    groupId: string,
    query: { section?: "A_VENIR" | "PASSES" | "MOIS" | "PROPOSITIONS"; mois?: string; projectId?: string; categorie?: EventCategoryDto; limit?: number; offset?: number } = {},
  ) =>
    getJson<EventsListResponse>(
      event,
      withQuery(u`/groups/${groupId}/evenements`, {
        section: query.section,
        mois: query.mois,
        projectId: query.projectId,
        categorie: query.categorie,
        limit: query.limit === undefined ? undefined : String(query.limit),
        offset: query.offset === undefined ? undefined : String(query.offset),
      }),
    ),

  getEvent: (event: Event, eventId: string) => getJson<EventDetailResponse>(event, u`/agenda/evenements/${eventId}`),

  createEvent: (event: Event, groupId: string, body: CreateEventBody) => postJson<EventDetailResponse>(event, u`/groups/${groupId}/evenements`, body),

  proposeEvent: (event: Event, groupId: string, body: CreateEventBody) =>
    postJson<EventDetailResponse>(event, u`/groups/${groupId}/evenements/propositions`, body),

  updateEvent: (event: Event, eventId: string, body: UpdateEventBody) => patchJson<EventDetailResponse>(event, u`/agenda/evenements/${eventId}`, body),

  cancelEvent: (event: Event, eventId: string, motif: string | null) =>
    postJson<EventDetailResponse>(event, u`/agenda/evenements/${eventId}/annuler`, { motif }),

  validateEvent: (event: Event, eventId: string) => postJson<EventDetailResponse>(event, u`/agenda/evenements/${eventId}/valider`, {}),

  refuseEvent: (event: Event, eventId: string, motif: string) => postJson<EventDetailResponse>(event, u`/agenda/evenements/${eventId}/refuser`, { motif }),

  /** Retire sa proposition d'événement (son auteur, tant qu'elle est en attente). */
  withdrawEvent: (event: Event, eventId: string) => deleteJson<{ ok: true }>(event, u`/agenda/evenements/${eventId}`),

  /** Retire la réponse (ou le rang en liste d'attente) d'une personne : organisateur, administrateur, modérateur. */
  removeEventResponse: (event: Event, eventId: string, userId: string) =>
    deleteJson<{ ok: true }>(event, u`/agenda/evenements/${eventId}/reponses/${userId}`),

  respondToEvent: (event: Event, eventId: string, body: { reponse: "VIENT" | "PEUT_ETRE" | "NE_VIENT_PAS"; personnes?: number }) =>
    putJson<EventDetailResponse>(event, u`/agenda/evenements/${eventId}/reponse`, body),

  getEventParticipants: (event: Event, eventId: string) => getJson<EventParticipantsResponse>(event, u`/agenda/evenements/${eventId}/participants`),

  /** Réponse brute (fichier `.ics`) : le serveur web relaie le fichier et ses en-têtes au navigateur. */
  fetchEventIcs: (event: Event, eventId: string) => apiFetch(event, u`/agenda/evenements/${eventId}/calendrier.ics`),

  // -- Slice 9 : annonces et bloc « À la une » ---------------------------------

  getHighlights: (event: Event, groupId: string) => getJson<GroupHighlightsResponse>(event, u`/groups/${groupId}/a-la-une`),

  listAnnouncements: (
    event: Event,
    groupId: string,
    query: { section?: AnnouncementSectionDto; projectId?: string; niveau?: AnnouncementLevelDto; q?: string; limit?: number; offset?: number } = {},
  ) =>
    getJson<AnnouncementsListResponse>(
      event,
      withQuery(u`/groups/${groupId}/annonces`, {
        section: query.section,
        projectId: query.projectId,
        niveau: query.niveau,
        q: query.q,
        limit: query.limit === undefined ? undefined : String(query.limit),
        offset: query.offset === undefined ? undefined : String(query.offset),
      }),
    ),

  createAnnouncement: (event: Event, groupId: string, body: CreateAnnouncementBody) =>
    postJson<AnnouncementDetailResponse>(event, u`/groups/${groupId}/annonces`, body),

  getAnnouncement: (event: Event, announcementId: string) =>
    getJson<AnnouncementDetailResponse>(event, u`/annonces/${announcementId}`),

  updateAnnouncement: (event: Event, announcementId: string, body: UpdateAnnouncementBody) =>
    patchJson<AnnouncementDetailResponse>(event, u`/annonces/${announcementId}`, body),

  retireAnnouncement: (event: Event, announcementId: string) =>
    postJson<AnnouncementDetailResponse>(event, u`/annonces/${announcementId}/retirer`, {}),

  pinAnnouncement: (event: Event, announcementId: string, pinned: boolean) =>
    postJson<AnnouncementDetailResponse>(event, u`/annonces/${announcementId}/${pinned ? "epingler" : "desepingler"}`, {}),

  recordAnnouncementView: (event: Event, announcementId: string) =>
    postJson<{ recorded: boolean }>(event, u`/annonces/${announcementId}/vue`, {}),

  confirmAnnouncementRead: (event: Event, announcementId: string) =>
    postJson<AnnouncementConfirmReadResponse>(event, u`/annonces/${announcementId}/lue`, {}),

  getAnnouncementReaders: (event: Event, announcementId: string) =>
    getJson<AnnouncementReadersResponse>(event, u`/annonces/${announcementId}/lecture`),

  getAnnouncementSettings: (event: Event, groupId: string) =>
    getJson<AnnouncementSettingsResponse>(event, u`/groups/${groupId}/parametres-annonces`),

  updateAnnouncementSettings: (event: Event, groupId: string, body: UpdateAnnouncementSettingsBody) =>
    putJson<AnnouncementSettingsResponse>(event, u`/groups/${groupId}/parametres-annonces`, body),

  requestCode: (event: Event, body: RequestCodeBody) =>
    postJson<RequestCodeResponse>(event, "/auth/request-code", body),

  verifyCode: (event: Event, body: VerifyCodeBody) =>
    postJson<SessionResponse>(event, "/auth/verify-code", body),

  verifyLinkInfo: (event: Event, token: string) =>
    getJson<VerifyLinkInfoResponse>(event, withQuery("/auth/verify-link", { token })),

  consumeLink: (event: Event, body: ConsumeLinkBody) =>
    postJson<SessionResponse>(event, "/auth/consume-link", body),

  completeProfile: (event: Event, name: string) =>
    postJson<{ name: string }>(event, "/auth/complete-profile", { name }),

  me: (event: Event) => getJson<MeResponse>(event, "/me"),

  createGroup: (event: Event, body: CreateGroupBody) =>
    postJson<GroupResponse>(event, "/groups", body),

  listGroups: (event: Event) => getJson<GroupResponse[]>(event, "/groups"),

  listActiveInvitations: (event: Event, groupId: string) =>
    getJson<ActiveInvitation[]>(event, u`/groups/${groupId}/invitations`),

  createInvitation: (event: Event, groupId: string) =>
    postJson<CreateInvitationResponse>(event, u`/groups/${groupId}/invitations`, {}),

  revokeInvitation: (event: Event, groupId: string, invitationId: string) =>
    postJson<{ id: string }>(event, u`/groups/${groupId}/invitations/${invitationId}/revoke`, {}),

  getInvitationPublicInfo: (event: Event, token: string) =>
    getJson<InvitationPublicInfoResponse>(event, u`/invitations/${token}`),

  joinInvitation: (event: Event, token: string) =>
    postJson<JoinResponse>(event, u`/invitations/${token}/join`, {}),

  listMembershipRequests: (event: Event, groupId: string) =>
    getJson<MembershipRequestItem[]>(event, u`/groups/${groupId}/membership-requests`),

  validateMembership: (event: Event, groupId: string, membershipId: string) =>
    postJson<{ membershipId: string; status: "ACTIF" }>(
      event,
      u`/groups/${groupId}/members/${membershipId}/validate`,
      {},
    ),

  listGroupMemberNames: (event: Event, groupId: string) =>
    getJson<GroupMemberName[]>(event, u`/groups/${groupId}/members/names`),

  // -- Slice 2a : Projet, Sujet, Argument, Question -------------------------

  createProject: (event: Event, groupId: string, body: CreateProjectBody) =>
    postJson<ProjectResponse>(event, u`/groups/${groupId}/projects`, body),

  getProject: (event: Event, projectId: string) => getJson<ProjectResponse>(event, u`/projects/${projectId}`),

  listProjects: (event: Event, groupId: string) =>
    getJson<ProjectOverviewResponse[]>(event, u`/groups/${groupId}/projects`),

  closeProject: (event: Event, projectId: string) => postJson<ProjectResponse>(event, u`/projects/${projectId}/close`, {}),

  reopenProject: (event: Event, projectId: string) => postJson<ProjectResponse>(event, u`/projects/${projectId}/reopen`, {}),

  listProjectActions: (event: Event, projectId: string) =>
    getJson<ProjectActionDto[]>(event, u`/projects/${projectId}/a-faire`),

  // -- Slice 8 : accueil, épingles, quitter / annuler / refuser -------------------

  getHome: (event: Event) => getJson<HomeResponse>(event, "/accueil"),
  /** Tranche 18 : liste « À faire maintenant » (toutes les actions attendues, tous groupes actifs). */
  getTodo: (event: Event) => getJson<TodoResponse>(event, "/accueil/a-faire"),

  pinGroup: (event: Event, groupId: string) => postJson<{ groupId: string }>(event, u`/groups/${groupId}/epingle`, {}),

  unpinGroup: (event: Event, groupId: string) => postJson<{ groupId: string }>(event, u`/groups/${groupId}/desepingle`, {}),

  moveGroup: (event: Event, groupId: string, direction: "UP" | "DOWN") =>
    postJson<{ groupId: string; moved: boolean }>(
      event,
      u`/groups/${groupId}/epingle/${direction === "UP" ? "monter" : "descendre"}`,
      {},
    ),

  leaveGroup: (event: Event, groupId: string) => postJson<{ groupId: string }>(event, u`/groups/${groupId}/quitter`, {}),

  cancelMembershipRequest: (event: Event, groupId: string) =>
    postJson<{ groupId: string }>(event, u`/groups/${groupId}/demande/annuler`, {}),

  acknowledgeRefusal: (event: Event, groupId: string) =>
    postJson<{ groupId: string }>(event, u`/groups/${groupId}/demande/refus-vu`, {}),

  refuseMembership: (event: Event, groupId: string, membershipId: string) =>
    postJson<{ groupId: string }>(event, u`/groups/${groupId}/members/${membershipId}/refuse`, {}),

  listParticipants: (event: Event, groupId: string) =>
    getJson<ParticipantDto[]>(event, u`/groups/${groupId}/participants`),

  /** Tranche 17 : changement de rôle d'un membre actif (administrateur). */
  changeMemberRole: (event: Event, groupId: string, userId: string, role: "ADMINISTRATEUR" | "MODERATEUR" | "MEMBRE") =>
    patchJson<ChangeMemberRoleResponse>(event, u`/groups/${groupId}/members/${userId}/role`, { role }),

  /** Tranche 17 : transfert de l'administration (la cible devient administrateur, l'appelant modérateur). */
  transferAdministration: (event: Event, groupId: string, userId: string) =>
    postJson<TransferAdministrationResponse>(event, u`/groups/${groupId}/transfer-administration`, { userId }),

  proposeSujet: (event: Event, projectId: string, body: ProposeSujetBody) =>
    postJson<SujetResponse>(event, u`/projects/${projectId}/sujets`, body),

  listSujets: (event: Event, projectId: string) =>
    getJson<SujetResponse[]>(event, u`/projects/${projectId}/sujets`),

  getSujet: (event: Event, sujetId: string) => getJson<SujetResponse>(event, u`/sujets/${sujetId}`),

  validateSujet: (event: Event, sujetId: string) =>
    postJson<SujetResponse>(event, u`/sujets/${sujetId}/validate`, {}),

  refuseSujet: (event: Event, sujetId: string, motif: string) =>
    postJson<SujetResponse>(event, u`/sujets/${sujetId}/refuse`, { motif }),

  openVoteInteret: (event: Event, sujetId: string) =>
    postJson<SujetResponse>(event, u`/sujets/${sujetId}/open-vote-interet`, {}),

  openDebatDirectly: (event: Event, sujetId: string) =>
    postJson<SujetResponse>(event, u`/sujets/${sujetId}/open-debat`, {}),

  voteInteret: (event: Event, sujetId: string, valeur: VoteInteretValeur) =>
    postJson<{ valeur: VoteInteretValeur }>(event, u`/sujets/${sujetId}/vote-interet`, { valeur }),

  getVoteInteretSummary: (event: Event, sujetId: string) =>
    getJson<VoteInteretSummaryResponse>(event, u`/sujets/${sujetId}/vote-interet`),

  giveAvis: (event: Event, sujetId: string, valeur: AvisValeur) =>
    postJson<{ valeur: AvisValeur }>(event, u`/sujets/${sujetId}/avis`, { valeur }),

  getAvisSummary: (event: Event, sujetId: string) =>
    getJson<AvisSummaryResponse>(event, u`/sujets/${sujetId}/avis`),

  getBalance: (event: Event, sujetId: string) => getJson<BalanceResponse>(event, u`/sujets/${sujetId}/balance`),

  listArgumentsBySide: (event: Event, sujetId: string, orientation: "POUR" | "CONTRE") =>
    getJson<ArgumentWithCountsResponse[]>(event, u`/sujets/${sujetId}/arguments?orientation=${orientation}`),

  createArgument: (event: Event, sujetId: string, body: CreateArgumentBody) =>
    postJson<ArgumentWithCountsResponse>(event, u`/sujets/${sujetId}/arguments`, body),

  reactToArgument: (event: Event, argumentId: string, type: "D_ACCORD" | "PAS_D_ACCORD") =>
    postJson<{ dAccord: number; pasDAccord: number }>(event, u`/arguments/${argumentId}/react`, { type }),

  replyToArgument: (event: Event, argumentId: string, text: string) =>
    postJson<{ id: string }>(event, u`/arguments/${argumentId}/replies`, { text }),

  listArgumentReplies: (event: Event, argumentId: string) =>
    getJson<ArgumentReplyDto[]>(event, u`/arguments/${argumentId}/replies`),

  editArgument: (event: Event, argumentId: string, body: EditArgumentBody) =>
    patchJson<ArgumentWithCountsResponse>(event, u`/arguments/${argumentId}`, body),

  withdrawArgument: (event: Event, argumentId: string) =>
    postJson<{ deleted: boolean }>(event, u`/arguments/${argumentId}/withdraw`, {}),

  preciseArgument: (event: Event, argumentId: string, text: string) =>
    postJson<ArgumentWithCountsResponse>(event, u`/arguments/${argumentId}/precise`, { text }),

  createQuestion: (event: Event, sujetId: string, body: CreateQuestionBody) =>
    postJson<QuestionDto>(event, u`/sujets/${sujetId}/questions`, body),

  listQuestions: (event: Event, sujetId: string) =>
    getJson<QuestionDto[]>(event, u`/sujets/${sujetId}/questions`),

  getQuestion: (event: Event, questionId: string) =>
    getJson<QuestionDto>(event, u`/questions/${questionId}`),

  markQuestionInterest: (event: Event, questionId: string) =>
    postJson<{ interestedCount: number }>(event, u`/questions/${questionId}/interest`, {}),

  respondToQuestion: (event: Event, questionId: string, body: RespondToQuestionBody) =>
    postJson<{ id: string }>(event, u`/questions/${questionId}/responses`, body),

  listQuestionResponses: (event: Event, questionId: string) =>
    getJson<ResponseWithSupportDto[]>(event, u`/questions/${questionId}/responses`),

  supportResponse: (event: Event, responseId: string) =>
    postJson<{ supportCount: number }>(event, u`/responses/${responseId}/support`, {}),

  retainResponse: (event: Event, questionId: string, responseId: string) =>
    postJson<QuestionDto>(event, u`/questions/${questionId}/retain`, { responseId }),

  closeQuestionManually: (event: Event, questionId: string, body: CloseQuestionManuallyBody) =>
    postJson<QuestionDto>(event, u`/questions/${questionId}/close`, body),

  // -- Slice 3 : Problème à résoudre -----------------------------------------

  createProbleme: (event: Event, sujetId: string, body: CreateProblemeBody) =>
    postJson<ProblemeDto>(event, u`/sujets/${sujetId}/problemes`, body),

  listProblemes: (event: Event, sujetId: string) => getJson<ProblemeDto[]>(event, u`/sujets/${sujetId}/problemes`),

  getProbleme: (event: Event, problemeId: string) => getJson<ProblemeDto>(event, u`/problemes/${problemeId}`),

  giveProblemeAvis: (event: Event, problemeId: string, body: GiveProblemeAvisBody) =>
    postJson<ProblemeAvisSummaryResponse>(event, u`/problemes/${problemeId}/avis`, body),

  getProblemeAvisSummary: (event: Event, problemeId: string) =>
    getJson<ProblemeAvisSummaryResponse>(event, u`/problemes/${problemeId}/avis`),

  createSolution: (event: Event, problemeId: string, body: CreateSolutionBody) =>
    postJson<SolutionWithCountsDto>(event, u`/problemes/${problemeId}/solutions`, body),

  listSolutions: (event: Event, problemeId: string) =>
    getJson<SolutionWithCountsDto[]>(event, u`/problemes/${problemeId}/solutions`),

  supportSolution: (event: Event, solutionId: string) =>
    postJson<{ supportCount: number }>(event, u`/solutions/${solutionId}/support`, {}),

  proposeImprovement: (event: Event, solutionId: string, body: ProposeImprovementBody) =>
    postJson<SolutionWithCountsDto>(event, u`/solutions/${solutionId}/improvements`, body),

  replyToSolution: (event: Event, solutionId: string, body: ReplyToSolutionBody) =>
    postJson<{ id: string }>(event, u`/solutions/${solutionId}/replies`, body),

  listSolutionReplies: (event: Event, solutionId: string) =>
    getJson<SolutionReplyDto[]>(event, u`/solutions/${solutionId}/replies`),

  closeProblemeManually: (event: Event, problemeId: string, body: CloseProblemeManuallyBody) =>
    postJson<ProblemeDto>(event, u`/problemes/${problemeId}/close`, body),

  // -- Slice 3 : Choix à faire -------------------------------------------------

  createChoix: (event: Event, sujetId: string, body: CreateChoixBody) =>
    postJson<CreateChoixResponse>(event, u`/sujets/${sujetId}/choix`, body),

  listChoix: (event: Event, sujetId: string) => getJson<ChoixDto[]>(event, u`/sujets/${sujetId}/choix`),

  getChoix: (event: Event, choixId: string) => getJson<ChoixDto>(event, u`/choix/${choixId}`),

  listChoixOptions: (event: Event, choixId: string) => getJson<ChoixOptionDto[]>(event, u`/choix/${choixId}/options`),

  addChoixOption: (event: Event, choixId: string, body: AddChoixOptionBody) =>
    postJson<ChoixOptionDto>(event, u`/choix/${choixId}/options`, body),

  addAvantageInconvenient: (event: Event, optionId: string, body: AddAvantageInconvenientBody) =>
    postJson<ChoixItemWithCountsDto>(event, u`/choix-options/${optionId}/avantages-inconvenients`, body),

  reactToChoixItem: (event: Event, itemId: string, body: ReactToChoixItemBody) =>
    postJson<{ dAccord: number; pasDAccord: number }>(event, u`/choix-items/${itemId}/react`, body),

  getChoixBalance: (event: Event, choixId: string) => getJson<ChoixBalanceResponse>(event, u`/choix/${choixId}/balance`),

  giveChoixAvisRapide: (event: Event, choixId: string, body: GiveChoixAvisRapideBody) =>
    postJson<ChoixAvisRapideDto>(event, u`/choix/${choixId}/avis-rapide`, body),

  getChoixAvisRapideSummary: (event: Event, choixId: string) =>
    getJson<ChoixAvisRapideSummaryResponse>(event, u`/choix/${choixId}/avis-rapide`),

  startChoixVote: (event: Event, choixId: string) => postJson<ChoixDto>(event, u`/choix/${choixId}/start-vote`, {}),

  castChoixVote: (event: Event, choixId: string, body: CastChoixVoteBody) =>
    postJson<ChoixVoteResultsResponse>(event, u`/choix/${choixId}/vote`, body),

  getChoixResults: (event: Event, choixId: string) => getJson<ChoixVoteResultsResponse>(event, u`/choix/${choixId}/results`),

  // -- Slice 3 : Points d'accord ------------------------------------------------

  listTopPointsAccord: (event: Event, sujetId: string) =>
    getJson<PointAccordTopResponse>(event, u`/sujets/${sujetId}/points-accord`),

  listOtherPointsAccord: (event: Event, sujetId: string) =>
    getJson<PointAccordViewDto[]>(event, u`/sujets/${sujetId}/points-accord/autres`),

  validatePointAccord: (event: Event, argumentId: string) =>
    postJson<PointAccordViewDto>(event, u`/arguments/${argumentId}/point-accord/valider`, {}),

  // -- Slice 4 : Compte rendu ----------------------------------------------

  closeDebat: (event: Event, sujetId: string) =>
    postJson<CompteRenduDto>(event, u`/sujets/${sujetId}/cloturer-debat`, {}),

  getCompteRendu: (event: Event, sujetId: string) =>
    getJson<CompteRenduViewResponse>(event, u`/sujets/${sujetId}/compte-rendu`),

  addCompteRenduNote: (event: Event, compteRenduId: string, body: AddCompteRenduNoteBody) =>
    postJson<CompteRenduNoteDto>(event, u`/comptes-rendus/${compteRenduId}/notes`, body),

  retireLigneCompteRendu: (event: Event, compteRenduId: string, body: RetireLigneBody) =>
    postJson<CompteRenduDto>(event, u`/comptes-rendus/${compteRenduId}/retraits`, body),

  reportCompteRenduSignalement: (event: Event, compteRenduId: string, body: ReportSignalementBody) =>
    postJson<CompteRenduSignalementDto>(event, u`/comptes-rendus/${compteRenduId}/signalements`, body),

  respondToSignalement: (event: Event, signalementId: string, body: RespondSignalementBody) =>
    postJson<CompteRenduSignalementDto>(event, u`/signalements/${signalementId}/reponse`, body),

  approveAndPublishCompteRendu: (event: Event, compteRenduId: string) =>
    postJson<CompteRenduDto>(event, u`/comptes-rendus/${compteRenduId}/approuver`, {}),

  // -- Slice 4 : Vote final --------------------------------------------------

  castVoteFinal: (event: Event, sujetId: string, body: CastVoteFinalBody) =>
    postJson<VoteFinalParticipationResponse>(event, u`/sujets/${sujetId}/vote-final`, body),

  getVoteFinalParticipation: (event: Event, sujetId: string) =>
    getJson<VoteFinalParticipationResponse>(event, u`/sujets/${sujetId}/vote-final/participation`),

  getVoteFinalResults: (event: Event, sujetId: string) =>
    getJson<VoteFinalResultsResponse>(event, u`/sujets/${sujetId}/vote-final/results`),

  maskVoteComment: (event: Event, voteId: string, body: MaskVoteCommentBody) =>
    postJson<{ id: string }>(event, u`/votes-finaux/${voteId}/masquer`, body),

  // -- Slice 4 : Réalisation --------------------------------------------------

  designateResponsable: (event: Event, sujetId: string, body: DesignateResponsableBody) =>
    postJson<ResponsableDto>(event, u`/sujets/${sujetId}/responsables`, body),

  listResponsables: (event: Event, sujetId: string) =>
    getJson<ResponsableDto[]>(event, u`/sujets/${sujetId}/responsables`),

  respondToResponsable: (event: Event, responsableId: string, body: RespondResponsableBody) =>
    postJson<ResponsableDto>(event, u`/responsables/${responsableId}/reponse`, body),

  createTache: (event: Event, sujetId: string, body: CreateTacheBody) =>
    postJson<TacheDto>(event, u`/sujets/${sujetId}/taches`, body),

  listTaches: (event: Event, sujetId: string) => getJson<TacheDto[]>(event, u`/sujets/${sujetId}/taches`),

  getTacheDetail: (event: Event, tacheId: string) => getJson<TacheDetailResponse>(event, u`/taches/${tacheId}`),

  updateTacheStatut: (event: Event, tacheId: string, body: UpdateTacheStatutBody) =>
    postJson<TacheDto>(event, u`/taches/${tacheId}/statut`, body),

  setTacheLieu: (event: Event, tacheId: string, body: SetTacheLieuBody) =>
    postJson<TacheLieuDto>(event, u`/taches/${tacheId}/lieu`, body),

  createCreneau: (event: Event, tacheId: string, body: CreateCreneauBody) =>
    postJson<CreneauDto>(event, u`/taches/${tacheId}/creneaux`, body),

  listCreneaux: (event: Event, tacheId: string) => getJson<CreneauDto[]>(event, u`/taches/${tacheId}/creneaux`),

  inscrireCreneau: (event: Event, creneauId: string, body: InscrireCreneauBody) =>
    postJson<InscriptionDto>(event, u`/creneaux/${creneauId}/inscriptions`, body),

  proposerAide: (event: Event, tacheId: string) => postJson<TacheAideDto>(event, u`/taches/${tacheId}/aide`, {}),

  respondToAide: (event: Event, aideId: string, body: RespondAideBody) =>
    postJson<TacheAideDto>(event, u`/aides/${aideId}/reponse`, body),

  addTacheNouvelle: (event: Event, tacheId: string, body: AddNouvelleBody) =>
    postJson<TacheNouvelleDto>(event, u`/taches/${tacheId}/nouvelles`, body),

  confirmerTermine: (event: Event, sujetId: string) =>
    postJson<SujetResponse>(event, u`/sujets/${sujetId}/confirmer-termine`, {}),

  // -- Slice 5 : Modération et anonymat ---------------------------------------

  updateGroupAnonymatMode: (event: Event, groupId: string, mode: AnonymatModeDto) =>
    postJson<GroupResponse>(event, u`/groups/${groupId}/anonymat-mode`, { mode }),

  updateSeuilMasquageAuto: (event: Event, groupId: string, seuil: number) =>
    postJson<GroupResponse>(event, u`/groups/${groupId}/seuil-masquage-auto`, { seuil }),

  updateSujetAnonymatMode: (event: Event, sujetId: string, mode: AnonymatModeDto) =>
    postJson<SujetResponse>(event, u`/sujets/${sujetId}/anonymat-mode`, { mode }),

  reportArgument: (event: Event, argumentId: string, body: ReportContentBody) =>
    postJson<ReportContentResponse>(event, u`/arguments/${argumentId}/report`, body),

  listSignalements: (event: Event, groupId: string, statut?: "EN_ATTENTE" | "TRAITE") =>
    getJson<SignalementDto[]>(event, withQuery(u`/groups/${groupId}/moderation/signalements`, { statut })),

  treatSignalement: (event: Event, signalementId: string, body: TreatSignalementBody) =>
    postJson<SignalementDto>(event, u`/moderation/signalements/${signalementId}/treat`, body),

  revealIdentite: (event: Event, signalementId: string) =>
    postJson<RevealIdentiteResponse>(event, u`/moderation/signalements/${signalementId}/reveal-identite`, {}),

  applySanction: (event: Event, groupId: string, body: ApplySanctionBody) =>
    postJson<SanctionDto>(event, u`/groups/${groupId}/moderation/sanctions`, body),

  listSanctionsForGroup: (event: Event, groupId: string) =>
    getJson<SanctionDto[]>(event, u`/groups/${groupId}/moderation/sanctions`),

  listOwnSanctions: (event: Event, groupId: string) =>
    getJson<SanctionDto[]>(event, u`/groups/${groupId}/moderation/sanctions/mine`),

  contestSanction: (event: Event, sanctionId: string, body: ContestSanctionBody) =>
    postJson<SanctionDto>(event, u`/moderation/sanctions/${sanctionId}/contest`, body),

  examineContestation: (event: Event, sanctionId: string, body: ExamineContestationBody) =>
    postJson<SanctionDto>(event, u`/moderation/sanctions/${sanctionId}/examine-contestation`, body),

  getModerationJournal: (event: Event, groupId: string) =>
    getJson<ModerationJournalEntryDto[]>(event, u`/groups/${groupId}/moderation/journal`),

  // -- Slice 6 : Notifications et temps réel -----------------------------------

  /** Une page de notifications + le nombre TOTAL (en-tête X-Total-Count de l'API). */
  listNotifications: async (event: Event, groupId?: string, page?: { limit: number; offset: number }) => {
    const { data, headers } = await apiJsonWithHeaders<NotificationDayGroupDto[]>(event, withQuery("/notifications", { groupId, limit: page ? String(page.limit) : undefined, offset: page ? String(page.offset) : undefined }), { method: "GET" });
    const total = Number(headers.get("x-total-count"));
    return { days: data, total: Number.isFinite(total) && total >= 0 ? total : null };
  },

  getUnreadNotificationCount: (event: Event) => getJson<UnreadCountResponse>(event, "/notifications/unread-count"),

  markNotificationRead: (event: Event, notificationId: string) =>
    postJson<NotificationDto>(event, u`/notifications/${notificationId}/lue`, {}),

  markAllNotificationsRead: (event: Event, groupId?: string) =>
    postJson<MarkAllReadResponse>(event, withQuery("/notifications/tout-lire", { groupId }), {}),

  /** Appareils connectés (sessions serveur actives). */
  listAuthSessions: (event: Event) => getJson<AuthSessionsResponse>(event, "/auth/sessions"),
  revokeAuthSession: (event: Event, sessionId: string) => deleteJson<{ revoked: true; current: boolean }>(event, u`/auth/sessions/${sessionId}`),
  logoutAllSessions: (event: Event) => postJson<{ message: string }>(event, "/auth/logout-all", {}),

  getNotificationPreferences: (event: Event) => getJson<NotificationPreferencesResponse>(event, "/notifications/preferences"),

  setGeneralNotificationPreference: (event: Event, canalEmail: NotificationCanalEmailDto) =>
    postJson<SetGeneralPreferenceBody>(event, "/notifications/preferences", { canalEmail }),

  setGroupNotificationPreference: (event: Event, groupId: string, mode: GroupNotificationModeDto) =>
    postJson<SetGroupPreferenceBody & { groupId: string }>(event, u`/groups/${groupId}/notifications/preference`, { mode }),
};
