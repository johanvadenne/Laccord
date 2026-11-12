/**
 * Annonces (tranche 9) : libellés, icônes et formatage partagés par les pages et les composants.
 * Le niveau est TOUJOURS dit par un mot et une icône, jamais par la couleur seule (R-1023).
 */
import { EVENT_TIME_ZONE, parisLocalKind, parisLocalToUtc, parisParts, type AnnouncementLevelDto, type AnnouncementStatusDto } from "@laccord/api/contract";

export type LevelIcon = "megaphone" | "triangle-alert" | "octagon-alert";

export interface LevelInfo {
  /** « Annonce urgente » — annoncé en premier devant le titre. */
  announce: string;
  /** Libellé court du badge. */
  label: string;
  icon: LevelIcon;
}

export const LEVELS: Record<AnnouncementLevelDto, LevelInfo> = {
  INFORMATION: { announce: "Annonce", label: "Information", icon: "megaphone" },
  IMPORTANT: { announce: "Annonce importante", label: "Important", icon: "triangle-alert" },
  URGENT: { announce: "Annonce urgente", label: "Urgent", icon: "octagon-alert" },
};

export const LEVEL_ORDER: AnnouncementLevelDto[] = ["INFORMATION", "IMPORTANT", "URGENT"];

/** Texte lu par un lecteur d'écran : le niveau d'abord, puis le titre. */
export function announceTitle(level: AnnouncementLevelDto, titre: string): string {
  return `${LEVELS[level].announce} : ${titre}`;
}

export const STATUS_LABELS: Record<AnnouncementStatusDto, string> = {
  PROGRAMMEE: "Programmée",
  EN_COURS: "En cours",
  ARCHIVEE: "Archivée",
  RETIREE: "Retirée",
};

export const URGENT_CONFIRMATION_MESSAGE = "Cette annonce sera envoyée à tous, même à ceux qui ont réduit leurs notifications.";

const TIME_ZONE = EVENT_TIME_ZONE;
const dateFormatter = new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, day: "numeric", month: "long", year: "numeric" });

/** « 18 octobre 2026 à 10 h 00 » (heure de Paris). */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  const p = wallParts(date);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dateFormatter.format(date)} à ${pad(p.h)} h ${pad(p.mi)}`;
}

export function formatDay(iso: string): string {
  return dateFormatter.format(new Date(iso));
}

/** R-1035 : « Programmée pour le 20 octobre 2026 à 09 h 00 ». */
export function scheduledLabel(publishAt: string): string {
  return `Programmée pour le ${formatDateTime(publishAt)}`;
}

/** Ligne de dates d'une annonce selon son statut. */
export function validityLabel(a: { statut: AnnouncementStatusDto; publishAt: string; endsAt: string | null }): string {
  if (a.statut === "PROGRAMMEE") return scheduledLabel(a.publishAt);
  if (a.statut === "RETIREE") return "Retirée";
  if (a.statut === "ARCHIVEE") return a.endsAt ? `Archivée depuis le ${formatDay(a.endsAt)}` : "Archivée";
  return a.endsAt ? `Jusqu'au ${formatDay(a.endsAt)}` : "Sans date de fin";
}

// ---------------------------------------------------------------------------
// Dates saisies dans un champ « datetime-local » : heure murale de Paris (fuseau de l'application).
// ---------------------------------------------------------------------------

function wallParts(date: Date): { y: number; mo: number; d: number; h: number; mi: number } {
  const p = parisParts(date);
  return { y: p.year, mo: p.month, d: p.day, h: p.hour, mi: p.minute };
}

/** Instant ISO -> valeur d'un champ `datetime-local` (heure de Paris), « 2026-10-18T10:00 ». */
export function toLocalInput(iso: string | Date): string {
  const p = wallParts(typeof iso === "string" ? new Date(iso) : iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}`;
}

function parseLocal(value: string): [number, number, number, number, number] | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const parts = match.slice(1).map(Number) as [number, number, number, number, number];
  const [y, mo, d, h, mi] = parts;
  const check = new Date(Date.UTC(y, mo - 1, d, h, mi));
  // Date.UTC normalise un 31 février ou 25 h : la saisie doit se retrouver à l'identique.
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d || check.getUTCHours() !== h || check.getUTCMinutes() !== mi) return null;
  return parts;
}

/** Pourquoi une saisie `datetime-local` est refusée : forme invalide, ou heure qui n'existe pas (saut à l'heure d'été). null = acceptée. */
export function localInputProblem(value: string): "INVALIDE" | "INEXISTANTE" | null {
  const parts = parseLocal(value);
  if (!parts) return "INVALIDE";
  return parisLocalKind(...parts) === "INEXISTANTE" ? "INEXISTANTE" : null;
}

/**
 * Valeur d'un champ `datetime-local` (heure de Paris) -> instant ISO UTC ; null si la saisie est invalide OU si l'heure
 * n'existe pas (02:30 le jour du passage à l'heure d'été). Une heure ambiguë (retour d'automne) prend la première occurrence.
 */
export function fromLocalInput(value: string): string | null {
  const parts = parseLocal(value);
  if (!parts || parisLocalKind(...parts) === "INEXISTANTE") return null;
  return parisLocalToUtc(...parts).toISOString();
}

/** Couleurs de niveau (fond, texte, bordure) : texte >= 4,5:1 sur le fond (vérifié par test), jamais seules porteuses du sens. */
export const LEVEL_COLORS: Record<AnnouncementLevelDto, { bg: string; fg: string; border: string }> = {
  INFORMATION: { bg: "#eaf0f6", fg: "#1f3a5f", border: "#5c7c9e" },
  IMPORTANT: { bg: "#fdf0dc", fg: "#6b2a0c", border: "#a8650f" },
  URGENT: { bg: "#fbe4e2", fg: "#7a1818", border: "#8a2d2d" },
};
