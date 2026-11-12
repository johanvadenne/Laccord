import { describe, expect, it } from "vitest";
import {
  allTachesFait,
  canAcceptInscription,
  isCreneauComplet,
  remainingPlaces,
  totalInscrits,
} from "../src/domain/realisationLifecycle";

describe("totalInscrits / remainingPlaces / isCreneauComplet (créneau Bénévoles)", () => {
  it("sums the quantite of every inscription", () => {
    expect(totalInscrits([{ quantite: 1 }, { quantite: 2 }])).toBe(3);
    expect(totalInscrits([])).toBe(0);
  });

  it("remainingPlaces never goes negative", () => {
    expect(remainingPlaces(3, [{ quantite: 1 }])).toBe(2);
    expect(remainingPlaces(3, [{ quantite: 5 }])).toBe(0);
  });

  it("is complet once inscriptions reach the number of places", () => {
    expect(isCreneauComplet(3, [{ quantite: 2 }])).toBe(false);
    expect(isCreneauComplet(3, [{ quantite: 3 }])).toBe(true);
    expect(isCreneauComplet(3, [{ quantite: 1 }, { quantite: 2 }])).toBe(true);
  });
});

describe("canAcceptInscription", () => {
  it("accepts a new inscription that fits within remaining places", () => {
    expect(
      canAcceptInscription({
        placesDisponibles: 3,
        existingInscriptions: [{ userId: "a", quantite: 2 }],
        userId: "b",
        requestedQuantite: 1,
      }),
    ).toBe(true);
  });

  it("refuses an inscription beyond the remaining places ('Complet')", () => {
    expect(
      canAcceptInscription({
        placesDisponibles: 3,
        existingInscriptions: [{ userId: "a", quantite: 3 }],
        userId: "b",
        requestedQuantite: 1,
      }),
    ).toBe(false);
  });

  it("lets a user change their own quantite without being blocked by their own prior inscription", () => {
    expect(
      canAcceptInscription({
        placesDisponibles: 3,
        existingInscriptions: [{ userId: "a", quantite: 1 }],
        userId: "a",
        requestedQuantite: 3,
      }),
    ).toBe(true);
  });
});

describe("allTachesFait", () => {
  it("is true only when every tâche is Fait (and true for an empty list — no blocking phantom tâche)", () => {
    expect(allTachesFait([])).toBe(true);
    expect(allTachesFait([{ statut: "FAIT" }, { statut: "FAIT" }])).toBe(true);
    expect(allTachesFait([{ statut: "FAIT" }, { statut: "A_FAIRE" }])).toBe(false);
  });
});
