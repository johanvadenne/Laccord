import { eventEnd } from "./eventLifecycle";
import type { CalendarEvent } from "./types";

/**
 * Tranche 10 (R-1065) : fichier de calendrier iCalendar (RFC 5545) généré à la main, sans dépendance.
 *
 *  - fins de ligne CRLF, lignes pliées à 75 octets UTF-8 (jamais au milieu d'un caractère) ;
 *  - dates en UTC (suffixe `Z`) : pas de VTIMEZONE à maintenir, les agendas convertissent à l'affichage ;
 *  - `UID` stable (`<id>@laccord`), `SEQUENCE` = révision du contenu visible (`contentRevision`), `DTSTAMP` = instant fourni (horloge injectée) ;
 *  - sans heure de fin, l'événement dure 2 h (même convention que le statut dérivé) ;
 *  - échappement des valeurs TEXT : `\`, `;`, `,` et retours à la ligne (`\n`) ; les autres caractères de contrôle sont
 *    supprimés. Un titre ou un lieu ne peut donc jamais ouvrir une nouvelle propriété (`\r\nATTENDEE:...`).
 */

const CRLF = "\r\n";

/** Séparateurs de ligne Unicode (NEL, LS, PS) : traités comme un retour à la ligne, comme CR et LF. */
const UNICODE_LINE_BREAKS = [0x85, 0x2028, 0x2029].map((code) => String.fromCharCode(code));

function normalizeLineBreaks(value: string): string {
  let out = value.replace(/\r\n|\r/g, "\n");
  for (const separator of UNICODE_LINE_BREAKS) out = out.split(separator).join("\n");
  return out;
}

/** Échappe une valeur TEXT (RFC 5545 §3.3.11) et retire les caractères de contrôle. */
export function escapeIcsText(value: string): string {
  return (
    normalizeLineBreaks(value)
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
      .replace(/\\/g, "\\\\")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,")
      .replace(/\n/g, "\\n")
  );
}

/** Une URL (valeur de type URI) n'est pas un TEXT : ni échappement, mais ni espace ni caractère de contrôle (aucun saut de ligne possible). */
export function escapeIcsUrl(value: string): string {
  // eslint-disable-next-line no-control-regex
  return normalizeLineBreaks(value).replace(/[\u0000- \u007f]/g, "");
}

/** Plie une ligne à 75 octets maximum (continuation : CRLF + une espace, comptée dans les 75). */
export function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let currentBytes = 0;
  // Premier segment : 75 octets ; segments suivants : 74 octets + l'espace de tête.
  let limit = 75;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (currentBytes + bytes > limit) {
      parts.push(current);
      current = "";
      currentBytes = 0;
      limit = 74;
    }
    current += char;
    currentBytes += bytes;
  }
  if (current) parts.push(current);
  return parts.join(CRLF + " ");
}

/** `20261115T110000Z` */
export function formatIcsUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export function icsFileName(titre: string): string {
  const slug = titre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return `${slug || "evenement"}.ics`;
}

export interface IcsInput {
  event: Pick<CalendarEvent, "id" | "titre" | "description" | "lieu" | "startsAt" | "endsAt" | "status" | "contentRevision" | "motifAnnulation">;
  /** DTSTAMP : horloge injectée. */
  now: Date;
  /** Lien vers l'événement dans l'application (absolu). */
  url?: string;
}

export function buildEventIcs({ event, now, url }: IcsInput): string {
  const cancelled = event.status === "ANNULE";
  const descriptionParts: string[] = [];
  if (cancelled) descriptionParts.push(event.motifAnnulation ? `ANNULÉ — ${event.motifAnnulation}` : "ANNULÉ");
  if (event.description) descriptionParts.push(event.description);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Laccord//Agenda du groupe//FR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${event.id.replace(/[^A-Za-z0-9-]/g, "")}@laccord`,
    `DTSTAMP:${formatIcsUtc(now)}`,
    `SEQUENCE:${Math.max(event.contentRevision, 0)}`,
    `DTSTART:${formatIcsUtc(event.startsAt)}`,
    `DTEND:${formatIcsUtc(eventEnd(event))}`,
    `SUMMARY:${escapeIcsText(event.titre)}`,
    ...(event.lieu ? [`LOCATION:${escapeIcsText(event.lieu)}`] : []),
    ...(descriptionParts.length > 0 ? [`DESCRIPTION:${escapeIcsText(descriptionParts.join("\n\n"))}`] : []),
    ...(url ? [`URL:${escapeIcsUrl(url)}`] : []),
    `STATUS:${cancelled ? "CANCELLED" : "CONFIRMED"}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(foldIcsLine).join(CRLF) + CRLF;
}
