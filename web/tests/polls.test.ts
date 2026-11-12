import { describe, expect, it } from "vitest";
import {
  anonymityText,
  answerTotalText,
  barText,
  bestDateText,
  deadlineText,
  hiddenReasonText,
  isAnswerValue,
  optionText,
  pollUneLine,
  rowLabel,
  VALUE_LABELS,
  visibilityText,
} from "../src/lib/polls";

const now = new Date("2026-10-20T10:00:00Z");

describe("libelles des reponses", () => {
  it("Oui / Si besoin / Non en toutes lettres", () => {
    expect(VALUE_LABELS).toEqual({ OUI: "Oui", SI_BESOIN: "Si besoin", NON: "Non" });
    expect(isAnswerValue("OUI")).toBe(true);
    expect(isAnswerValue("PEUT_ETRE")).toBe(false);
    expect(isAnswerValue(undefined)).toBe(false);
  });
});

describe("options", () => {
  it("question a choix : le libelle", () => {
    expect(optionText({ label: "Années 80", startsAt: null, endsAt: null })).toBe("Années 80");
  });

  it("date : jour et heure a Paris, en toutes lettres", () => {
    expect(optionText({ label: null, startsAt: "2026-11-14T17:00:00Z", endsAt: null }, now)).toBe("samedi 14 novembre, 18 h");
    expect(optionText({ label: null, startsAt: "2026-11-14T17:00:00Z", endsAt: "2026-11-14T19:30:00Z" }, now)).toBe("samedi 14 novembre, de 18 h à 20 h 30");
  });

  it("libelle d'une ligne de tableau annonce date et groupe", () => {
    expect(rowLabel({ label: null, startsAt: "2026-11-14T17:00:00Z", endsAt: null }, "Oui", now)).toBe("samedi 14 novembre, 18 h : Oui");
  });
});

describe("echeance", () => {
  const poll = (over: Record<string, unknown>) => ({ statut: "EN_COURS" as const, endsAt: "2026-10-23T10:00:00Z", closedAt: null, ...over });

  it("en cours : aujourd'hui, demain, dans N jours, puis la date", () => {
    expect(deadlineText(poll({ endsAt: "2026-10-20T17:00:00Z" }), now)).toBe("Se termine aujourd'hui à 19 h");
    expect(deadlineText(poll({ endsAt: "2026-10-21T10:00:00Z" }), now)).toBe("Se termine demain à 12 h");
    expect(deadlineText(poll({}), now)).toBe("Se termine dans 3 jours");
    expect(deadlineText(poll({ endsAt: "2026-11-30T10:00:00Z" }), now)).toBe("Se termine le 30 novembre 2026");
  });

  it("termine : la date de fin ou de cloture anticipee", () => {
    expect(deadlineText(poll({ statut: "TERMINE", endsAt: "2026-10-18T10:00:00Z" }), now)).toBe("Terminé le 18 octobre 2026");
    expect(deadlineText(poll({ statut: "TERMINE", endsAt: "2026-10-25T10:00:00Z", closedAt: "2026-10-19T08:00:00Z" }), now)).toBe("Clôturé le 19 octobre 2026");
  });
});

describe("anonymat et visibilite, dits AVANT de repondre", () => {
  it("anonyme : protege des autres membres, des administrateurs et de qui lit la base sans la cle, pas de qui detient base ET cle", () => {
    const t = anonymityText({ anonyme: true }, 3);
    expect(t.title).toBe("Sondage anonyme");
    expect(t.detail).toContain("ne peuvent pas savoir qui a répondu quoi");
    expect(t.detail).toContain("pas une protection contre celui qui détient à la fois la base de données et la clé du serveur");
    expect(t.detail).not.toContain("Personne, pas même");
    expect(t.detail).toContain("à partir de 3 répondants");
  });

  it("nominatif : les administrateurs et moderateurs voient les noms", () => {
    const t = anonymityText({ anonyme: false }, 3);
    expect(t.title).toBe("Réponses nominatives");
    expect(t.detail).toContain("administrateurs et modérateurs");
  });

  it("visibilite des resultats", () => {
    expect(visibilityText({ anonyme: false, resultatsApresReponse: true })).toBe("Les résultats sont visibles dès que vous avez répondu.");
    expect(visibilityText({ anonyme: false, resultatsApresReponse: false })).toBe("Les résultats sont visibles à la fin du sondage.");
    expect(visibilityText({ anonyme: true, resultatsApresReponse: false })).toBe("Les résultats sont visibles à la fin du sondage.");
  });

  it("raison d'un masquage", () => {
    expect(hiddenReasonText("REPONDRE_D_ABORD", 3)).toBe("Répondez au sondage pour voir les résultats.");
    expect(hiddenReasonText("A_LA_FIN", 3)).toBe("Les résultats seront visibles à la fin du sondage.");
    expect(hiddenReasonText("SEUIL", 3)).toBe("Pas assez de réponses pour protéger l'anonymat : les résultats d'un sondage anonyme ne s'affichent qu'à partir de 3 répondants.");
  });
});

describe("resultats en texte", () => {
  it("nombre et pourcentage ensemble", () => {
    expect(barText("Années 80", 3, 60)).toBe("Années 80 : 3 personnes, 60 %");
    expect(barText("Western", 1, 20)).toBe("Western : 1 personne, 20 %");
    expect(barText("Médiéval", 0, 0)).toBe("Médiéval : 0 personne, 0 %");
  });

  it("phrase des repondants", () => {
    expect(answerTotalText(0)).toBe("Personne n'a répondu pour le moment.");
    expect(answerTotalText(1)).toBe("1 personne a répondu.");
    expect(answerTotalText(12)).toBe("12 personnes ont répondu.");
  });

  it("meilleure date mise en evidence en texte, egalites comprises", () => {
    expect(bestDateText(["samedi 14 novembre, 18 h"])).toBe("Meilleure date : samedi 14 novembre, 18 h");
    expect(bestDateText(["samedi 14 novembre, 18 h", "dimanche 15 novembre, 18 h"])).toBe("Meilleures dates (égalité) : samedi 14 novembre, 18 h ; dimanche 15 novembre, 18 h");
    expect(bestDateText([])).toBeNull();
  });
});

describe("ligne « À la une »", () => {
  it("le mot Sondage indicatif precede la question", () => {
    expect(pollUneLine({ question: "Quel thème ?" })).toBe("Sondage indicatif : Quel thème ?");
  });
});
