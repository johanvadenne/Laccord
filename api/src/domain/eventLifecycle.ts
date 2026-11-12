import { defaultVisibility } from "./eventValidation";
import { formatParisDay, formatParisHour, parisLocalToUtc, parisParts } from "./parisTime";
import { isActiveMember } from "./permissions";
import type { CalendarEvent, EventCategory, EventDisplayStatus, EventParticipantsVisibility, Membership } from "./types";

/**
 * Tranche 10 : logique PURE des événements (doc/annonces-evenements-sondages.md §4). Aucune lecture d'horloge :
 * `now` est toujours injecté. Fuseau du groupe : Europe/Paris (voir parisTime.ts).
 */

/** Un événement sans heure de fin est considéré terminé 2 h après son début (statut dérivé, agenda, `.ics`). */
export const EVENT_DEFAULT_DURATION_MS = 2 * 60 * 60 * 1000;
/** Rappel de la veille : 18 h, heure de Paris. */
export const REMINDER_HOUR_PARIS = 18;

export function eventEnd(e: Pick<CalendarEvent, "startsAt" | "endsAt">): Date {
  return e.endsAt ?? new Date(e.startsAt.getTime() + EVENT_DEFAULT_DURATION_MS);
}

/**
 * Statut affiché, dérivé. Bornes : `startsAt == now` est déjà en cours ; `fin == now` est déjà terminé.
 * Le statut stocké (proposé, refusé, annulé) prime sur l'horloge.
 */
export function deriveEventStatus(e: Pick<CalendarEvent, "status" | "startsAt" | "endsAt">, now: Date): EventDisplayStatus {
  if (e.status === "PROPOSE") return "EN_ATTENTE_VALIDATION";
  if (e.status === "REFUSE") return "REFUSE";
  if (e.status === "ANNULE") return "ANNULE";
  if (now.getTime() < e.startsAt.getTime()) return "A_VENIR";
  if (now.getTime() < eventEnd(e).getTime()) return "EN_COURS";
  return "TERMINE";
}

// R-1055/4.4 : la visibilité par défaut vit dans eventValidation.ts (partagée avec le web via le contrat).
export { defaultVisibility };

/** R-1059 : la réponse est modifiable jusqu'au début de l'événement, ou jusqu'à la date limite si elle existe. */
export function responseDeadline(e: Pick<CalendarEvent, "startsAt" | "repondreAvant">): Date {
  return e.repondreAvant ?? e.startsAt;
}

export type ResponseWindow = "OUVERTE" | "FERMEE" | "SANS_INSCRIPTION" | "NON_PUBLIE";

/** `OUVERTE` strictement avant l'échéance (échéance == now : fermée). */
export function responseWindow(e: Pick<CalendarEvent, "status" | "inscriptionActive" | "startsAt" | "repondreAvant">, now: Date): ResponseWindow {
  if (e.status !== "PUBLIE") return "NON_PUBLIE";
  if (!e.inscriptionActive) return "SANS_INSCRIPTION";
  return now.getTime() < responseDeadline(e).getTime() ? "OUVERTE" : "FERMEE";
}

/**
 * R-1066 : instant du rappel = la veille (jour civil de Paris précédant l'événement) à 18 h, heure de Paris,
 * donc 17 h ou 16 h UTC selon l'heure d'été.
 */
export function reminderTimeFor(startsAt: Date): Date {
  const p = parisParts(startsAt);
  // Date.UTC normalise le jour 0 / mois suivant : le calcul du jour précédent est fait en calendrier civil.
  const veille = new Date(Date.UTC(p.year, p.month - 1, p.day - 1));
  return parisLocalToUtc(veille.getUTCFullYear(), veille.getUTCMonth() + 1, veille.getUTCDate(), REMINDER_HOUR_PARIS, 0);
}

/** Rappel à programmer : `null` si l'heure de la veille est déjà passée (ou égale à `now`) : la publication ou la modification a servi d'avis. */
export function computeRappelAt(startsAt: Date, now: Date): Date | null {
  const at = reminderTimeFor(startsAt);
  return at.getTime() > now.getTime() ? at : null;
}

type ChangeFields = Pick<CalendarEvent, "startsAt" | "endsAt" | "lieu">;

function dayKey(d: Date): string {
  const p = parisParts(d);
  return `${p.year}-${p.month}-${p.day}`;
}

function dayNumber(d: Date): number {
  const p = parisParts(d);
  return Math.round(Date.UTC(p.year, p.month - 1, p.day) / 86_400_000);
}

function clock(d: Date): string {
  const p = parisParts(d);
  return `${p.hour}:${p.minute}`;
}

/**
 * R-1070 : ce qui a changé parmi la date, l'heure et le lieu, en phrases courtes (« Nouvelle heure : 10 h »).
 * Titre, description, places, etc. ne sont pas notifiés.
 */
export function detectEventChanges(before: ChangeFields, after: ChangeFields): string[] {
  const out: string[] = [];
  if (dayKey(before.startsAt) !== dayKey(after.startsAt)) out.push(`Nouvelle date : ${formatParisDay(after.startsAt)}`);
  if (clock(before.startsAt) !== clock(after.startsAt)) out.push(`Nouvelle heure : ${formatParisHour(after.startsAt)}`);
  const beforeEnd = before.endsAt;
  const afterEnd = after.endsAt;
  if (beforeEnd && !afterEnd) out.push("Heure de fin retirée");
  else if (
    afterEnd &&
    (!beforeEnd ||
      clock(beforeEnd) !== clock(afterEnd) ||
      // Un décalage de jour de toute la plage (début et fin) n'est pas un changement de fin : on compare l'écart en jours.
      dayNumber(beforeEnd) - dayNumber(before.startsAt) !== dayNumber(afterEnd) - dayNumber(after.startsAt))
  ) {
    out.push(`Nouvelle fin : ${formatParisHour(afterEnd)}`);
  }
  const beforeLieu = before.lieu?.trim() || null;
  const afterLieu = after.lieu?.trim() || null;
  if (beforeLieu !== afterLieu) out.push(afterLieu ? `Nouveau lieu : ${afterLieu}` : "Lieu retiré");
  return out;
}

// ---------------------------------------------------------------------------
// Droits
// ---------------------------------------------------------------------------

function isAdminOrModerator(m: Membership | null): m is Membership {
  return isActiveMember(m) && (m.role === "ADMINISTRATEUR" || m.role === "MODERATEUR");
}

/** Créer (publier directement), valider, refuser : administrateur ou modérateur actif. */
export function canCreateEvent(m: Membership | null): boolean {
  return isAdminOrModerator(m);
}

export function canDecideEvent(m: Membership | null): boolean {
  return isAdminOrModerator(m);
}

/** R-1087 : un membre simple actif propose ; un administrateur ou modérateur publie directement. */
export function canProposeEvent(m: Membership | null): boolean {
  return isActiveMember(m) && m.role === "MEMBRE";
}

/** Administrateur/modérateur actifs ; l'organisateur gère le sien tant qu'il est membre actif. */
export function canManageEvent(m: Membership | null, e: Pick<CalendarEvent, "organizerUserId">): boolean {
  if (!isActiveMember(m)) return false;
  return m.role === "ADMINISTRATEUR" || m.role === "MODERATEUR" || m.userId === e.organizerUserId;
}

/** Modifier : un événement publié (gestionnaire) ou une proposition en attente (son auteur ou un gestionnaire). */
export function canEditEvent(m: Membership | null, e: Pick<CalendarEvent, "status" | "organizerUserId" | "createdByUserId">): boolean {
  if (e.status === "PUBLIE") return canManageEvent(m, e);
  if (e.status === "PROPOSE") {
    if (!isActiveMember(m)) return false;
    return m.role === "ADMINISTRATEUR" || m.role === "MODERATEUR" || m.userId === e.createdByUserId;
  }
  return false;
}

export interface EventViewer {
  userId: string;
  /** Administrateur ou modérateur actif. */
  isManager: boolean;
}

/** Proposés et refusés : auteur, administrateurs et modérateurs seulement ; publiés et annulés : tout membre actif. */
export function isEventVisibleTo(e: Pick<CalendarEvent, "status" | "createdByUserId">, viewer: EventViewer): boolean {
  if (e.status === "PUBLIE" || e.status === "ANNULE") return true;
  return viewer.isManager || viewer.userId === e.createdByUserId;
}

/** Mode `NOMBRE` : les noms ne sont jamais montrés aux simples membres (organisateur, administrateurs et modérateurs oui). */
export function canSeeParticipantNames(m: Membership | null, e: Pick<CalendarEvent, "visibiliteParticipants" | "organizerUserId">): boolean {
  if (!isActiveMember(m)) return false;
  if (e.visibiliteParticipants === "LISTE") return true;
  return canManageEvent(m, e);
}

/** R-1050 : pas de carte embarquée, un lien vers un service de cartes avec l'adresse encodée. */
export function itineraryUrl(lieu: string | null): string | null {
  const trimmed = lieu?.trim();
  if (!trimmed) return null;
  return `https://www.openstreetmap.org/search?query=${encodeURIComponent(trimmed)}`;
}
