import { describe, expect, it } from "vitest";
import {
  announceTitle,
  formatDateTime,
  fromLocalInput,
  localInputProblem,
  LEVELS,
  scheduledLabel,
  toLocalInput,
  validityLabel,
} from "../src/lib/announcements";

describe("annonces : niveau dit par un mot et une icone", () => {
  it("le niveau est annonce en premier", () => {
    expect(announceTitle("URGENT", "Coupure d'eau")).toBe("Annonce urgente : Coupure d'eau");
    expect(announceTitle("IMPORTANT", "Reunion")).toBe("Annonce importante : Reunion");
    expect(announceTitle("INFORMATION", "Marche")).toBe("Annonce : Marche");
  });

  it("chaque niveau a une icone distincte et un libelle", () => {
    const icons = new Set(Object.values(LEVELS).map((l) => l.icon));
    expect(icons.size).toBe(3);
    expect(Object.values(LEVELS).every((l) => l.label.length > 0)).toBe(true);
  });
});

describe("dates : heure murale de Paris", () => {
  it("ete (UTC+2) et hiver (UTC+1)", () => {
    expect(fromLocalInput("2026-10-18T10:00")).toBe("2026-10-18T08:00:00.000Z");
    expect(fromLocalInput("2026-12-01T10:00")).toBe("2026-12-01T09:00:00.000Z");
  });

  it("aller-retour stable, y compris autour du changement d'heure", () => {
    for (const local of ["2026-03-29T01:30", "2026-03-29T03:30", "2026-10-25T01:30", "2026-10-25T04:00", "2026-07-14T23:59"]) {
      const iso = fromLocalInput(local);
      expect(iso, local).not.toBeNull();
      expect(toLocalInput(iso!)).toBe(local);
    }
  });

  it("TS-M3 : heure ambigue du retour d'automne -> premiere occurrence ; heure inexistante du saut de printemps -> refusee avec un diagnostic", () => {
    expect(fromLocalInput("2026-10-25T02:30")).toBe("2026-10-25T00:30:00.000Z");
    expect(fromLocalInput("2026-03-29T02:30")).toBeNull();
    expect(localInputProblem("2026-03-29T02:30")).toBe("INEXISTANTE");
    expect(localInputProblem("2026-10-25T02:30")).toBeNull();
    expect(localInputProblem("2026-02-31T10:00")).toBe("INVALIDE");
    expect(localInputProblem("")).toBe("INVALIDE");
    expect(localInputProblem("2026-11-01T10:00")).toBeNull();
  });

  it("saisie invalide : null", () => {
    expect(fromLocalInput("")).toBeNull();
    expect(fromLocalInput("demain")).toBeNull();
    expect(fromLocalInput("2026-02-31T10:00")).toBeNull();
  });

  it("libelles de dates", () => {
    expect(formatDateTime("2026-10-20T07:00:00.000Z")).toBe("20 octobre 2026 à 09 h 00");
    expect(scheduledLabel("2026-10-20T07:00:00.000Z")).toBe("Programmée pour le 20 octobre 2026 à 09 h 00");
    expect(validityLabel({ statut: "EN_COURS", publishAt: "2026-10-01T00:00:00Z", endsAt: "2026-11-01T12:00:00Z" })).toBe("Jusqu'au 1 novembre 2026");
    expect(validityLabel({ statut: "ARCHIVEE", publishAt: "2026-10-01T00:00:00Z", endsAt: "2026-10-05T12:00:00Z" })).toBe("Archivée depuis le 5 octobre 2026");
    expect(validityLabel({ statut: "EN_COURS", publishAt: "2026-10-01T00:00:00Z", endsAt: null })).toBe("Sans date de fin");
  });
});
