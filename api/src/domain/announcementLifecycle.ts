import type { Announcement, AnnouncementLevel, AnnouncementStatus, Group, Membership } from "./types";

/**
 * Tranche 9 : logique PURE des annonces (doc/annonces-evenements-sondages.md §3).
 * Aucune lecture d'horloge ici : `now` est toujours injecté par l'appelant.
 */

export const DEFAULT_ANNOUNCEMENT_DURATION_DAYS = 14;
export const URGENT_CONFIRMATION_MESSAGE = "Cette annonce sera envoyée à tous, même à ceux qui ont réduit leurs notifications.";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Statut dérivé. Ordre : retirée > programmée > archivée > en cours.
 * Bornes : `publishAt == now` est déjà en cours ; `endsAt == now` est déjà archivée.
 */
export function deriveStatus(
  a: Pick<Announcement, "publishAt" | "endsAt" | "retireeAt">,
  now: Date,
): AnnouncementStatus {
  if (a.retireeAt !== null) return "RETIREE";
  if (a.publishAt.getTime() > now.getTime()) return "PROGRAMMEE";
  if (a.endsAt !== null && a.endsAt.getTime() <= now.getTime()) return "ARCHIVEE";
  return "EN_COURS";
}

const LEVEL_WEIGHT: Record<AnnouncementLevel, number> = { URGENT: 2, IMPORTANT: 1, INFORMATION: 0 };

/** Rang de « À la une » : urgente (0), épinglée (1), importante (2), autres (3). */
function uneRank(a: Pick<Announcement, "niveau" | "epingleeAt">): number {
  if (a.niveau === "URGENT") return 0;
  if (a.epingleeAt !== null) return 1;
  if (a.niveau === "IMPORTANT") return 2;
  return 3;
}

/** Urgente, puis épinglée, puis importante, puis la plus récente ; ordre total (identifiant en dernier recours). */
export function compareForUne(a: Announcement, b: Announcement): number {
  const rank = uneRank(a) - uneRank(b);
  if (rank !== 0) return rank;
  // Entre deux annonces du même rang : épinglée d'abord, puis niveau, puis la plus récente.
  const pin = Number(b.epingleeAt !== null) - Number(a.epingleeAt !== null);
  if (pin !== 0) return pin;
  const level = LEVEL_WEIGHT[b.niveau] - LEVEL_WEIGHT[a.niveau];
  if (level !== 0) return level;
  const recent = b.publishAt.getTime() - a.publishAt.getTime();
  if (recent !== 0) return recent;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function sortForUne(list: Announcement[]): Announcement[] {
  return [...list].sort(compareForUne);
}

/** R-1020 : administrateur toujours ; modérateur sauf Urgent (réservé aux administrateurs sauf paramètre du groupe) ; jamais un membre simple. */
export function canPublishAnnouncement(
  membership: Membership | null,
  niveau: AnnouncementLevel,
  settings: Pick<Group, "moderateursPeuventPublierUrgent">,
): boolean {
  if (!membership || membership.status !== "ACTIF") return false;
  if (membership.role === "ADMINISTRATEUR") return true;
  if (membership.role === "MODERATEUR") return niveau !== "URGENT" || settings.moderateursPeuventPublierUrgent;
  return false;
}

function isAdminOrModerator(membership: Membership | null): membership is Membership {
  return !!membership && membership.status === "ACTIF" && (membership.role === "ADMINISTRATEUR" || membership.role === "MODERATEUR");
}

/** Modifier : tout administrateur, ou l'auteur tant qu'il est administrateur/modérateur actif. */
export function canEditAnnouncement(membership: Membership | null, a: Pick<Announcement, "createdByUserId">): boolean {
  if (!isAdminOrModerator(membership)) return false;
  return membership.role === "ADMINISTRATEUR" || membership.userId === a.createdByUserId;
}

/** Retirer / épingler : administrateur ou modérateur actif (y compris les annonces des autres). */
export function canManageAnnouncement(membership: Membership | null): boolean {
  return isAdminOrModerator(membership);
}

export interface AnnouncementViewer {
  userId: string;
  isAdministrator: boolean;
}

/** R-1035 : programmée ou retirée = visible seulement de l'auteur et des administrateurs. */
export function isVisibleTo(a: Announcement, viewer: AnnouncementViewer, now: Date): boolean {
  const status = deriveStatus(a, now);
  if (status === "EN_COURS" || status === "ARCHIVEE") return true;
  return viewer.isAdministrator || viewer.userId === a.createdByUserId;
}

/** R-1043 : confirmation de lecture proposée par défaut, par niveau. */
export function defaultReadConfirmation(
  niveau: AnnouncementLevel,
  group: Pick<Group, "annonceLectureInformation" | "annonceLectureImportant" | "annonceLectureUrgent">,
): boolean {
  if (niveau === "URGENT") return group.annonceLectureUrgent;
  if (niveau === "IMPORTANT") return group.annonceLectureImportant;
  return group.annonceLectureInformation;
}

/** R-1030 : fin proposée `days` jours après la publication. */
export function computeDefaultEndsAt(publishAt: Date, days: number): Date {
  return new Date(publishAt.getTime() + days * DAY_MS);
}
