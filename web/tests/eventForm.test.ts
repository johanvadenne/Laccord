import { describe, expect, it } from "vitest";
import { defaultStartLocal, eventToFormValues, toUpdateBody } from "../src/lib/eventForm";

describe("proposition de depart « demain 18 h » (jour civil de Paris)", () => {
  it("cas courant", () => {
    expect(defaultStartLocal(new Date("2026-11-10T10:00:00Z"))).toBe("2026-11-11T18:00");
  });
  it("jour de 25 h (retour a l'heure d'hiver) : a 00 h 30 le 25 octobre, demain est le 26 et non encore le 25", () => {
    expect(defaultStartLocal(new Date("2026-10-24T22:30:00Z"))).toBe("2026-10-26T18:00");
  });
  it("jour de 23 h (passage a l'heure d'ete) et fin de mois / d'annee", () => {
    expect(defaultStartLocal(new Date("2026-03-28T23:30:00Z"))).toBe("2026-03-30T18:00"); // 00 h 30 le 29 mars
    expect(defaultStartLocal(new Date("2026-12-31T10:00:00Z"))).toBe("2027-01-01T18:00");
    expect(defaultStartLocal(new Date("2026-02-28T10:00:00Z"))).toBe("2026-03-01T18:00");
  });
  it("tard le soir en UTC : le jour civil de Paris a deja change", () => {
    expect(defaultStartLocal(new Date("2026-11-10T23:30:00Z"))).toBe("2026-11-12T18:00");
  });
});

describe("modification : seuls les champs changes", () => {
  const e = {
    titre: "Repas",
    categorie: "FETE" as const,
    description: null,
    lieu: null,
    startsAt: "2026-11-15T11:00:45.000Z", // avec secondes
    endsAt: null,
    projectId: null,
    inscriptionActive: true,
    placesMax: null,
    repondreAvant: null,
    listeAttenteActive: false,
    personnesMax: 5,
    visibiliteParticipants: "LISTE" as const,
  };
  it("les secondes sont tronquees dans le champ, donc jamais renvoyees tant que le champ n'est pas modifie", () => {
    const initial = eventToFormValues(e);
    expect(initial.startsLocal).toBe("2026-11-15T12:00");
    expect(toUpdateBody({ ...initial, lieu: "Salle" }, initial)).toEqual({ ok: true, body: { lieu: "Salle" } });
    const moved = toUpdateBody({ ...initial, startsLocal: "2026-11-15T13:00" }, initial);
    expect(moved).toEqual({ ok: true, body: { startsAt: "2026-11-15T12:00:00.000Z" } });
  });
  it("rien de modifie : corps vide", () => {
    const initial = eventToFormValues(e);
    expect(toUpdateBody(initial, initial)).toEqual({ ok: true, body: {} });
  });
});
