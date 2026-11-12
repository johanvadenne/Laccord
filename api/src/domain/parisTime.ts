/**
 * Fuseau du groupe : Europe/Paris (documente dans gan-harness/generator-state.md). Aucune dependance : tout passe par
 * `Intl.DateTimeFormat`, qui connait les changements d'heure. Aucune lecture d'horloge ici : les dates sont toujours
 * fournies par l'appelant.
 */
export const EVENT_TIME_ZONE = "Europe/Paris";

const partsFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: EVENT_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export interface ParisParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

/** Date et heure locales a Paris d'un instant. */
export function parisParts(date: Date): ParisParts {
  const out: Record<string, number> = {};
  for (const p of partsFormatter.formatToParts(date)) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return {
    year: out["year"] ?? 1970,
    month: out["month"] ?? 1,
    day: out["day"] ?? 1,
    // Certains moteurs rendent minuit « 24 » malgre h23.
    hour: (out["hour"] ?? 0) % 24,
    minute: out["minute"] ?? 0,
    second: out["second"] ?? 0,
  };
}

/** Decalage de Paris par rapport a UTC, en minutes, a l'instant donne (60 en hiver, 120 en ete). */
export function parisOffsetMinutes(date: Date): number {
  const p = parisParts(date);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60_000);
}

/** Instants UTC possibles (du plus tot au plus tard) pour une date et une heure locales a Paris : 0, 1 ou 2. */
function localCandidates(year: number, month: number, day: number, hour: number, minute: number): number[] {
  const naive = Date.UTC(year, month - 1, day, hour, minute, 0);
  const found: number[] = [];
  // Heure d'ete (UTC+2) d'abord : c'est l'instant le plus tot.
  for (const offset of [120, 60]) {
    const t = naive - offset * 60_000;
    const p = parisParts(new Date(t));
    if (p.year === year && p.month === month && p.day === day && p.hour === hour && p.minute === minute) found.push(t);
  }
  return found;
}

export type ParisLocalKind = "NORMALE" | "AMBIGUE" | "INEXISTANTE";

/** Une heure locale est AMBIGUE (retour d'automne : 02:30 existe deux fois) ou INEXISTANTE (saut de printemps : 02:30 n'existe pas). */
export function parisLocalKind(year: number, month: number, day: number, hour: number, minute: number): ParisLocalKind {
  const found = localCandidates(year, month, day, hour, minute);
  if (found.length === 0) return "INEXISTANTE";
  return found.length > 1 ? "AMBIGUE" : "NORMALE";
}

/**
 * Instant UTC correspondant a une date et une heure locales a Paris. Une heure AMBIGUE (retour d'automne) prend la
 * PREMIERE occurrence (heure d'ete, la plus tot) ; une heure INEXISTANTE (saut de printemps) est decalee d'une heure vers
 * l'avant (02:30 -> 03:30). Les appelants qui veulent refuser ces cas testent `parisLocalKind`.
 */
export function parisLocalToUtc(year: number, month: number, day: number, hour: number, minute: number): Date {
  const found = localCandidates(year, month, day, hour, minute);
  if (found[0] !== undefined) return new Date(found[0]);
  return new Date(Date.UTC(year, month - 1, day, hour, minute, 0) - 60 * 60_000);
}

/** Debut (inclus) et fin (exclue) du mois local, en UTC. `month` vaut 1 a 12. */
export function parisMonthRange(year: number, month: number): { from: Date; to: Date } {
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return { from: parisLocalToUtc(year, month, 1, 0, 0), to: parisLocalToUtc(nextYear, nextMonth, 1, 0, 0) };
}

const dayFormatter = new Intl.DateTimeFormat("fr-FR", { timeZone: EVENT_TIME_ZONE, weekday: "long", day: "numeric", month: "long" });

/** « dimanche 15 novembre » */
export function formatParisDay(date: Date): string {
  return dayFormatter.format(date);
}

/** « 12 h » ou « 9 h 30 » */
export function formatParisHour(date: Date): string {
  const p = parisParts(date);
  return p.minute === 0 ? `${p.hour} h` : `${p.hour} h ${String(p.minute).padStart(2, "0")}`;
}

/** « dimanche 15 novembre à 12 h » */
export function formatParisWhen(date: Date): string {
  return `${formatParisDay(date)} à ${formatParisHour(date)}`;
}
