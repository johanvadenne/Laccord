/**
 * Événements et agenda (tranche 10) : libellés, formats de date (heure de Paris) et construction de la grille du
 * calendrier mensuel. Fonctions pures, sans dépendance serveur : utilisables par les pages, les composants et les tests.
 */
import { EVENT_TIME_ZONE, parisParts, type EventCategoryDto, type EventResponseDto } from "@laccord/api/contract";

export { EVENT_TIME_ZONE, parisParts };

export const CATEGORY_ORDER: EventCategoryDto[] = ["FETE", "REUNION", "CHANTIER", "SORTIE", "AUTRE"];

export const CATEGORY_LABELS: Record<EventCategoryDto, string> = {
  FETE: "Fête",
  REUNION: "Réunion",
  CHANTIER: "Chantier collectif",
  SORTIE: "Sortie",
  AUTRE: "Autre",
};

export type DisplayStatus = EventResponseDto["statutAffiche"];

/** Le statut est toujours dit par un MOT (jamais par la couleur seule). */
export const STATUS_LABELS: Record<DisplayStatus, string> = {
  A_VENIR: "À venir",
  EN_COURS: "En cours",
  TERMINE: "Terminé",
  ANNULE: "Annulé",
  EN_ATTENTE_VALIDATION: "En attente de validation",
  REFUSE: "Refusé",
};

export const RESPONSE_LABELS = {
  VIENT: "Je viens",
  PEUT_ETRE: "Peut-être",
  NE_VIENT_PAS: "Je ne viens pas",
  EN_ATTENTE: "En liste d'attente",
} as const;

export const REQUESTABLE_RESPONSES = ["VIENT", "PEUT_ETRE", "NE_VIENT_PAS"] as const;
export type RequestableResponse = (typeof REQUESTABLE_RESPONSES)[number];

export function isRequestableResponse(value: unknown): value is RequestableResponse {
  return REQUESTABLE_RESPONSES.some((r) => r === value);
}

const dayFormatter = new Intl.DateTimeFormat("fr-FR", { timeZone: EVENT_TIME_ZONE, weekday: "long", day: "numeric", month: "long" });
const dayYearFormatter = new Intl.DateTimeFormat("fr-FR", { timeZone: EVENT_TIME_ZONE, weekday: "long", day: "numeric", month: "long", year: "numeric" });
const shortDayFormatter = new Intl.DateTimeFormat("fr-FR", { timeZone: EVENT_TIME_ZONE, day: "numeric", month: "short" });
const dayNumberFormatter = new Intl.DateTimeFormat("fr-FR", { timeZone: EVENT_TIME_ZONE, day: "numeric", month: "long" });
const monthFormatter = new Intl.DateTimeFormat("fr-FR", { timeZone: EVENT_TIME_ZONE, month: "long", year: "numeric" });
const weekdayNumberFormatter = new Intl.DateTimeFormat("fr-FR", { timeZone: EVENT_TIME_ZONE, weekday: "long", day: "numeric" });
const pad = (n: number) => String(n).padStart(2, "0");

/** « dimanche 15 novembre » (avec l'année si ce n'est pas l'année de `reference`). */
export function formatEventDay(iso: string, reference?: Date): string {
  const d = new Date(iso);
  if (reference && parisParts(d).year !== parisParts(reference).year) return dayYearFormatter.format(d);
  return dayFormatter.format(d);
}

/** « jeudi 12 » : jour seul, quand l'en-tête de mois dit déjà le mois (lignes de l'onglet Agenda). */
export function formatWeekdayNumber(iso: string): string {
  return weekdayNumberFormatter.format(new Date(iso));
}

/** « 18 novembre » (avec l'année si ce n'est pas l'année de `reference`). */
export function formatDayMonth(iso: string, reference: Date): string {
  const d = new Date(iso);
  return parisParts(d).year === parisParts(reference).year ? dayNumberFormatter.format(d) : `${dayNumberFormatter.format(d)} ${parisParts(d).year}`;
}

/** Mois sans l'année quand c'est l'année de `reference` (« novembre » ; « janvier 2027 » sinon). */
export function monthLabelFor(key: string, reference: Date): string {
  const parsed = parseMonthKey(key);
  if (!parsed) return key;
  return parsed.year === parisParts(reference).year ? monthLabel(key).replace(/\s+\d{4}$/, "") : monthLabel(key);
}

/** « 12 h » ou « 9 h 30 ». */
export function formatEventHour(iso: string): string {
  const p = parisParts(new Date(iso));
  return p.minute === 0 ? `${p.hour} h` : `${p.hour} h ${pad(p.minute)}`;
}

/** « 15 nov. » */
export function formatShortDay(iso: string): string {
  return shortDayFormatter.format(new Date(iso));
}

/** Jour civil à Paris : `2026-11-15`. */
export function dayKey(iso: string): string {
  const p = parisParts(new Date(iso));
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** « dimanche 15 novembre, 12 h à 15 h » ; sur deux jours : « du … au … ». Texte, lisible sans mise en forme. */
export function formatEventWhen(startsAt: string, endsAt: string | null, reference?: Date): string {
  const day = formatEventDay(startsAt, reference);
  if (!endsAt) return `${day}, ${formatEventHour(startsAt)}`;
  if (dayKey(startsAt) === dayKey(endsAt)) return `${day}, de ${formatEventHour(startsAt)} à ${formatEventHour(endsAt)}`;
  return `du ${day}, ${formatEventHour(startsAt)} au ${formatEventDay(endsAt, reference)}, ${formatEventHour(endsAt)}`;
}

/** « Repas des anciens · 15 nov. » (ligne « À la une »). */
export function nextEventLine(e: Pick<EventResponseDto, "titre" | "startsAt">): string {
  return `${e.titre} · ${formatShortDay(e.startsAt)}`;
}

// ---------------------------------------------------------------------------
// Mois
// ---------------------------------------------------------------------------

/** `2026-11` */
export function monthKeyOf(iso: string): string {
  const p = parisParts(new Date(iso));
  return `${p.year}-${pad(p.month)}`;
}

export function parseMonthKey(value: string | null | undefined): { year: number; month: number } | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value ?? "");
  if (!m) return null;
  const year = Number(m[1]);
  if (year < 2000 || year > 2100) return null;
  return { year, month: Number(m[2]) };
}

export function monthKey(year: number, month: number): string {
  return `${year}-${pad(month)}`;
}

export function shiftMonth(key: string, delta: number): string {
  const parsed = parseMonthKey(key);
  if (!parsed) return key;
  const index = parsed.year * 12 + (parsed.month - 1) + delta;
  return monthKey(Math.floor(index / 12), (index % 12) + 1);
}

/** « novembre 2026 » */
export function monthLabel(key: string): string {
  const parsed = parseMonthKey(key);
  if (!parsed) return key;
  return monthFormatter.format(new Date(Date.UTC(parsed.year, parsed.month - 1, 15, 12)));
}

export interface MonthGroup<T> {
  key: string;
  label: string;
  items: T[];
}

/** Regroupe par mois civil (à Paris) en conservant l'ordre d'entrée. */
export function groupByMonth<T extends { startsAt: string }>(items: T[]): Array<MonthGroup<T>> {
  const groups: Array<MonthGroup<T>> = [];
  const byKey = new Map<string, MonthGroup<T>>();
  for (const item of items) {
    const key = monthKeyOf(item.startsAt);
    let group = byKey.get(key);
    if (!group) {
      group = { key, label: monthLabel(key), items: [] };
      byKey.set(key, group);
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

// ---------------------------------------------------------------------------
// Grille du calendrier mensuel
// ---------------------------------------------------------------------------

export const WEEKDAYS = [
  { short: "lun.", long: "lundi" },
  { short: "mar.", long: "mardi" },
  { short: "mer.", long: "mercredi" },
  { short: "jeu.", long: "jeudi" },
  { short: "ven.", long: "vendredi" },
  { short: "sam.", long: "samedi" },
  { short: "dim.", long: "dimanche" },
] as const;

export interface CalendarCell<T> {
  /** `2026-11-15` */
  date: string;
  day: number;
  inMonth: boolean;
  events: T[];
  /** Parmi `events` : ceux qui ont commencé un jour précédent (événement sur plusieurs jours). */
  continued: T[];
}

const DEFAULT_DURATION_MS = 2 * 60 * 60 * 1000;

/** Jours civils (Paris) occupés par un événement : du jour de début au jour de la dernière milliseconde avant la fin. */
function eventDayKeys(e: { startsAt: string; endsAt?: string | null }): string[] {
  const start = new Date(e.startsAt).getTime();
  const end = e.endsAt ? new Date(e.endsAt).getTime() : start + DEFAULT_DURATION_MS;
  const first = dayKey(e.startsAt);
  const last = dayKey(new Date(Math.max(start, end - 1)).toISOString());
  const keys = [first];
  // Calendrier civil : on avance jour par jour sur la date locale (pas en multiples de 24 h, à cause des changements d'heure).
  const cursor = new Date(`${first}T12:00:00Z`);
  for (let guard = 0; guard < 40 && keys[keys.length - 1] !== last; guard += 1) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    keys.push(cursor.toISOString().slice(0, 10));
  }
  return keys;
}

/**
 * Semaines (lundi premier) couvrant le mois ; un événement est placé sur CHAQUE jour (heure de Paris) qu'il occupe, du
 * jour de début à celui de sa fin (ou de début + 2 h sans heure de fin).
 */
export function buildMonthGrid<T extends { startsAt: string; endsAt?: string | null }>(key: string, events: T[]): Array<Array<CalendarCell<T>>> {
  const parsed = parseMonthKey(key);
  if (!parsed) return [];
  const { year, month } = parsed;
  const first = new Date(Date.UTC(year, month - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7; // lundi = 0
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const total = Math.ceil((offset + daysInMonth) / 7) * 7;
  const byDay = new Map<string, T[]>();
  const continuedByDay = new Map<string, T[]>();
  for (const e of events) {
    const keys = eventDayKeys(e);
    keys.forEach((k, index) => {
      byDay.set(k, [...(byDay.get(k) ?? []), e]);
      if (index > 0) continuedByDay.set(k, [...(continuedByDay.get(k) ?? []), e]);
    });
  }
  const weeks: Array<Array<CalendarCell<T>>> = [];
  for (let i = 0; i < total; i += 1) {
    const d = new Date(Date.UTC(year, month - 1, 1 - offset + i));
    const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    const cell: CalendarCell<T> = { date, day: d.getUTCDate(), inMonth: d.getUTCMonth() === month - 1, events: byDay.get(date) ?? [], continued: continuedByDay.get(date) ?? [] };
    if (i % 7 === 0) weeks.push([]);
    weeks[weeks.length - 1]!.push(cell);
  }
  return weeks;
}

/** Libellé lu pour une cellule : « 15 novembre : Repas des anciens, 12 h ; Réunion, 18 h » ou « 3 novembre : aucun événement ». */
export function cellLabel(cell: CalendarCell<Pick<EventResponseDto, "titre" | "startsAt" | "statutAffiche">>): string {
  const [y, m, d] = cell.date.split("-").map(Number);
  const dayText = dayNumberFormatter.format(new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12)));
  if (cell.events.length === 0) return `${dayText} : aucun événement`;
  const parts = cell.events.map((e) => `${e.titre}${e.statutAffiche === "ANNULE" ? " (annulé)" : ""}, ${formatEventHour(e.startsAt)}`);
  return `${dayText} : ${parts.join(" ; ")}`;
}

// ---------------------------------------------------------------------------
// Places, participants
// ---------------------------------------------------------------------------

export function plural(n: number, one: string, many: string): string {
  return n > 1 ? many : one;
}

/** « Complet », « Liste d'attente ouverte », « 7 places restantes » ou « Places illimitées ». */
export function placesText(e: Pick<EventResponseDto, "placesMax" | "placesRestantes" | "complet" | "listeAttenteActive" | "inscriptionActive">): string | null {
  if (!e.inscriptionActive) return null;
  if (e.complet) return e.listeAttenteActive ? "Complet · liste d'attente ouverte" : "Complet";
  if (e.placesRestantes === null) return null;
  return `${e.placesRestantes} ${plural(e.placesRestantes, "place restante", "places restantes")}`;
}

/** « 23 personnes inscrites » */
export function participantsText(vient: number): string {
  return `${vient} ${plural(vient, "personne inscrite", "personnes inscrites")}`;
}

/** Réponse de l'utilisateur, dite en toutes lettres (« Vous venez à 2 », « En liste d'attente, rang 3 »). */
export function myResponseText(r: EventResponseDto["maReponse"]): string | null {
  if (!r) return null;
  const people = r.personnes > 1 ? ` (${r.personnes} personnes)` : "";
  if (r.reponse === "VIENT") return `Vous venez${people}.`;
  if (r.reponse === "PEUT_ETRE") return `Vous avez répondu peut-être${people}.`;
  if (r.reponse === "NE_VIENT_PAS") return "Vous ne venez pas.";
  return `Vous êtes en liste d'attente${r.positionAttente ? `, rang ${r.positionAttente}` : ""}${people}.`;
}
