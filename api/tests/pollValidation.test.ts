import { describe, expect, it } from "vitest";
import {
  cleanQuestion,
  resolvePollEnd,
  validateAnswer,
  validateChoixOptions,
  validateDateOptions,
} from "../src/domain/pollValidation";
import type { PollOption } from "../src/domain/types";

const NOW = new Date("2026-10-20T10:00:00.000Z");
const day = (n: number, hour = 18) => new Date(Date.UTC(2026, 9, 20 + n, hour));

describe("question", () => {
  it("accepte une question normale et la rogne", () => {
    const r = cleanQuestion("  Quel thème pour la fête ?  ");
    expect(r.ok && r.value).toBe("Quel thème pour la fête ?");
  });

  it.each([
    ["vide", "   "],
    ["trop longue", "x".repeat(201)],
    ["NUL", "a\u0000b"],
    ["surrogate isolé", "a\uD800b"],
    ["contrôle", "a\u0007b"],
    ["saut de ligne", "a\nb"],
    ["tabulation", "a\tb"],
  ])("refuse une question %s", (_name, value) => {
    const r = cleanQuestion(value);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("INVALID_INPUT");
  });

  it("accepte exactement 200 caractères", () => {
    expect(cleanQuestion("x".repeat(200)).ok).toBe(true);
  });
});

describe("options d'une question à choix", () => {
  it("accepte de 2 à 10 libellés", () => {
    expect(validateChoixOptions(["A", "B"]).ok).toBe(true);
    expect(validateChoixOptions(Array.from({ length: 10 }, (_, i) => `Option ${i}`)).ok).toBe(true);
  });

  it("refuse moins de 2 et plus de 10", () => {
    expect(validateChoixOptions(["A"]).ok).toBe(false);
    expect(validateChoixOptions([]).ok).toBe(false);
    expect(validateChoixOptions(Array.from({ length: 11 }, (_, i) => `Option ${i}`)).ok).toBe(false);
  });

  it("refuse les doublons, sans tenir compte de la casse, des espaces ni de la forme Unicode", () => {
    expect(validateChoixOptions(["Western", "western "]).ok).toBe(false);
    expect(validateChoixOptions(["Café", "Café"]).ok).toBe(false);
    expect(validateChoixOptions(["A", "B", "a"]).ok).toBe(false);
  });

  it("refuse un libellé vide, trop long ou avec caractères interdits", () => {
    expect(validateChoixOptions(["A", " "]).ok).toBe(false);
    expect(validateChoixOptions(["A", "x".repeat(101)]).ok).toBe(false);
    expect(validateChoixOptions(["A", "b\u0000"]).ok).toBe(false);
    expect(validateChoixOptions(["A", "b\nc"]).ok).toBe(false);
  });

  it("rogne les libellés", () => {
    const r = validateChoixOptions([" A ", "B"]);
    expect(r.ok && r.value).toEqual(["A", "B"]);
  });
});

describe("options d'un sondage de dates", () => {
  it("accepte de 2 à 10 créneaux à venir", () => {
    const r = validateDateOptions([{ startsAt: day(3) }, { startsAt: day(5), endsAt: day(5, 20) }], NOW);
    expect(r.ok).toBe(true);
  });

  it("refuse moins de 2 et plus de 10 créneaux", () => {
    expect(validateDateOptions([{ startsAt: day(3) }], NOW).ok).toBe(false);
    expect(validateDateOptions(Array.from({ length: 11 }, (_, i) => ({ startsAt: day(i + 1) })), NOW).ok).toBe(false);
  });

  it("refuse une date passée ou égale à maintenant", () => {
    expect(validateDateOptions([{ startsAt: day(3) }, { startsAt: NOW }], NOW).ok).toBe(false);
    expect(validateDateOptions([{ startsAt: day(3) }, { startsAt: day(-1) }], NOW).ok).toBe(false);
  });

  it("refuse deux créneaux identiques et une fin avant le début", () => {
    expect(validateDateOptions([{ startsAt: day(3) }, { startsAt: day(3) }], NOW).ok).toBe(false);
    expect(validateDateOptions([{ startsAt: day(3) }, { startsAt: day(4), endsAt: day(4, 10) }], NOW).ok).toBe(false);
    expect(validateDateOptions([{ startsAt: day(3) }, { startsAt: day(4), endsAt: day(4) }], NOW).ok).toBe(false);
  });

  it("DATES-1 : toute date doit venir apres la fin du sondage (sinon on voterait pour une date deja passee)", () => {
    const pollEnd = day(4);
    const early = validateDateOptions([{ startsAt: day(3) }, { startsAt: day(6) }], NOW, pollEnd);
    expect(early.ok).toBe(false);
    if (!early.ok) expect(early.message).toMatch(/après la fin du sondage/);
    expect(validateDateOptions([{ startsAt: day(4) }, { startsAt: day(6) }], NOW, pollEnd).ok).toBe(false);
    expect(validateDateOptions([{ startsAt: new Date(pollEnd.getTime() + 1) }, { startsAt: day(6) }], NOW, pollEnd).ok).toBe(true);
  });
});

describe("échéance", () => {
  it("durée par défaut du groupe", () => {
    const r = resolvePollEnd({ now: NOW, defaultDays: 3 });
    expect(r.ok && r.value.getTime()).toBe(NOW.getTime() + 3 * 86_400_000);
  });

  it("durée en jours explicite (1 à 90)", () => {
    const r = resolvePollEnd({ now: NOW, defaultDays: 3, dureeJours: 7 });
    expect(r.ok && r.value.getTime()).toBe(NOW.getTime() + 7 * 86_400_000);
    expect(resolvePollEnd({ now: NOW, defaultDays: 3, dureeJours: 0 }).ok).toBe(false);
    expect(resolvePollEnd({ now: NOW, defaultDays: 3, dureeJours: 91 }).ok).toBe(false);
    expect(resolvePollEnd({ now: NOW, defaultDays: 3, dureeJours: 1.5 }).ok).toBe(false);
  });

  it("échéance explicite : au moins une minute dans le futur et au plus 90 jours", () => {
    expect(resolvePollEnd({ now: NOW, defaultDays: 3, endsAt: new Date(NOW.getTime() + 60_000) }).ok).toBe(true);
    expect(resolvePollEnd({ now: NOW, defaultDays: 3, endsAt: new Date(NOW.getTime() + 59_999) }).ok).toBe(false);
    expect(resolvePollEnd({ now: NOW, defaultDays: 3, endsAt: NOW }).ok).toBe(false);
    expect(resolvePollEnd({ now: NOW, defaultDays: 3, endsAt: new Date(NOW.getTime() + 91 * 86_400_000) }).ok).toBe(false);
  });

  it("refuse de donner à la fois une durée et une échéance", () => {
    expect(resolvePollEnd({ now: NOW, defaultDays: 3, dureeJours: 2, endsAt: day(2) }).ok).toBe(false);
  });
});

function choix(n: number): PollOption[] {
  return Array.from({ length: n }, (_, i) => ({ id: `o${i + 1}`, pollId: "p", position: i, label: `L${i + 1}`, startsAt: null, endsAt: null }));
}
function dates(n: number): PollOption[] {
  return Array.from({ length: n }, (_, i) => ({ id: `d${i + 1}`, pollId: "p", position: i, label: null, startsAt: day(i + 2), endsAt: null }));
}

describe("réponse à une question à choix", () => {
  it("une option pour un choix unique", () => {
    const r = validateAnswer({ format: "CHOIX", multiple: false, options: choix(3), reponses: [{ optionId: "o2" }] });
    expect(r.ok && r.value).toEqual([{ optionId: "o2", value: "OUI" }]);
  });

  it("plusieurs options refusées sur un choix unique", () => {
    const r = validateAnswer({ format: "CHOIX", multiple: false, options: choix(3), reponses: [{ optionId: "o1" }, { optionId: "o2" }] });
    expect(!r.ok && r.error).toBe("MULTIPLE_NOT_ALLOWED");
  });

  it("plusieurs options acceptées sur un choix multiple, sans doublon", () => {
    const ok = validateAnswer({ format: "CHOIX", multiple: true, options: choix(3), reponses: [{ optionId: "o1" }, { optionId: "o3" }] });
    expect(ok.ok).toBe(true);
    const dup = validateAnswer({ format: "CHOIX", multiple: true, options: choix(3), reponses: [{ optionId: "o1" }, { optionId: "o1" }] });
    expect(!dup.ok && dup.error).toBe("INVALID_INPUT");
  });

  it("au moins une option", () => {
    const r = validateAnswer({ format: "CHOIX", multiple: true, options: choix(3), reponses: [] });
    expect(!r.ok && r.error).toBe("INVALID_INPUT");
  });

  it("option inexistante : introuvable", () => {
    const r = validateAnswer({ format: "CHOIX", multiple: false, options: choix(3), reponses: [{ optionId: "zzz" }] });
    expect(!r.ok && r.error).toBe("OPTION_NOT_FOUND");
  });

  it("une valeur Si besoin ou Non n'a pas de sens pour une question à choix", () => {
    const r = validateAnswer({ format: "CHOIX", multiple: false, options: choix(3), reponses: [{ optionId: "o1", valeur: "NON" }] });
    expect(!r.ok && r.error).toBe("INVALID_INPUT");
  });
});

describe("réponse à un sondage de dates", () => {
  it("exige une valeur pour chaque date", () => {
    const r = validateAnswer({
      format: "DATES",
      multiple: false,
      options: dates(2),
      reponses: [
        { optionId: "d1", valeur: "OUI" },
        { optionId: "d2", valeur: "SI_BESOIN" },
      ],
    });
    expect(r.ok && r.value).toEqual([
      { optionId: "d1", value: "OUI" },
      { optionId: "d2", value: "SI_BESOIN" },
    ]);
  });

  it("refuse une date manquante, sans valeur, en double ou inexistante", () => {
    const base = { format: "DATES" as const, multiple: false, options: dates(2) };
    expect(validateAnswer({ ...base, reponses: [{ optionId: "d1", valeur: "OUI" }] }).ok).toBe(false);
    expect(validateAnswer({ ...base, reponses: [{ optionId: "d1" }, { optionId: "d2", valeur: "NON" }] }).ok).toBe(false);
    expect(validateAnswer({ ...base, reponses: [{ optionId: "d1", valeur: "OUI" }, { optionId: "d1", valeur: "NON" }] }).ok).toBe(false);
    const missing = validateAnswer({ ...base, reponses: [{ optionId: "d1", valeur: "OUI" }, { optionId: "dX", valeur: "NON" }] });
    expect(!missing.ok && missing.error).toBe("OPTION_NOT_FOUND");
  });
});
