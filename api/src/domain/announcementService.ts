import { resolveMemberNames } from "./memberNames";
import { hasLineBreak, hasUnsafeTextChars } from "./textSafety";
import {
  canEditAnnouncement,
  canManageAnnouncement,
  canPublishAnnouncement,
  computeDefaultEndsAt,
  defaultReadConfirmation,
  deriveStatus,
  isVisibleTo,
  sortForUne,
} from "./announcementLifecycle";
import type { AnnouncementSchedulerPort } from "./announcementSchedulerPort";
import type { HomeInvalidator } from "./homeInvalidation";
import type { NotificationService } from "./notificationService";
import { claimAndDeliver, sweepEach } from "./deliveryEngine";
import { isActiveMember, isProjectClosed, PROJECT_CLOSED_MESSAGE } from "./permissions";
import type {
  AnnouncementPatch,
  AnnouncementRepository,
  AnnouncementSettingsPatch,
  AnnouncementListSection,
  AuthRepository,
  GroupRepository,
  ModerationRepository,
  ProjectRepository,
} from "./repositories";
import {
  fail,
  ok,
  type Announcement,
  type AnnouncementLevel,
  type AnnouncementStatus,
  type Group,
  type Membership,
  type Result,
} from "./types";

/**
 * Tranche 9 : annonces (doc/annonces-evenements-sondages.md §3).
 *
 * Décisions documentées (gan-harness/generator-state.md) :
 *  - publier : administrateur toujours ; modérateur pour Information/Important, Urgent seulement si le
 *    groupe l'autorise (R-1020) ; un membre simple ne publie jamais (la doc ne prévoit pas de proposition) ;
 *  - modifier : tout administrateur ou l'auteur (administrateur/modérateur actif) ; retirer et épingler :
 *    administrateur ou modérateur, y compris les annonces des autres ;
 *  - un projet clos refuse la création et la modification d'une annonce rattachée (`PROJECT_CLOSED`) ;
 *    retirer et épingler restent possibles (ménage), tout comme la confirmation de lecture (accusé personnel) ;
 *  - une annonce programmée ou retirée n'existe, pour tout autre que l'auteur et les administrateurs, que sous
 *    la forme d'un 404 (aucune fuite d'existence) ;
 *  - jamais de `new Date()` ici : `now` est injecté par l'appelant.
 */

export type AnnouncementError =
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID_INPUT"
  | "PROJECT_CLOSED"
  | "URGENT_CONFIRMATION_REQUIRED"
  | "ALREADY_RETIRED"
  | "NOT_REQUIRED"
  | "NOT_PUBLISHED"
  | "TOO_MANY_ANNOUNCEMENTS";

/** Erreurs par opération : chaque route ne déclare (et le compilateur ne vérifie) que les statuts HTTP réellement possibles. */
export type AnnouncementCreateError =
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID_INPUT"
  | "PROJECT_CLOSED"
  | "URGENT_CONFIRMATION_REQUIRED"
  | "TOO_MANY_ANNOUNCEMENTS";
export type AnnouncementUpdateError = AnnouncementCreateError | "ALREADY_RETIRED";
export type AnnouncementAccessError = "FORBIDDEN" | "NOT_FOUND";
export type AnnouncementManageError = AnnouncementAccessError | "ALREADY_RETIRED";
export type AnnouncementConfirmError = AnnouncementAccessError | "NOT_REQUIRED" | "NOT_PUBLISHED";
export type AnnouncementListError = AnnouncementAccessError | "INVALID_INPUT";

export const TITLE_MAX = 120;
export const TEXT_MAX = 5000;
export const MAX_SCHEDULE_AHEAD_DAYS = 366;
export const MAX_DURATION_DAYS = 365;
/** SEC-m1 : plafonds de débit (fenêtres glissantes, horloge injectée). L'Urgent est envoyé à tous, même hors préférences. */
export const URGENT_MAX_PER_GROUP_PER_DAY = 5;
export const ANNOUNCEMENTS_MAX_PER_AUTHOR_PER_HOUR = 20;
export const LIST_MAX_LIMIT = 50;
export const LIST_DEFAULT_LIMIT = 20;
export const UNE_MAX_ITEMS = 3;
const UNE_CANDIDATES = 200;
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
/** Une diffusion revendiquée mais jamais terminée (crash, redéploiement) est reprise par le balayage après ce délai. */
export const NOTIFY_CLAIM_RETRY_MS = 10 * 60 * 1000;
/** Nouvelle tentative rapprochée quand la diffusion d'une annonce publiée à la création échoue entièrement. */
const IMMEDIATE_RETRY_DELAY_MS = 30 * 1000;

export interface AnnouncementSummary {
  announcement: Announcement;
  status: AnnouncementStatus;
  /** L'utilisateur courant a confirmé sa lecture. */
  confirmedByMe: boolean;
  auteurNom: string | null;
  projectName: string | null;
}

export interface AnnouncementDetail extends AnnouncementSummary {
  canEdit: boolean;
  canManage: boolean;
  canSeeReaders: boolean;
  /** Nombre de personnes ayant ouvert l'annonce (administrateurs, modérateurs, auteur uniquement). */
  vuPar: number | null;
  /** Rend possible le lien « J'ai une question » (projet de l'annonce) côté web. */
  isAuthor: boolean;
}

export interface AnnouncementReaders {
  vuPar: number;
  destinataires: number;
  confirmes: number;
  /** `null` si l'annonce ne demande pas de confirmation de lecture. */
  nonConfirmes: Array<{ userId: string; nom: string }> | null;
}

export interface AnnouncementSettings {
  moderateursPeuventPublierUrgent: boolean;
  confirmationLectureParDefaut: { INFORMATION: boolean; IMPORTANT: boolean; URGENT: boolean };
  dureeParDefautJours: number;
  /** R-1022 : annonces urgentes envoyées sur les 30 derniers jours (administrateurs uniquement). */
  urgentesSur30Jours: number | null;
}

export interface CreateAnnouncementInput {
  groupId: string;
  requestingUserId: string;
  titre: string;
  texte: string;
  niveau: AnnouncementLevel;
  projectId?: string | null;
  /** Absent ou dans le passé : publication immédiate. */
  publishAt?: Date;
  /** `undefined` : durée par défaut du groupe ; `null` : sans date de fin ; sinon la date choisie. */
  endsAt?: Date | null;
  readConfirmationRequired?: boolean;
  confirmeUrgent?: boolean;
  now: Date;
}

export interface UpdateAnnouncementInput {
  announcementId: string;
  requestingUserId: string;
  titre?: string;
  texte?: string;
  niveau?: AnnouncementLevel;
  projectId?: string | null;
  publishAt?: Date;
  endsAt?: Date | null;
  readConfirmationRequired?: boolean;
  confirmeUrgent?: boolean;
  now: Date;
}

export interface ListAnnouncementsInput {
  groupId: string;
  requestingUserId: string;
  section?: AnnouncementListSection;
  projectId?: string;
  niveau?: AnnouncementLevel;
  q?: string;
  limit?: number;
  offset?: number;
  now: Date;
}

export interface AnnouncementService {
  create(input: CreateAnnouncementInput): Promise<Result<Announcement, AnnouncementCreateError>>;
  update(input: UpdateAnnouncementInput): Promise<Result<Announcement, AnnouncementUpdateError>>;
  /** Renvoie le détail construit sans contrôle de visibilité : un modérateur qui retire l'annonce d'un autre ne la voit plus ensuite. */
  retire(input: { announcementId: string; requestingUserId: string; now: Date }): Promise<Result<AnnouncementDetail, AnnouncementManageError>>;
  setPinned(input: {
    announcementId: string;
    requestingUserId: string;
    pinned: boolean;
    now: Date;
  }): Promise<Result<Announcement, AnnouncementManageError>>;
  get(input: { announcementId: string; requestingUserId: string; now: Date }): Promise<Result<AnnouncementDetail, AnnouncementAccessError>>;
  /** Enregistre la vue à l'ouverture (idempotent). Jamais pour l'auteur ni pour une annonce non publiée. */
  recordView(input: {
    announcementId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<{ recorded: boolean }, AnnouncementAccessError>>;
  confirmRead(input: {
    announcementId: string;
    requestingUserId: string;
    now: Date;
  }): Promise<Result<{ alreadyConfirmed: boolean }, AnnouncementConfirmError>>;
  readers(input: { announcementId: string; requestingUserId: string; now: Date }): Promise<Result<AnnouncementReaders, AnnouncementAccessError>>;
  list(input: ListAnnouncementsInput): Promise<Result<{ items: AnnouncementSummary[]; total: number; limit: number; offset: number }, AnnouncementListError>>;
  /** Bloc « À la une » : au plus `UNE_MAX_ITEMS` annonces en cours, la plus importante d'abord. */
  listForUne(input: { groupId: string; requestingUserId: string; now: Date }): Promise<Result<AnnouncementSummary[], "FORBIDDEN">>;
  getSettings(input: { groupId: string; requestingUserId: string; now: Date }): Promise<Result<AnnouncementSettings, AnnouncementAccessError>>;
  updateSettings(input: {
    groupId: string;
    requestingUserId: string;
    patch: AnnouncementSettingsPatch;
    now: Date;
  }): Promise<Result<AnnouncementSettings, AnnouncementListError>>;
  /**
   * Tâche de publication (immédiate ou différée) : revendique atomiquement l'annonce puis émet ses
   * notifications. Idempotent : une annonce retirée, terminée, pas encore due ou déjà notifiée n'émet rien.
   */
  publishDue(input: { announcementId: string; now: Date }): Promise<{ notified: boolean }>;
  /** Filet de sécurité : publie les annonces dues jamais notifiées (tâche périodique). */
  sweepDue(input: { now: Date; limit?: number }): Promise<number>;
}

export function createAnnouncementService(deps: {
  groupRepo: GroupRepository;
  projectRepo: ProjectRepository;
  announcementRepo: AnnouncementRepository;
  authRepo: Pick<AuthRepository, "findUsersByIds">;
  notificationService?: NotificationService;
  homeInvalidator?: HomeInvalidator;
  scheduler?: AnnouncementSchedulerPort;
  moderationRepo?: ModerationRepository;
}): AnnouncementService {
  const { groupRepo, projectRepo, announcementRepo, authRepo, notificationService, homeInvalidator, scheduler, moderationRepo } = deps;

  const isAdmin = (m: Membership | null) => !!m && m.status === "ACTIF" && m.role === "ADMINISTRATEUR";

  async function requireMember(
    groupId: string,
    userId: string,
    now: Date,
    message = "Seul un membre actif du groupe peut consulter ses annonces.",
  ): Promise<Result<Membership, "FORBIDDEN">> {
    const membership = await groupRepo.findMembership(userId, groupId, now);
    if (!isActiveMember(membership)) return fail("FORBIDDEN", message);
    return ok(membership);
  }

  /** Charge l'annonce pour un membre : 404 si inconnue OU invisible pour lui (programmée/retirée), 403 si non membre. */
  async function loadVisible(
    announcementId: string,
    userId: string,
    now: Date,
  ): Promise<Result<{ announcement: Announcement; membership: Membership }, AnnouncementAccessError>> {
    const announcement = await announcementRepo.findById(announcementId);
    if (!announcement) return fail("NOT_FOUND", "Annonce introuvable.");
    const member = await requireMember(announcement.groupId, userId, now);
    if (!member.ok) return member;
    if (!isVisibleTo(announcement, { userId, isAdministrator: isAdmin(member.value) }, now)) {
      return fail("NOT_FOUND", "Annonce introuvable.");
    }
    return ok({ announcement, membership: member.value });
  }

  function validateText(titre: string, texte: string): Result<{ titre: string; texte: string }, "INVALID_INPUT"> {
    const t = titre.trim();
    const x = texte.trim();
    // Défense en profondeur (le schéma de la route refuse déjà ces caractères) : le service reste sûr appelé seul.
    if (hasUnsafeTextChars(t) || hasLineBreak(t)) return fail("INVALID_INPUT", "Le titre contient un caractère non autorisé (saut de ligne, caractère nul).");
    if (hasUnsafeTextChars(x)) return fail("INVALID_INPUT", "Le texte contient un caractère non autorisé.");
    if (t.length < 1 || t.length > TITLE_MAX) return fail("INVALID_INPUT", `Le titre est obligatoire (${TITLE_MAX} caractères maximum).`);
    if (x.length < 1 || x.length > TEXT_MAX) return fail("INVALID_INPUT", `Le texte est obligatoire (${TEXT_MAX} caractères maximum).`);
    return ok({ titre: t, texte: x });
  }

  /** Plafond de débit de l'Urgent par groupe (24 h glissantes). */
  async function checkUrgentQuota(groupId: string, now: Date): Promise<Result<null, "TOO_MANY_ANNOUNCEMENTS">> {
    const recent = await announcementRepo.countUrgentCreatedSince(groupId, new Date(now.getTime() - DAY_MS));
    if (recent >= URGENT_MAX_PER_GROUP_PER_DAY) {
      return fail(
        "TOO_MANY_ANNOUNCEMENTS",
        `Ce groupe a déjà publié ${URGENT_MAX_PER_GROUP_PER_DAY} annonces urgentes sur les dernières 24 heures. Une annonce urgente est envoyée à tous : réessayez plus tard.`,
      );
    }
    return ok(null);
  }

  async function journalUrgent(a: Announcement, now: Date): Promise<void> {
    try {
      await moderationRepo?.addJournalEntry({
        groupId: a.groupId,
        type: "ANNONCE_URGENTE_PUBLIEE",
        authorUserId: a.createdByUserId,
        resumeJson: { annonceId: a.id, titre: a.titre, programmee: a.publishAt.getTime() > now.getTime() },
        now,
      });
    } catch (err: unknown) {
      // La publication est faite : un journal indisponible ne l'annule pas.
      // eslint-disable-next-line no-console
      console.error("[annonce] journal de l'annonce urgente non écrit", err);
    }
  }

  async function checkProject(groupId: string, projectId: string | null): Promise<Result<null, "NOT_FOUND" | "PROJECT_CLOSED">> {
    if (projectId === null) return ok(null);
    const project = await projectRepo.findProjectById(projectId);
    // Un projet d'un autre groupe est indiscernable d'un projet inexistant (aucune fuite).
    if (!project || project.groupId !== groupId) return fail("NOT_FOUND", "Projet introuvable dans ce groupe.");
    if (isProjectClosed(project)) return fail("PROJECT_CLOSED", PROJECT_CLOSED_MESSAGE);
    return ok(null);
  }

  function isValidDate(d: Date): boolean {
    return d instanceof Date && !Number.isNaN(d.getTime());
  }

  async function summarizeAt(list: Announcement[], groupId: string, userId: string, now: Date): Promise<AnnouncementSummary[]> {
    if (list.length === 0) return [];
    const authorIds = Array.from(new Set(list.map((a) => a.createdByUserId)));
    const [confirmed, authors, projects] = await Promise.all([
      announcementRepo.listConfirmedAmong(
        list.map((a) => a.id),
        userId,
      ),
      resolveMemberNames({ authRepo, groupRepo }, groupId, authorIds),
      list.some((a) => a.projectId !== null) ? projectRepo.listProjectsForGroup(groupId) : Promise.resolve([]),
    ]);
    const authorName = new Map([...authors].map(([id, entry]) => [id, entry.name]));
    const projectName = new Map(projects.map((p) => [p.id, p.name]));
    return list.map((a) => ({
      announcement: a,
      status: deriveStatus(a, now),
      confirmedByMe: confirmed.has(a.id),
      auteurNom: authorName.get(a.createdByUserId) ?? null,
      projectName: a.projectId ? (projectName.get(a.projectId) ?? null) : null,
    }));
  }

  async function activeRecipients(group: Group, authorId: string, now: Date): Promise<string[]> {
    const memberships = await groupRepo.listMembershipsForGroup(group.id);
    const sanctions = moderationRepo ? await moderationRepo.listSanctionsForGroup(group.id) : [];
    const suspended = new Set(
      sanctions.filter((s) => s.niveau === "SUSPENSION" && s.expireAt !== null && s.expireAt.getTime() > now.getTime()).map((s) => s.userId),
    );
    return memberships.filter((m) => m.status === "ACTIF" && m.userId !== authorId && !suspended.has(m.userId)).map((m) => m.userId);
  }

  /**
   * Diffusion en trois temps, sûre en cas de crash :
   *  1. revendication atomique (`notifyClaimedAt`) — `notifiedAt` reste vide ;
   *  2. émission par destinataire, indépendante (un échec n'interrompt pas les autres), dédupliquée par
   *     (personne, annonce) : un rejeu n'envoie jamais deux fois la même notification ;
   *  3. `notifiedAt` posé APRÈS l'émission.
   * Crash entre 1 et 3 : la revendication expire (`NOTIFY_CLAIM_RETRY_MS`) et le balayage reprend, sans doublon.
   * Échec partiel : journalisé, l'annonce est terminée. Échec TOTAL : la revendication est libérée et l'exception
   * remonte (nouvelle tentative de pg-boss).
   */
  async function publishDue(input: { announcementId: string; now: Date }): Promise<{ notified: boolean }> {
    const { announcementId, now } = input;
    const { delivered } = await claimAndDeliver({
      label: "annonce",
      detail: announcementId,
      partial: "complete",
      claim: () => announcementRepo.claimNotification(announcementId, now, NOTIFY_CLAIM_RETRY_MS),
      run: async (claimed) => {
        const group = await groupRepo.findGroupById(claimed.groupId);
        // SEC-M1 : les droits de l'auteur sont revérifiés À L'HEURE de la publication (rétrogradé, exclu, suspendu,
        // ou réglage « modérateurs et Urgent » coupé depuis la programmation) ; sinon rien n'est envoyé, surtout pas
        // l'e-mail forcé de l'Urgent.
        if (group) {
          const author = await groupRepo.findMembership(claimed.createdByUserId, claimed.groupId, now);
          if (!canPublishAnnouncement(author, claimed.niveau, group)) {
            await retireForLostRights(claimed, now);
            return "abandon";
          }
        }
        if (group && notificationService) {
          const recipientUserIds = await activeRecipients(group, claimed.createdByUserId, now);
          await notificationService.emit({
            type: "ANNONCE_PUBLIEE",
            actorUserId: claimed.createdByUserId,
            recipientUserIds,
            groupId: claimed.groupId,
            lienUrl: `/groupes/${claimed.groupId}/annonces/${claimed.id}`,
            important: claimed.niveau !== "INFORMATION",
            // R-1021 : l'Urgent est envoyé à tous, même à ceux qui ont réduit leurs notifications.
            forceEmail: claimed.niveau === "URGENT",
            announcementId: claimed.id,
            groupable: false,
            context: { annonceTitre: claimed.titre, annonceNiveau: claimed.niveau, groupName: group.name },
            now,
          });
        }
        return "done";
      },
      release: (claimed) => announcementRepo.releaseNotificationClaim(claimed.id, claimed.notifyClaimedAt ?? now),
      complete: async (claimed) => {
        await announcementRepo.completeNotification(claimed.id, claimed.notifyClaimedAt ?? now, now);
      },
      afterComplete: async (claimed) => {
        await homeInvalidator?.invalidate({ groupId: claimed.groupId });
      },
    });
    return { notified: delivered };
  }

  /** Retrait par le système d'une annonce dont l'auteur a perdu le droit de la publier ; tracé dans le journal. */
  async function retireForLostRights(a: Announcement, now: Date): Promise<void> {
    const retired = await announcementRepo.retireIfActive(a.id, null, now);
    if (!retired) return;
    try {
      await moderationRepo?.addJournalEntry({
        groupId: a.groupId,
        type: "ANNONCE_RETIREE_SYSTEME",
        authorUserId: a.createdByUserId,
        resumeJson: { annonceId: a.id, titre: a.titre, niveau: a.niveau, raison: "DROIT_PERDU" },
        now,
      });
    } catch (err: unknown) {
      // eslint-disable-next-line no-console
      console.error("[annonce] retrait système : journal non écrit", err);
    }
    await homeInvalidator?.invalidate({ groupId: a.groupId });
  }

  async function afterPublicationChange(a: Announcement, now: Date): Promise<void> {
    if (a.publishAt.getTime() <= now.getTime()) {
      try {
        await publishDue({ announcementId: a.id, now });
      } catch (err: unknown) {
        // L'annonce est publiée même si la diffusion échoue : une relance rapprochée est planifiée et le balayage
        // périodique rattrape de toute façon.
        // eslint-disable-next-line no-console
        console.error("[annonce] diffusion impossible à la publication, nouvelle tentative planifiée", err);
        try {
          await scheduler?.schedulePublication({ announcementId: a.id, at: new Date(now.getTime() + IMMEDIATE_RETRY_DELAY_MS) });
        } catch {
          // Le balayage périodique reste le filet.
        }
      }
    } else if (scheduler) {
      try {
        await scheduler.schedulePublication({ announcementId: a.id, at: a.publishAt });
      } catch (err: unknown) {
        // Filet : `sweepDue` publiera l'annonce à l'heure même si la planification a échoué.
        // eslint-disable-next-line no-console
        console.error("[annonce] planification de la publication impossible (le filet périodique prendra le relais)", err);
      }
    }
  }

  async function buildDetail(announcement: Announcement, membership: Membership, userId: string, now: Date): Promise<AnnouncementDetail> {
    const [summary] = await summarizeAt([announcement], announcement.groupId, userId, now);
    if (!summary) throw new Error("summarizeAt doit renvoyer un élément par annonce");
    const isAuthor = announcement.createdByUserId === userId;
    // SEC-m2 : l'auteur ne voit les lectures que tant qu'il est administrateur/modérateur actif (un auteur
    // rétrogradé ou suspendu redevient un simple lecteur) ; les autres administrateurs/modérateurs les voient.
    const canSeeReaders = canManageAnnouncement(membership);
    const vuPar = canSeeReaders ? await announcementRepo.countViews(announcement.id) : null;
    return {
      ...summary,
      canEdit: canEditAnnouncement(membership, announcement) && announcement.retireeAt === null,
      canManage: canManageAnnouncement(membership) && announcement.retireeAt === null,
      canSeeReaders,
      vuPar,
      isAuthor,
    };
  }

  function readDefaultsOf(group: Group) {
    return {
      INFORMATION: group.annonceLectureInformation,
      IMPORTANT: group.annonceLectureImportant,
      URGENT: group.annonceLectureUrgent,
    };
  }

  async function settingsOf(group: Group, admin: boolean, now: Date): Promise<AnnouncementSettings> {
    const urgentes = admin ? await announcementRepo.countUrgentNotifiedSince(group.id, new Date(now.getTime() - 30 * DAY_MS)) : null;
    return {
      moderateursPeuventPublierUrgent: group.moderateursPeuventPublierUrgent,
      confirmationLectureParDefaut: readDefaultsOf(group),
      dureeParDefautJours: group.annonceDureeJours,
      urgentesSur30Jours: urgentes,
    };
  }

  return {
    async create(input) {
      const { groupId, requestingUserId, niveau, now } = input;
      const member = await requireMember(groupId, requestingUserId, now, "Vous ne pouvez pas publier d'annonce dans ce groupe.");
      if (!member.ok) return member;
      const group = await groupRepo.findGroupById(groupId);
      if (!group) return fail("NOT_FOUND", "Groupe introuvable.");
      if (!canPublishAnnouncement(member.value, niveau, group)) {
        return fail(
          "FORBIDDEN",
          niveau === "URGENT"
            ? "Seul un administrateur peut publier une annonce urgente (sauf réglage du groupe)."
            : "Seul un administrateur ou un modérateur actif peut publier une annonce.",
        );
      }
      const text = validateText(input.titre, input.texte);
      if (!text.ok) return text;
      if (!["INFORMATION", "IMPORTANT", "URGENT"].includes(niveau)) return fail("INVALID_INPUT", "Niveau d'importance inconnu.");

      const projectId = input.projectId ?? null;
      const project = await checkProject(groupId, projectId);
      if (!project.ok) return project;

      let publishAt = now;
      if (input.publishAt !== undefined) {
        if (!isValidDate(input.publishAt)) return fail("INVALID_INPUT", "Date de publication invalide.");
        if (input.publishAt.getTime() > now.getTime() + MAX_SCHEDULE_AHEAD_DAYS * DAY_MS) {
          return fail("INVALID_INPUT", "La publication ne peut pas être programmée à plus d'un an.");
        }
        if (input.publishAt.getTime() > now.getTime()) publishAt = input.publishAt;
      }

      let endsAt: Date | null;
      if (input.endsAt === undefined) endsAt = computeDefaultEndsAt(publishAt, group.annonceDureeJours);
      else if (input.endsAt === null) endsAt = null;
      else {
        if (!isValidDate(input.endsAt)) return fail("INVALID_INPUT", "Date de fin invalide.");
        if (input.endsAt.getTime() <= publishAt.getTime()) return fail("INVALID_INPUT", "La date de fin doit être postérieure à la publication.");
        endsAt = input.endsAt;
      }

      if (niveau === "URGENT" && input.confirmeUrgent !== true) {
        return fail("URGENT_CONFIRMATION_REQUIRED", "Une annonce urgente doit être confirmée avant sa publication (elle est envoyée à tous).");
      }

      // Plafonds contrôlés ET écrits sous verrou consultatif (par auteur, et par groupe pour l'Urgent) : atomique.
      const outcome = await announcementRepo.createWithinQuota(
        {
        groupId,
        projectId,
        createdByUserId: requestingUserId,
        titre: text.value.titre,
        texte: text.value.texte,
        niveau,
        publishAt,
        endsAt,
        readConfirmationRequired: input.readConfirmationRequired ?? defaultReadConfirmation(niveau, group),
        now,
        },
        {
          authorSince: new Date(now.getTime() - HOUR_MS),
          authorMax: ANNOUNCEMENTS_MAX_PER_AUTHOR_PER_HOUR,
          urgentGroup: { since: new Date(now.getTime() - DAY_MS), max: URGENT_MAX_PER_GROUP_PER_DAY },
        },
      );
      if ("exceeded" in outcome) {
        return fail(
          "TOO_MANY_ANNOUNCEMENTS",
          outcome.exceeded === "URGENT_GROUP"
            ? `Ce groupe a déjà publié ${URGENT_MAX_PER_GROUP_PER_DAY} annonces urgentes sur les dernières 24 heures. Une annonce urgente est envoyée à tous : réessayez plus tard.`
            : `Vous avez déjà publié ${ANNOUNCEMENTS_MAX_PER_AUTHOR_PER_HOUR} annonces dans l'heure. Réessayez un peu plus tard.`,
        );
      }
      const created = outcome.created;
      if (niveau === "URGENT") await journalUrgent(created, now);
      await afterPublicationChange(created, now);
      return ok(created);
    },

    async update(input) {
      const { announcementId, requestingUserId, now } = input;
      const loaded = await loadVisible(announcementId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      const { announcement, membership } = loaded.value;
      if (!canEditAnnouncement(membership, announcement)) {
        return fail("FORBIDDEN", "Seul un administrateur ou l'auteur de l'annonce peut la modifier.");
      }
      if (announcement.retireeAt !== null) return fail("ALREADY_RETIRED", "Cette annonce a été retirée : elle ne peut plus être modifiée.");
      const group = await groupRepo.findGroupById(announcement.groupId);
      if (!group) return fail("NOT_FOUND", "Groupe introuvable.");

      const niveau = input.niveau ?? announcement.niveau;
      if (!canPublishAnnouncement(membership, niveau, group)) {
        return fail("FORBIDDEN", "Seul un administrateur peut publier une annonce urgente (sauf réglage du groupe).");
      }
      if (niveau === "URGENT" && announcement.niveau !== "URGENT" && input.confirmeUrgent !== true) {
        return fail("URGENT_CONFIRMATION_REQUIRED", "Une annonce urgente doit être confirmée avant sa publication (elle est envoyée à tous).");
      }

      const becomesUrgent = niveau === "URGENT" && announcement.niveau !== "URGENT";
      if (becomesUrgent) {
        const quota = await checkUrgentQuota(announcement.groupId, now);
        if (!quota.ok) return quota;
      }

      const patch: AnnouncementPatch = {};
      if (input.titre !== undefined || input.texte !== undefined) {
        const text = validateText(input.titre ?? announcement.titre, input.texte ?? announcement.texte);
        if (!text.ok) return text;
        patch.titre = text.value.titre;
        patch.texte = text.value.texte;
      }
      if (input.niveau !== undefined) {
        if (!["INFORMATION", "IMPORTANT", "URGENT"].includes(input.niveau)) return fail("INVALID_INPUT", "Niveau d'importance inconnu.");
        patch.niveau = input.niveau;
      }
      if (input.projectId !== undefined) {
        const project = await checkProject(announcement.groupId, input.projectId);
        if (!project.ok) return project;
        patch.projectId = input.projectId;
      } else if (announcement.projectId !== null) {
        // Modifier une annonce rattachée à un projet clos est une écriture sur ce projet : refusée.
        const project = await checkProject(announcement.groupId, announcement.projectId);
        if (!project.ok) return project;
      }

      let publishAt = announcement.publishAt;
      if (input.publishAt !== undefined) {
        if (deriveStatus(announcement, now) !== "PROGRAMMEE") {
          return fail("INVALID_INPUT", "La date de publication ne peut être modifiée que tant que l'annonce est programmée.");
        }
        if (!isValidDate(input.publishAt)) return fail("INVALID_INPUT", "Date de publication invalide.");
        if (input.publishAt.getTime() > now.getTime() + MAX_SCHEDULE_AHEAD_DAYS * DAY_MS) {
          return fail("INVALID_INPUT", "La publication ne peut pas être programmée à plus d'un an.");
        }
        publishAt = input.publishAt.getTime() > now.getTime() ? input.publishAt : now;
        patch.publishAt = publishAt;
      }
      const endsAt = input.endsAt !== undefined ? input.endsAt : announcement.endsAt;
      if (endsAt !== null) {
        if (!isValidDate(endsAt)) return fail("INVALID_INPUT", "Date de fin invalide.");
        if (endsAt.getTime() <= publishAt.getTime()) return fail("INVALID_INPUT", "La date de fin doit être postérieure à la publication.");
      }
      if (input.endsAt !== undefined) patch.endsAt = input.endsAt;
      if (input.readConfirmationRequired !== undefined) patch.readConfirmationRequired = input.readConfirmationRequired;

      const updated = await announcementRepo.updateIfNotRetired(announcementId, patch, now);
      if (!updated) return fail("ALREADY_RETIRED", "Cette annonce a été retirée : elle ne peut plus être modifiée.");
      if (becomesUrgent) await journalUrgent(updated, now);
      if (patch.publishAt !== undefined) await afterPublicationChange(updated, now);
      else if (deriveStatus(updated, now) !== "PROGRAMMEE") await homeInvalidator?.invalidate({ groupId: updated.groupId });
      return ok(updated);
    },

    async retire({ announcementId, requestingUserId, now }) {
      const loaded = await loadVisible(announcementId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      if (!canManageAnnouncement(loaded.value.membership)) {
        return fail("FORBIDDEN", "Seul un administrateur ou un modérateur actif peut retirer une annonce.");
      }
      const retired = await announcementRepo.retireIfActive(announcementId, requestingUserId, now);
      if (!retired) return fail("ALREADY_RETIRED", "Cette annonce est déjà retirée.");
      await homeInvalidator?.invalidate({ groupId: retired.groupId });
      return ok(await buildDetail(retired, loaded.value.membership, requestingUserId, now));
    },

    async setPinned({ announcementId, requestingUserId, pinned, now }) {
      const loaded = await loadVisible(announcementId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      if (!canManageAnnouncement(loaded.value.membership)) {
        return fail("FORBIDDEN", "Seul un administrateur ou un modérateur actif peut épingler une annonce.");
      }
      const current = loaded.value.announcement;
      if (current.retireeAt !== null) return fail("ALREADY_RETIRED", "Cette annonce a été retirée.");
      // Idempotent : déjà dans l'état demandé -> rien à écrire, la date d'épinglage d'origine est conservée.
      if ((current.epingleeAt !== null) === pinned) return ok(current);
      const updated = await announcementRepo.setPinnedIfNotRetired(announcementId, pinned ? now : null, now);
      if (!updated) return fail("ALREADY_RETIRED", "Cette annonce a été retirée.");
      return ok(updated);
    },

    async get({ announcementId, requestingUserId, now }) {
      const loaded = await loadVisible(announcementId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      return ok(await buildDetail(loaded.value.announcement, loaded.value.membership, requestingUserId, now));
    },

    async recordView({ announcementId, requestingUserId, now }) {
      const loaded = await loadVisible(announcementId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      const { announcement } = loaded.value;
      if (announcement.createdByUserId === requestingUserId) return ok({ recorded: false });
      const status = deriveStatus(announcement, now);
      if (status !== "EN_COURS" && status !== "ARCHIVEE") return ok({ recorded: false });
      await announcementRepo.recordView(announcementId, requestingUserId, now);
      return ok({ recorded: true });
    },

    async confirmRead({ announcementId, requestingUserId, now }) {
      const loaded = await loadVisible(announcementId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      const { announcement } = loaded.value;
      if (announcement.createdByUserId === requestingUserId) {
        return fail("NOT_REQUIRED", "L'auteur n'a pas à confirmer la lecture de sa propre annonce.");
      }
      if (!announcement.readConfirmationRequired) return fail("NOT_REQUIRED", "Cette annonce ne demande pas de confirmation de lecture.");
      if (deriveStatus(announcement, now) !== "EN_COURS") return fail("NOT_PUBLISHED", "Cette annonce n'est plus en cours.");
      const created = await announcementRepo.confirmRead(announcementId, requestingUserId, now);
      if (created) await homeInvalidator?.invalidate({ groupId: announcement.groupId, onlyUserIds: [requestingUserId] });
      return ok({ alreadyConfirmed: !created });
    },

    async readers({ announcementId, requestingUserId, now }) {
      const loaded = await loadVisible(announcementId, requestingUserId, now);
      if (!loaded.ok) return loaded;
      const { announcement, membership } = loaded.value;
      if (!canManageAnnouncement(membership)) {
        return fail("FORBIDDEN", "Seuls les administrateurs et les modérateurs actifs (dont l'auteur, tant qu'il l'est) voient qui a lu l'annonce.");
      }
      const [vuPar, confirmedIds, memberships] = await Promise.all([
        announcementRepo.countViews(announcementId),
        announcementRepo.listConfirmedUserIds(announcementId),
        groupRepo.listMembershipsForGroup(announcement.groupId),
      ]);
      const recipients = memberships.filter((m) => m.status === "ACTIF" && m.userId !== announcement.createdByUserId);
      const confirmed = new Set(confirmedIds);
      const confirmes = recipients.filter((m) => confirmed.has(m.userId)).length;
      let nonConfirmes: AnnouncementReaders["nonConfirmes"] = null;
      if (announcement.readConfirmationRequired) {
        const pending = recipients.filter((m) => !confirmed.has(m.userId));
        const resolved = await resolveMemberNames({ authRepo, groupRepo }, announcement.groupId, pending.map((m) => m.userId));
        const names = new Map([...resolved].map(([id, entry]) => [id, entry.name]));
        nonConfirmes = pending.map((m) => ({ userId: m.userId, nom: names.get(m.userId) ?? "Membre sans nom" }));
        nonConfirmes.sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
      }
      return ok({ vuPar, destinataires: recipients.length, confirmes, nonConfirmes });
    },

    async list(input) {
      const { groupId, requestingUserId, now } = input;
      const member = await requireMember(groupId, requestingUserId, now);
      if (!member.ok) return member;
      const limit = Math.min(Math.max(Math.trunc(input.limit ?? LIST_DEFAULT_LIMIT), 1), LIST_MAX_LIMIT);
      const offset = Math.max(Math.trunc(input.offset ?? 0), 0);
      const q = input.q?.trim();
      if (q !== undefined && q.length > 100) return fail("INVALID_INPUT", "La recherche est limitée à 100 caractères.");
      if (input.projectId !== undefined) {
        const project = await projectRepo.findProjectById(input.projectId);
        if (!project || project.groupId !== groupId) return fail("NOT_FOUND", "Projet introuvable dans ce groupe.");
      }
      const { items, total } = await announcementRepo.list({
        groupId,
        section: input.section ?? "EN_COURS",
        projectId: input.projectId,
        niveau: input.niveau,
        q: q ? q : undefined,
        viewer: { userId: requestingUserId, isAdministrator: isAdmin(member.value) },
        now,
        limit,
        offset,
      });
      return ok({ items: await summarizeAt(items, groupId, requestingUserId, now), total, limit, offset });
    },

    async listForUne({ groupId, requestingUserId, now }) {
      const member = await requireMember(groupId, requestingUserId, now);
      if (!member.ok) return member;
      const candidates = await announcementRepo.listCurrentForGroup(groupId, now, UNE_CANDIDATES);
      const top = sortForUne(candidates).slice(0, UNE_MAX_ITEMS);
      return ok(await summarizeAt(top, groupId, requestingUserId, now));
    },

    async getSettings({ groupId, requestingUserId, now }) {
      const member = await requireMember(groupId, requestingUserId, now);
      if (!member.ok) return member;
      const group = await groupRepo.findGroupById(groupId);
      if (!group) return fail("NOT_FOUND", "Groupe introuvable.");
      return ok(await settingsOf(group, isAdmin(member.value), now));
    },

    async updateSettings({ groupId, requestingUserId, patch, now }) {
      const member = await requireMember(groupId, requestingUserId, now);
      if (!member.ok) return member;
      if (!isAdmin(member.value)) return fail("FORBIDDEN", "Seul un administrateur actif peut modifier les paramètres des annonces.");
      if (patch.annonceDureeJours !== undefined) {
        if (!Number.isInteger(patch.annonceDureeJours) || patch.annonceDureeJours < 1 || patch.annonceDureeJours > MAX_DURATION_DAYS) {
          return fail("INVALID_INPUT", `La durée par défaut doit être comprise entre 1 et ${MAX_DURATION_DAYS} jours.`);
        }
      }
      const before = await groupRepo.findGroupById(groupId);
      if (!before) return fail("NOT_FOUND", "Groupe introuvable.");
      const updated = await groupRepo.updateGroupAnnouncementSettings(groupId, patch);
      await moderationRepo?.addJournalEntry({
        groupId,
        type: "PARAMETRE_MODIFIE",
        authorUserId: requestingUserId,
        resumeJson: { parametre: "annonces", avant: readSettingsJson(before), apres: readSettingsJson(updated) },
        now,
      });
      return ok(await settingsOf(updated, true, now));
    },

    publishDue,

    async sweepDue({ now, limit = 50 }) {
      const due = await announcementRepo.listDueUnnotified(now, limit, NOTIFY_CLAIM_RETRY_MS);
      // Une annonce en échec ne doit pas empêcher les suivantes : elle sera reprise au prochain passage.
      return sweepEach("annonce", due, (a) => a.id, async (a) => (await publishDue({ announcementId: a.id, now })).notified);
    },
  };
}

function readSettingsJson(group: Group): Record<string, unknown> {
  return {
    moderateursPeuventPublierUrgent: group.moderateursPeuventPublierUrgent,
    annonceLectureInformation: group.annonceLectureInformation,
    annonceLectureImportant: group.annonceLectureImportant,
    annonceLectureUrgent: group.annonceLectureUrgent,
    annonceDureeJours: group.annonceDureeJours,
  };
}
