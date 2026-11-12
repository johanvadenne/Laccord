import { eventEnd } from "./eventLifecycle";
import type { ExternalInvitation, InvitationMailState, InvitationStatus, PublicLink, PublicLinkStatus } from "./externalAccess";
import { pollEndInstant } from "./pollLifecycle";
import { hasLineBreak, hasNoVisibleChar, hasTab, hasUnsafeTextChars } from "./textSafety";
import { fail, ok, type CalendarEvent, type Membership, type Poll, type Result } from "./types";
import { isActiveAdminOrModerator } from "./permissions";
import { canManageEvent } from "./eventLifecycle";

/**
 * Tranche 12 : logique PURE de l'accès des personnes extérieures. Aucune lecture d'horloge : `now` est toujours injecté.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** R-1136 : les données de la personne invitée sont supprimées 30 jours après la fin de l'élément. */
export const ERASE_DELAY_DAYS = 30;
export const ERASE_DELAY_MS = ERASE_DELAY_DAYS * DAY_MS;

/** Plafonds (anti-spam, anti-harcèlement). */
export const LINKS_MAX_ACTIVE_PER_TARGET = 10;
export const INVITATIONS_MAX_ACTIVE_PER_ELEMENT = 50;
export const INVITATIONS_MAX_PER_INVITER_PER_HOUR = 20;
export const INVITATIONS_MAX_PER_GROUP_PER_DAY = 100;
export const INVITATIONS_MAX_PER_RECIPIENT_PER_DAY = 3;
/** Par COMPTE et par jour, tous groupes confondus (un administrateur de plusieurs groupes ne multiplie pas son plafond). */
export const INVITATIONS_MAX_PER_ACCOUNT_PER_DAY = 40;
/** Par domaine destinataire et par jour, tous groupes confondus (une plate-forme de messagerie ne reçoit pas des centaines d'invitations non sollicitées). */
export const INVITATIONS_MAX_PER_DOMAIN_PER_DAY = 200;
/** Ancienneté minimale du compte ET du groupe avant la première invitation extérieure (anti-création d'un compte jetable pour envoyer du courrier). */
export const MIN_ACCOUNT_AGE_MS = DAY_MS;
export const MIN_GROUP_AGE_MS = DAY_MS;
/** Une personne extérieure déclare au plus ce nombre de personnes (elle n'occupe aucune place : voir la décision n°1). */
export const EXTERNAL_PERSONNES_MAX = 5;
/** Demandes d'adhésion déposées par des liens publics : au plus ce nombre par groupe et par heure (anti-spam de notifications aux administrateurs). */
export const JOIN_REQUESTS_MAX_PER_GROUP_PER_HOUR = 20;
/** Invitations effacées et liens inutiles : retirés de la base après ce délai. */
export const STALE_RETENTION_MS = 90 * DAY_MS;
export const INVITATION_QUOTA_WINDOWS = { hourMs: HOUR_MS, dayMs: DAY_MS };

/** Un lien public dure au plus un an. */
export const LINK_MAX_DURATION_DAYS = 366;
export const DISPLAY_NAME_MAX = 80;

/** Envoi de l'e-mail : abandon (état « à renvoyer ») après ce nombre d'échecs ; une revendication jamais terminée est reprise après le délai. */
export const MAIL_MAX_ATTEMPTS = 5;
export const MAIL_CLAIM_RETRY_MS = 10 * 60 * 1000;

export const NEUTRAL_UNAVAILABLE_MESSAGE = "Ce lien n'est pas disponible. Il est inconnu, a expiré, a été désactivé ou remplacé.";

/** Statut dérivé d'un lien. Borne : `expiresAt == now` est déjà expiré. */
export function linkStatus(link: Pick<PublicLink, "expiresAt" | "disabledAt">, now: Date): PublicLinkStatus {
  if (link.disabledAt !== null) return "DESACTIVE";
  if (link.expiresAt !== null && link.expiresAt.getTime() <= now.getTime()) return "EXPIRE";
  return "ACTIF";
}

export function isLinkUsable(link: Pick<PublicLink, "expiresAt" | "disabledAt">, now: Date): boolean {
  return linkStatus(link, now) === "ACTIF";
}

/** L'expiration d'un lien doit tomber dans le futur et dans l'année. */
export function validateLinkExpiry(expiresAt: Date | null | undefined, now: Date): Result<Date | null, "INVALID_INPUT"> {
  if (expiresAt === null || expiresAt === undefined) return ok(null);
  if (Number.isNaN(expiresAt.getTime())) return fail("INVALID_INPUT", "La date d'expiration n'est pas valide.");
  if (expiresAt.getTime() <= now.getTime()) return fail("INVALID_INPUT", "La date d'expiration doit être dans le futur.");
  if (expiresAt.getTime() > now.getTime() + LINK_MAX_DURATION_DAYS * DAY_MS) return fail("INVALID_INPUT", "Un lien public dure un an au plus.");
  return ok(expiresAt);
}

/** Fin d'un événement pour les invitations : fin prévue, ou annulation si elle vient avant. */
export function eventInvitationEnd(e: Pick<CalendarEvent, "startsAt" | "endsAt" | "annuleAt">): Date {
  const end = eventEnd(e);
  return e.annuleAt !== null && e.annuleAt.getTime() < end.getTime() ? e.annuleAt : end;
}

/** Fin d'un sondage pour les invitations : échéance ou clôture anticipée. */
export function pollInvitationEnd(p: Pick<Poll, "endsAt" | "closedAt">): Date {
  return pollEndInstant(p);
}

/** Instant de l'effacement automatique. */
export function eraseDueAt(elementEnd: Date): Date {
  return new Date(elementEnd.getTime() + ERASE_DELAY_MS);
}

/** Borne : `fin + 30 jours == now` est déjà à effacer. */
export function isEraseDue(elementEnd: Date, now: Date): boolean {
  return now.getTime() >= eraseDueAt(elementEnd).getTime();
}

/**
 * Statut dérivé d'une invitation. Ordre : effacée > remplacée > révoquée > expirée > active.
 * Borne : `fin == now` est déjà expirée. Un jeton remplacé, révoqué, expiré ou effacé répond comme un jeton inconnu.
 */
export function invitationStatus(inv: Pick<ExternalInvitation, "deletedAt" | "supersededAt" | "revokedAt">, elementEnd: Date, now: Date): InvitationStatus {
  if (inv.deletedAt !== null) return "EFFACEE";
  if (inv.supersededAt !== null) return "REMPLACEE";
  if (inv.revokedAt !== null) return "REVOQUEE";
  if (elementEnd.getTime() <= now.getTime()) return "EXPIREE";
  return "ACTIVE";
}

export function mailState(inv: Pick<ExternalInvitation, "mailSentAt" | "mailAttempts">): InvitationMailState {
  if (inv.mailSentAt !== null) return "ENVOYE";
  return inv.mailAttempts >= MAIL_MAX_ATTEMPTS ? "A_RENVOYER" : "EN_ATTENTE";
}

// --- Droits (relus à chaque action et à l'envoi différé) --------------------------------------------------------------

/** Lien public d'une annonce ou d'un événement : administrateur ou modérateur ACTIF (suspension comprise). */
export function canManagePublicLinks(m: Membership | null): boolean {
  return isActiveAdminOrModerator(m);
}

/** Inviter à un événement : administrateur, modérateur ou organisateur de l'événement (actifs). */
export function canInviteToEvent(m: Membership | null, e: Pick<CalendarEvent, "organizerUserId">): boolean {
  return canManageEvent(m, e);
}

/** Inviter à un sondage : administrateur ou modérateur actif. */
export function canInviteToPoll(m: Membership | null): boolean {
  return isActiveAdminOrModerator(m);
}

// --- Saisies ---------------------------------------------------------------------------------------------------------

// --- Anti-hameçonnage (SEC-E) ---------------------------------------------------------------------------------------

const KNOWN_TLDS = "com|net|org|fr|io|ru|cn|xyz|top|info|biz|co|me|ly|tk|cc|icu|click|link|site|online|shop|app|dev|ml|ga|cf|gq|pw|ws|test";
const LINK_PATTERNS: RegExp[] = [
  /[a-z][a-z0-9+.-]*:\/\//, // tout schéma suivi de « // »
  /(?:^|[^a-z0-9])(?:javascript|data|vbscript|mailto|tel|sms|ftp|file|blob):/, // schémas sans « // »
  /(?:^|[^a-z0-9])www\./,
  /@/,
  /[a-z0-9][a-z0-9-]*\.[a-z]{2,24}\//, // domaine suivi d'un chemin
  new RegExp(String.raw`(?:^|[^a-z0-9.])[a-z0-9][a-z0-9-]*\.(?:${KNOWN_TLDS})(?![a-z0-9])`), // domaine nu avec un suffixe courant
];

/** Le texte contient-il une URL, un schéma, une adresse e-mail ou un nom de domaine ? (NFKC : les formes pleine chasse sont ramenées.) */
export function containsLinkOrAddress(text: string): boolean {
  const folded = text.normalize("NFKC").toLowerCase();
  return LINK_PATTERNS.some((p) => p.test(folded));
}

/**
 * Texte libre inséré dans l'e-mail envoyé à un inconnu (nom du groupe, titre, lieu, noms) : tout mot qui ressemble à un lien ou à une
 * adresse est remplacé. Un organisateur ne peut pas faire de l'invitation un relais d'hameçonnage ou de publicité.
 */
export function neutralizeOutgoingText(text: string): string {
  return text
    .split(/(\s+)/)
    .map((part) => (part.trim().length > 0 && containsLinkOrAddress(part) ? "[lien retiré]" : part))
    .join("");
}

/** Le compte (ou le groupe) existe-t-il depuis assez longtemps ? Une date dans le futur n'est jamais assez ancienne. */
export function isOldEnough(createdAt: Date, now: Date): boolean {
  return now.getTime() - createdAt.getTime() >= MIN_ACCOUNT_AGE_MS;
}

/** Nom facultatif de l'invité : une ligne, sans caractère de contrôle ni invisible, 80 caractères au plus. */
export function cleanDisplayName(raw: string | null | undefined): Result<string | null, "INVALID_INPUT"> {
  if (raw === null || raw === undefined) return ok(null);
  const value = raw.trim();
  if (value.length === 0) return ok(null);
  if (hasUnsafeTextChars(value) || hasLineBreak(value) || hasTab(value)) return fail("INVALID_INPUT", "Le nom contient un caractère non autorisé ou un saut de ligne.");
  if (hasNoVisibleChar(value)) return ok(null);
  if (value.length > DISPLAY_NAME_MAX) return fail("INVALID_INPUT", `Le nom est limité à ${DISPLAY_NAME_MAX} caractères.`);
  if (containsLinkOrAddress(value)) return fail("INVALID_INPUT", "Le nom ne peut pas contenir d'adresse web, d'adresse e-mail ou de « @ » : indiquez seulement le nom de la personne.");
  return ok(value.normalize("NFC"));
}
