import { deriveStatus } from "./announcementLifecycle";
import { deriveEventStatus } from "./eventLifecycle";
import { eventInvitationEnd, pollInvitationEnd } from "./externalAccessLifecycle";
import type { AnnouncementRepository, EventRepository, PollRepository } from "./repositories";
import type { Announcement, CalendarEvent, Poll } from "./types";

/**
 * Tranche 12 : l'élément (annonce, événement, sondage) visé par un lien public ou une invitation, chargé de façon uniforme.
 */
export type LoadedElement =
  | { kind: "ANNONCE"; groupId: string; projectId: string | null; announcement: Announcement }
  | { kind: "EVENEMENT"; groupId: string; projectId: string | null; event: CalendarEvent }
  | { kind: "SONDAGE"; groupId: string; projectId: string | null; poll: Poll };

export interface ElementRepos {
  announcementRepo: Pick<AnnouncementRepository, "findById">;
  eventRepo: Pick<EventRepository, "findById">;
  pollRepo: Pick<PollRepository, "findById">;
}

export async function loadElement(repos: ElementRepos, kind: LoadedElement["kind"], id: string): Promise<LoadedElement | null> {
  if (kind === "ANNONCE") {
    const announcement = await repos.announcementRepo.findById(id);
    return announcement ? { kind, groupId: announcement.groupId, projectId: announcement.projectId, announcement } : null;
  }
  if (kind === "EVENEMENT") {
    const event = await repos.eventRepo.findById(id);
    return event ? { kind, groupId: event.groupId, projectId: event.projectId, event } : null;
  }
  const poll = await repos.pollRepo.findById(id);
  return poll ? { kind, groupId: poll.groupId, projectId: poll.projectId, poll } : null;
}

/**
 * Peut-on montrer l'élément par un LIEN PUBLIC ? Annonce : en cours seulement (programmée, retirée ou archivée = indisponible).
 * Événement : publié ou annulé (le statut s'affiche) ; proposé ou refusé = indisponible.
 */
export function isPubliclyVisible(element: LoadedElement, now: Date): boolean {
  if (element.kind === "ANNONCE") return deriveStatus(element.announcement, now) === "EN_COURS";
  if (element.kind === "EVENEMENT") return element.event.status === "PUBLIE" || element.event.status === "ANNULE";
  return false;
}

/** L'événement ou le sondage peut-il encore être le but d'une invitation (publié / non terminé) ? */
export function isInvitable(element: LoadedElement, now: Date): boolean {
  if (element.kind === "EVENEMENT") return element.event.status === "PUBLIE" && deriveEventStatus(element.event, now) !== "TERMINE";
  if (element.kind === "SONDAGE") return pollInvitationEnd(element.poll).getTime() > now.getTime();
  return false;
}

/** Fin réelle d'un élément invitable (jeton expiré après cet instant). */
export function invitationEndOf(element: LoadedElement): Date | null {
  if (element.kind === "EVENEMENT") return eventInvitationEnd(element.event);
  if (element.kind === "SONDAGE") return pollInvitationEnd(element.poll);
  return null;
}
