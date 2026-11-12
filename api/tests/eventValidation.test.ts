import { describe, expect, it } from "vitest";
import {
  EVENT_DESCRIPTION_MAX,
  EVENT_LIEU_MAX,
  EVENT_TITLE_MAX,
  cleanDescription,
  cleanLieu,
  cleanMotif,
  cleanTitle,
  effectivePersonnesMax,
  validateEventFields,
  validatePersonnes,
  type EventFields,
} from "../src/domain/eventValidation";

const NOW = new Date("2026-10-19T10:00:00Z");
const base = (over: Partial<EventFields> = {}): EventFields => ({
  titre: "Fete",
  description: null,
  categorie: "FETE",
  startsAt: new Date("2026-11-15T11:00:00Z"),
  endsAt: new Date("2026-11-15T14:00:00Z"),
  lieu: null,
  inscriptionActive: true,
  placesMax: null,
  repondreAvant: null,
  listeAttenteActive: false,
  visibiliteParticipants: "LISTE",
  personnesMax: 5,
  ...over,
});
const opts = { now: NOW, requireFutureStart: true, requireFutureDeadline: true };

describe("textes", () => {
  it("titre : obligatoire, borne, une seule ligne, sans NUL ni surrogate isole", () => {
    expect(cleanTitle("  Repas  ")).toEqual({ ok: true, value: "Repas" });
    expect(cleanTitle("   ")).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    expect(cleanTitle("x".repeat(EVENT_TITLE_MAX + 1))).toMatchObject({ ok: false });
    expect(cleanTitle("x".repeat(EVENT_TITLE_MAX))).toMatchObject({ ok: true });
    expect(cleanTitle("a\nb")).toMatchObject({ ok: false });
    expect(cleanTitle("a b")).toMatchObject({ ok: false });
    expect(cleanTitle("a\u0000b")).toMatchObject({ ok: false });
    expect(cleanTitle("a\ud800b")).toMatchObject({ ok: false });
  });
  it("lieu : facultatif, vide = null, borne, une ligne", () => {
    expect(cleanLieu(undefined)).toEqual({ ok: true, value: null });
    expect(cleanLieu("  ")).toEqual({ ok: true, value: null });
    expect(cleanLieu("x".repeat(EVENT_LIEU_MAX + 1))).toMatchObject({ ok: false });
    expect(cleanLieu("Parking\nATTENDEE:x")).toMatchObject({ ok: false });
    expect(cleanLieu("a\u0000")).toMatchObject({ ok: false });
  });
  it("description : plusieurs lignes permises, bornee, sans NUL", () => {
    expect(cleanDescription("a\nb")).toEqual({ ok: true, value: "a\nb" });
    expect(cleanDescription("x".repeat(EVENT_DESCRIPTION_MAX + 1))).toMatchObject({ ok: false });
    expect(cleanDescription("a\u0000")).toMatchObject({ ok: false });
    expect(cleanDescription("")).toEqual({ ok: true, value: null });
  });
  it("motif : obligatoire ou non, borne", () => {
    expect(cleanMotif("", true)).toMatchObject({ ok: false });
    expect(cleanMotif("  ", false)).toEqual({ ok: true, value: null });
    expect(cleanMotif("x".repeat(501), false)).toMatchObject({ ok: false });
    expect(cleanMotif("a\u0000", false)).toMatchObject({ ok: false });
  });
});

describe("dates", () => {
  it("valide un evenement correct", () => expect(validateEventFields(base(), opts)).toEqual({ ok: true, value: null }));
  it("debut dans le futur : startsAt == now refuse a la creation", () => {
    expect(validateEventFields(base({ startsAt: NOW, endsAt: null }), opts)).toMatchObject({ ok: false });
    expect(validateEventFields(base({ startsAt: new Date(NOW.getTime() + 1), endsAt: null }), opts)).toMatchObject({ ok: true });
  });
  it("une modification qui ne touche pas le debut n'exige pas un debut futur", () => {
    expect(validateEventFields(base({ startsAt: new Date("2026-10-01T10:00:00Z"), endsAt: null }), { ...opts, requireFutureStart: false })).toMatchObject({ ok: true });
  });
  it("endsAt > startsAt strictement", () => {
    expect(validateEventFields(base({ endsAt: new Date("2026-11-15T11:00:00Z") }), opts)).toMatchObject({ ok: false });
    expect(validateEventFields(base({ endsAt: new Date("2026-11-15T10:00:00Z") }), opts)).toMatchObject({ ok: false });
  });
  it("duree maximum 31 jours, horizon 3 ans", () => {
    expect(validateEventFields(base({ endsAt: new Date("2026-12-31T00:00:00Z") }), opts)).toMatchObject({ ok: false });
    expect(validateEventFields(base({ startsAt: new Date("2031-01-01T00:00:00Z"), endsAt: null }), opts)).toMatchObject({ ok: false });
  });
  it("date invalide", () => {
    expect(validateEventFields(base({ startsAt: new Date("nope") }), opts)).toMatchObject({ ok: false });
  });
});

describe("places et inscription", () => {
  it("placesMax >= 1, entier", () => {
    expect(validateEventFields(base({ placesMax: 0 }), opts)).toMatchObject({ ok: false });
    expect(validateEventFields(base({ placesMax: -3 }), opts)).toMatchObject({ ok: false });
    expect(validateEventFields(base({ placesMax: 1.5 }), opts)).toMatchObject({ ok: false });
    expect(validateEventFields(base({ placesMax: 10_001 }), opts)).toMatchObject({ ok: false });
    expect(validateEventFields(base({ placesMax: 1, personnesMax: 1 }), opts)).toMatchObject({ ok: true });
  });
  it("personnesMax : 1 a 20 et jamais plus que les places", () => {
    expect(validateEventFields(base({ personnesMax: 0 }), opts)).toMatchObject({ ok: false });
    expect(validateEventFields(base({ personnesMax: 21 }), opts)).toMatchObject({ ok: false });
    expect(validateEventFields(base({ personnesMax: 20 }), opts)).toMatchObject({ ok: true });
    expect(validateEventFields(base({ placesMax: 3, personnesMax: 4 }), opts)).toMatchObject({ ok: false });
    expect(effectivePersonnesMax({ personnesMax: 5, placesMax: 3 })).toBe(3);
    expect(effectivePersonnesMax({ personnesMax: 5, placesMax: null })).toBe(5);
  });
  it("date limite : avant le debut, a venir ; repondreAvant == startsAt accepte, == now refuse", () => {
    expect(validateEventFields(base({ repondreAvant: new Date("2026-11-15T11:00:00Z") }), opts)).toMatchObject({ ok: true });
    expect(validateEventFields(base({ repondreAvant: new Date("2026-11-15T11:00:01Z") }), opts)).toMatchObject({ ok: false });
    expect(validateEventFields(base({ repondreAvant: NOW }), opts)).toMatchObject({ ok: false });
  });
  it("la liste d'attente demande une limite ; places et date limite demandent l'inscription", () => {
    expect(validateEventFields(base({ listeAttenteActive: true }), opts)).toMatchObject({ ok: false });
    expect(validateEventFields(base({ listeAttenteActive: true, placesMax: 5 }), opts)).toMatchObject({ ok: true });
    expect(validateEventFields(base({ inscriptionActive: false, placesMax: 5 }), opts)).toMatchObject({ ok: false });
    expect(validateEventFields(base({ inscriptionActive: false }), opts)).toMatchObject({ ok: true });
  });
  it("categorie et visibilite inconnues", () => {
    expect(validateEventFields(base({ categorie: "X" as never }), opts)).toMatchObject({ ok: false });
    expect(validateEventFields(base({ visibiliteParticipants: "Y" as never }), opts)).toMatchObject({ ok: false });
  });
  it("personnes : entier de 1 a 20", () => {
    expect(validatePersonnes(1)).toMatchObject({ ok: true });
    expect(validatePersonnes(20)).toMatchObject({ ok: true });
    for (const bad of [0, 21, -1, 1.5, Number.NaN]) expect(validatePersonnes(bad)).toMatchObject({ ok: false });
  });
});
