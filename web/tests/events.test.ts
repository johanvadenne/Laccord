import { describe, expect, it } from "vitest";
import {
  buildMonthGrid,
  cellLabel,
  formatEventHour,
  formatEventWhen,
  groupByMonth,
  monthKeyOf,
  monthLabel,
  myResponseText,
  nextEventLine,
  parseMonthKey,
  placesText,
  shiftMonth,
} from "../src/lib/events";
import { defaultVisibility, isEventFormValues, readEventFormValues, toCreateBody, validateEventValues, type EventFormValues } from "../src/lib/eventForm";

describe("dates (heure de Paris)", () => {
  it("heure : « 12 h » et « 9 h 30 », minuit = 0 h", () => {
    expect(formatEventHour("2026-11-15T11:00:00Z")).toBe("12 h");
    expect(formatEventHour("2026-11-15T08:30:00Z")).toBe("9 h 30");
    expect(formatEventHour("2026-11-14T23:00:00Z")).toBe("0 h");
  });
  it("heure d'ete : 10:00 UTC en juillet = 12 h", () => expect(formatEventHour("2026-07-15T10:00:00Z")).toBe("12 h"));
  it("quand : meme jour, sans fin, deux jours", () => {
    expect(formatEventWhen("2026-11-15T11:00:00Z", "2026-11-15T14:00:00Z")).toBe("dimanche 15 novembre, de 12 h à 15 h");
    expect(formatEventWhen("2026-11-15T11:00:00Z", null)).toBe("dimanche 15 novembre, 12 h");
    expect(formatEventWhen("2026-11-15T11:00:00Z", "2026-11-16T09:00:00Z")).toBe("du dimanche 15 novembre, 12 h au lundi 16 novembre, 10 h");
  });
  it("ligne « A la une »", () => expect(nextEventLine({ titre: "Repas des anciens", startsAt: "2026-11-15T11:00:00Z" })).toBe("Repas des anciens · 15 nov."));
});

describe("mois", () => {
  it("cle de mois a Paris : le 30 novembre 23:30 UTC est deja decembre", () => {
    expect(monthKeyOf("2026-11-30T23:30:00Z")).toBe("2026-12");
    expect(monthKeyOf("2026-11-30T22:30:00Z")).toBe("2026-11");
  });
  it("parse, decalage, libelle", () => {
    expect(parseMonthKey("2026-11")).toEqual({ year: 2026, month: 11 });
    for (const bad of ["2026-13", "2026-00", "26-11", "", null, undefined, "1999-01", "2026-1"]) expect(parseMonthKey(bad)).toBeNull();
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(monthLabel("2026-11")).toBe("novembre 2026");
  });
  it("regroupe par mois en conservant l'ordre", () => {
    const groups = groupByMonth([{ startsAt: "2026-11-15T11:00:00Z" }, { startsAt: "2026-11-20T11:00:00Z" }, { startsAt: "2026-12-02T11:00:00Z" }]);
    expect(groups.map((g) => [g.key, g.label, g.items.length])).toEqual([
      ["2026-11", "novembre 2026", 2],
      ["2026-12", "décembre 2026", 1],
    ]);
  });
});

describe("grille du calendrier", () => {
  const events = [
    { startsAt: "2026-11-15T11:00:00Z", titre: "Repas des anciens", statutAffiche: "A_VENIR" as const },
    { startsAt: "2026-11-15T17:00:00Z", titre: "Reunion", statutAffiche: "ANNULE" as const },
    { startsAt: "2026-11-30T23:30:00Z", titre: "Minuit passe", statutAffiche: "A_VENIR" as const },
  ];
  it("semaines de 7 jours, lundi premier : novembre 2026 commence un dimanche", () => {
    const weeks = buildMonthGrid("2026-11", events);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks).toHaveLength(6);
    expect(weeks[0]![0]).toMatchObject({ date: "2026-10-26", inMonth: false });
    expect(weeks[0]![6]).toMatchObject({ date: "2026-11-01", day: 1, inMonth: true });
    expect(weeks[4]![0]).toMatchObject({ date: "2026-11-23" });
  });
  it("place les evenements au jour de Paris, minuit compris (23:30 UTC = 1er decembre local)", () => {
    const weeks = buildMonthGrid("2026-11", events).flat();
    expect(weeks.find((c) => c.date === "2026-11-15")!.events).toHaveLength(2);
    expect(weeks.find((c) => c.date === "2026-11-30")!.events).toHaveLength(0);
    const dec = buildMonthGrid("2026-12", events).flat();
    expect(dec.find((c) => c.date === "2026-12-01")!.events.map((e) => e.titre)).toEqual(["Minuit passe"]);
  });
  it("TS-M5 : un evenement sur plusieurs jours est repartit sur chaque jour, les jours suivants sont signales « continued »", () => {
    const long = { startsAt: "2026-11-27T10:00:00Z", endsAt: "2026-11-29T16:00:00Z", titre: "Week-end", statutAffiche: "A_VENIR" as const };
    const cells = buildMonthGrid("2026-11", [long]).flat();
    const withEvent = cells.filter((c) => c.events.length > 0).map((c) => c.date);
    expect(withEvent).toEqual(["2026-11-27", "2026-11-28", "2026-11-29"]);
    expect(cells.find((c) => c.date === "2026-11-27")!.continued).toHaveLength(0);
    expect(cells.find((c) => c.date === "2026-11-28")!.continued).toHaveLength(1);
  });
  it("TS-M5 : un evenement venu du mois precedent apparait sur ses premiers jours, et une fin pile a minuit n'ajoute pas de jour", () => {
    const spill = { startsAt: "2026-10-31T10:00:00Z", endsAt: "2026-11-02T10:00:00Z", titre: "Chevauche", statutAffiche: "A_VENIR" as const };
    const cells = buildMonthGrid("2026-11", [spill]).flat();
    expect(cells.filter((c) => c.events.length > 0).map((c) => c.date)).toEqual(["2026-10-31", "2026-11-01", "2026-11-02"]);
    const exact = { startsAt: "2026-11-10T21:00:00Z", endsAt: "2026-11-10T23:00:00Z", titre: "Jusqu'a minuit", statutAffiche: "A_VENIR" as const };
    expect(buildMonthGrid("2026-11", [exact]).flat().filter((c) => c.events.length > 0).map((c) => c.date)).toEqual(["2026-11-10"]);
  });
  it("fevrier d'une annee bissextile : 29 jours, 5 semaines", () => {
    const weeks = buildMonthGrid("2028-02", []);
    expect(weeks.flat().filter((c) => c.inMonth)).toHaveLength(29);
  });
  it("libelle de cellule : « 15 novembre : Repas des anciens, 12 h » (annule signale)", () => {
    const cell = buildMonthGrid("2026-11", events).flat().find((c) => c.date === "2026-11-15")!;
    expect(cellLabel(cell)).toBe("15 novembre : Repas des anciens, 12 h ; Reunion (annulé), 18 h");
    const empty = buildMonthGrid("2026-11", []).flat().find((c) => c.date === "2026-11-03")!;
    expect(cellLabel(empty)).toBe("3 novembre : aucun événement");
  });
});

describe("places et reponse", () => {
  const base = { placesMax: null, placesRestantes: null, complet: false, listeAttenteActive: false, inscriptionActive: true };
  it("places : illimitees (rien), restantes, complet, liste d'attente", () => {
    expect(placesText(base)).toBeNull();
    expect(placesText({ ...base, placesMax: 10, placesRestantes: 7 })).toBe("7 places restantes");
    expect(placesText({ ...base, placesMax: 10, placesRestantes: 1 })).toBe("1 place restante");
    expect(placesText({ ...base, placesMax: 10, placesRestantes: 0, complet: true })).toBe("Complet");
    expect(placesText({ ...base, placesMax: 10, placesRestantes: 0, complet: true, listeAttenteActive: true })).toBe("Complet · liste d'attente ouverte");
    expect(placesText({ ...base, inscriptionActive: false })).toBeNull();
  });
  it("ma reponse dite en toutes lettres", () => {
    expect(myResponseText(null)).toBeNull();
    expect(myResponseText({ reponse: "VIENT", personnes: 2, positionAttente: null })).toBe("Vous venez (2 personnes).");
    expect(myResponseText({ reponse: "PEUT_ETRE", personnes: 1, positionAttente: null })).toBe("Vous avez répondu peut-être.");
    expect(myResponseText({ reponse: "NE_VIENT_PAS", personnes: 1, positionAttente: null })).toBe("Vous ne venez pas.");
    expect(myResponseText({ reponse: "EN_ATTENTE", personnes: 1, positionAttente: 3 })).toBe("Vous êtes en liste d'attente, rang 3.");
  });
});

describe("formulaire d'evenement", () => {
  const values = (over: Partial<EventFormValues> = {}): EventFormValues => ({
    titre: "Repas",
    categorie: "FETE",
    description: "",
    lieu: "",
    startsLocal: "2026-11-15T12:00",
    endsLocal: "",
    projectId: "",
    inscriptionActive: true,
    placesMax: "",
    repondreAvantLocal: "",
    listeAttenteActive: false,
    visibilite: "LISTE",
    personnesMax: "5",
    ...over,
  });

  it("SEC-M1 : personnes par reponse : 5 par defaut, 1 a 20, jamais plus que les places", () => {
    const form = new FormData();
    expect(readEventFormValues(form).personnesMax).toBe("5");
    const base = values();
    expect(validateEventValues({ ...base, personnesMax: "0" })).toMatch(/1 à 20/);
    expect(validateEventValues({ ...base, personnesMax: "21" })).toMatch(/1 à 20/);
    expect(validateEventValues({ ...base, personnesMax: "abc" })).toMatch(/1 à 20/);
    expect(validateEventValues({ ...base, placesMax: "3", personnesMax: "4" })).toMatch(/ne peut pas dépasser/);
    expect(validateEventValues({ ...base, placesMax: "3", personnesMax: "3" })).toBeNull();
    expect(toCreateBody({ ...base, personnesMax: "8" })).toMatchObject({ ok: true, body: { personnesMax: 8 } });
  });

  it("visibilite par defaut selon la categorie", () => {
    expect(defaultVisibility("FETE")).toBe("LISTE");
    expect(defaultVisibility("REUNION")).toBe("NOMBRE");
    expect(defaultVisibility("AUTRE")).toBe("NOMBRE");
  });

  it("corps de requete : heure de Paris -> UTC (hiver et ete), champs vides -> null", () => {
    const r = toCreateBody(values({ endsLocal: "2026-11-15T15:00", lieu: " Salle ", placesMax: "30" }));
    expect(r).toMatchObject({ ok: true, body: { startsAt: "2026-11-15T11:00:00.000Z", endsAt: "2026-11-15T14:00:00.000Z", lieu: "Salle", placesMax: 30, description: null, projectId: null, repondreAvant: null } });
    const summer = toCreateBody(values({ startsLocal: "2027-07-14T12:00" }));
    expect(summer).toMatchObject({ ok: true, body: { startsAt: "2027-07-14T10:00:00.000Z" } });
  });

  it("messages d'erreur en francais pour chaque cas invalide", () => {
    const cases: Array<[Partial<EventFormValues>, string]> = [
      [{ titre: "  " }, "Le titre est obligatoire."],
      [{ titre: "a\u0000" }, "Le titre contient un caractère non autorisé."],
      [{ titre: "a\nb" }, "Le titre doit tenir sur une seule ligne."],
      [{ titre: "x".repeat(121) }, "Le titre est limité à 120 caractères."],
      [{ description: "a\u0000" }, "La description contient un caractère non autorisé."],
      [{ lieu: "a\nb" }, "Le lieu contient un caractère non autorisé."],
      [{ startsLocal: "" }, "La date et l'heure de début sont obligatoires : choisissez une date et une heure."],
      [{ endsLocal: "n'importe quoi" }, "La date de fin est invalide. Choisissez une date et une heure, ou laissez vide."],
      [{ endsLocal: "2026-11-15T11:00" }, "L'heure de fin doit être postérieure au début."],
      [{ placesMax: "0" }, "Le nombre de places doit être un nombre entier d'au moins 1."],
      [{ placesMax: "abc" }, "Le nombre de places doit être un nombre entier d'au moins 1."],
      [{ placesMax: "-3" }, "Le nombre de places doit être un nombre entier d'au moins 1."],
      [{ listeAttenteActive: true }, "La liste d'attente demande une limite de places."],
      [{ inscriptionActive: false, placesMax: "5" }, "La limite de places, la date limite et la liste d'attente demandent d'activer l'inscription."],
      [{ repondreAvantLocal: "oups" }, "La date limite de réponse est invalide. Choisissez une date et une heure, ou laissez vide."],
    ];
    for (const [over, message] of cases) expect(validateEventValues(values(over)), JSON.stringify(over)).toBe(message);
    expect(validateEventValues(values())).toBeNull();
  });

  it("lecture d'un FormData : cases decochees, categorie inconnue -> Autre, visibilite par defaut de la categorie", () => {
    const form = new FormData();
    form.set("titre", "X");
    form.set("categorie", "BAL");
    const v = readEventFormValues(form);
    expect(v).toMatchObject({ categorie: "AUTRE", inscriptionActive: false, listeAttenteActive: false, visibilite: "NOMBRE" });
    form.set("categorie", "FETE");
    expect(readEventFormValues(form).visibilite).toBe("LISTE");
    form.set("visibilite", "NOMBRE");
    expect(readEventFormValues(form).visibilite).toBe("NOMBRE");
  });

  it("controle de forme des valeurs renvoyees par une action", () => {
    expect(isEventFormValues(values())).toBe(true);
    expect(isEventFormValues({})).toBe(false);
    expect(isEventFormValues(null)).toBe(false);
    expect(isEventFormValues({ ...values(), categorie: "X" })).toBe(false);
  });
});
