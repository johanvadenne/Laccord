/** Jours calendaires à Paris (fuseau de l'application), pour des libellés d'échéance cohérents avec l'API. */
const TIME_ZONE = "Europe/Paris";
const dayFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const longFormatter = new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, day: "numeric", month: "long", year: "numeric" });

/** Numéro de jour calendaire (à Paris) d'un instant. */
export function calendarDay(date: Date): number {
  const [year, month, day] = dayFormatter.format(date).split("-").map(Number);
  return Math.floor(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1) / 86_400_000);
}

/** « 15 octobre 2026 » */
export function formatLongDate(iso: string | Date): string {
  return longFormatter.format(typeof iso === "string" ? new Date(iso) : iso);
}
