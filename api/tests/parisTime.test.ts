import { describe, expect, it } from "vitest";
import { formatParisDay, formatParisHour, formatParisWhen, parisLocalKind, parisLocalToUtc, parisMonthRange, parisOffsetMinutes, parisParts } from "../src/domain/parisTime";

describe("parisTime : fuseau Europe/Paris sans dependance", () => {
  it("decale de +1 h en hiver et +2 h en ete", () => {
    expect(parisOffsetMinutes(new Date("2026-01-15T12:00:00Z"))).toBe(60);
    expect(parisOffsetMinutes(new Date("2026-07-15T12:00:00Z"))).toBe(120);
  });

  it("bascule a l'heure d'ete le 29 mars 2026 a 01:00 UTC (02:00 -> 03:00 locales)", () => {
    expect(parisOffsetMinutes(new Date("2026-03-29T00:59:59Z"))).toBe(60);
    expect(parisOffsetMinutes(new Date("2026-03-29T01:00:00Z"))).toBe(120);
  });

  it("bascule a l'heure d'hiver le 25 octobre 2026 a 01:00 UTC (03:00 -> 02:00 locales)", () => {
    expect(parisOffsetMinutes(new Date("2026-10-25T00:59:59Z"))).toBe(120);
    expect(parisOffsetMinutes(new Date("2026-10-25T01:00:00Z"))).toBe(60);
  });

  it("parisParts donne la date et l'heure locales (minuit = 00, pas 24)", () => {
    expect(parisParts(new Date("2026-11-14T23:00:00Z"))).toEqual({ year: 2026, month: 11, day: 15, hour: 0, minute: 0, second: 0 });
  });

  it("parisLocalToUtc inverse parisParts, ete comme hiver", () => {
    expect(parisLocalToUtc(2026, 7, 14, 18, 0).toISOString()).toBe("2026-07-14T16:00:00.000Z");
    expect(parisLocalToUtc(2026, 1, 14, 18, 0).toISOString()).toBe("2026-01-14T17:00:00.000Z");
  });

  it("parisLocalToUtc : le jour de la bascule d'ete, 18:00 locales = 16:00 UTC ; le jour d'hiver = 17:00 UTC", () => {
    expect(parisLocalToUtc(2026, 3, 29, 18, 0).toISOString()).toBe("2026-03-29T16:00:00.000Z");
    expect(parisLocalToUtc(2026, 10, 25, 18, 0).toISOString()).toBe("2026-10-25T17:00:00.000Z");
  });

  it("une heure inexistante (02:30 le 29 mars) est decalee d'une heure vers l'avant, jamais invalide", () => {
    const d = parisLocalToUtc(2026, 3, 29, 2, 30);
    expect(Number.isNaN(d.getTime())).toBe(false);
    expect(parisParts(d).hour).toBe(3);
  });

  it("heure ambigue du retour d'automne (02:30 le 25 octobre) : la PREMIERE occurrence (heure d'ete, 00:30 UTC) est retenue", () => {
    expect(parisLocalToUtc(2026, 10, 25, 2, 30).toISOString()).toBe("2026-10-25T00:30:00.000Z");
    expect(parisLocalToUtc(2026, 10, 25, 2, 0).toISOString()).toBe("2026-10-25T00:00:00.000Z");
    expect(parisLocalToUtc(2026, 10, 25, 3, 0).toISOString()).toBe("2026-10-25T02:00:00.000Z");
    expect(parisLocalToUtc(2026, 10, 25, 1, 59).toISOString()).toBe("2026-10-24T23:59:00.000Z");
  });

  it("parisLocalKind distingue heure normale, ambigue (retour d'automne) et inexistante (saut de printemps)", () => {
    expect(parisLocalKind(2026, 10, 25, 2, 30)).toBe("AMBIGUE");
    expect(parisLocalKind(2026, 3, 29, 2, 30)).toBe("INEXISTANTE");
    expect(parisLocalKind(2026, 3, 29, 3, 0)).toBe("NORMALE");
    expect(parisLocalKind(2026, 3, 29, 1, 59)).toBe("NORMALE");
    expect(parisLocalKind(2026, 10, 25, 1, 59)).toBe("NORMALE");
    expect(parisLocalKind(2026, 10, 25, 3, 0)).toBe("NORMALE");
    expect(parisLocalKind(2026, 7, 1, 12, 0)).toBe("NORMALE");
  });

  it("formate la date, l'heure et le quand en francais", () => {
    const d = new Date("2026-11-15T11:00:00Z"); // 12 h a Paris
    expect(formatParisDay(d)).toBe("dimanche 15 novembre");
    expect(formatParisHour(d)).toBe("12 h");
    expect(formatParisHour(new Date("2026-11-15T08:30:00Z"))).toBe("9 h 30");
    expect(formatParisWhen(d)).toBe("dimanche 15 novembre à 12 h");
  });

  it("parisMonthRange : [debut, fin[ du mois local, bornes en UTC correctes (hiver et ete)", () => {
    const nov = parisMonthRange(2026, 11);
    expect(nov.from.toISOString()).toBe("2026-10-31T23:00:00.000Z");
    expect(nov.to.toISOString()).toBe("2026-11-30T23:00:00.000Z");
    const oct = parisMonthRange(2026, 10);
    expect(oct.from.toISOString()).toBe("2026-09-30T22:00:00.000Z");
    expect(oct.to.toISOString()).toBe("2026-10-31T23:00:00.000Z");
    const dec = parisMonthRange(2026, 12);
    expect(dec.to.toISOString()).toBe("2026-12-31T23:00:00.000Z");
  });
});
