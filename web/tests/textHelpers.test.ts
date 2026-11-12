import { describe, expect, it } from "vitest";
import { actionIndicator, describeResume, normalizeForSearch, plural, shortActionLine } from "../src/lib/textHelpers";

describe("textHelpers", () => {
  it("plural accorde le mot au nombre", () => {
    expect(plural(1, "sujet", "sujets")).toBe("1 sujet");
    expect(plural(0, "sujet réalisé", "sujets réalisés")).toBe("0 sujet réalisé");
    expect(plural(3, "sujet", "sujets")).toBe("3 sujets");
  });

  it("describeResume d'un projet clos : les sujets restants sont « non terminés », jamais « en cours »", () => {
    expect(describeResume({ enCours: 5, valides: 2, refuses: 0 }, { closed: true })).toBe("5 sujets non terminés, 2 sujets validés");
    expect(describeResume({ enCours: 1, valides: 0, refuses: 0 }, { closed: true })).toBe("1 sujet non terminé");
  });

  it("describeResume : « 3 sujets validés, 1 refusé » (R-325) et état sans sujet", () => {
    expect(describeResume({ enCours: 0, valides: 3, refuses: 1 })).toBe("3 sujets validés, 1 refusé");
    expect(describeResume({ enCours: 2, valides: 0, refuses: 0 })).toBe("2 sujets en cours");
    expect(describeResume({ enCours: 1, valides: 1, refuses: 2 })).toBe("1 sujet en cours, 1 sujet validé, 2 refusés");
    expect(describeResume({ enCours: 0, valides: 0, refuses: 0 })).toBe("Aucun sujet pour l'instant");
  });

  it("actionIndicator : mêmes règles que l'accueil (texte accessible, 99+)", () => {
    expect(actionIndicator(0).type).toBe("AUCUN");
    expect(actionIndicator(1)).toEqual({ type: "ACTION", compte: 1, affichage: "1", texte: "1 action attendue" });
    expect(actionIndicator(120)).toMatchObject({ affichage: "99+", texte: "120 actions attendues" });
  });

  it("normalizeForSearch ignore la casse et les accents", () => {
    expect(normalizeForSearch("Aménagement du Lac")).toBe("amenagement du lac");
    expect(normalizeForSearch("ÉCOLE")).toBe("ecole");
  });
});

describe("shortActionLine : ligne d'action courte d'un projet", () => {
  it("garde le mot de l'action et l'échéance, sans répéter le titre du sujet", () => {
    expect(shortActionLine("Vote : Fermer la rue de l'Église pendant la fête, se termine demain", 1)).toBe("Vote à faire, se termine demain");
    expect(shortActionLine("Vote : Un titre sans échéance", 1)).toBe("Vote à faire");
    expect(shortActionLine("Votre avis : faut-il débattre de Un espace détente ?", 1)).toBe("Votre avis est attendu");
    expect(shortActionLine("Sondage : répondez à « Quel jour ? », encore 3 jours", 1)).toBe("Un sondage à répondre, encore 3 jours");
  });
  it("plusieurs actions : leur nombre ; une phrase inconnue est gardée telle quelle ; rien : null", () => {
    expect(shortActionLine("Vote : X", 3)).toBe("3 actions attendues");
    expect(shortActionLine("Quelque chose de nouveau", 1)).toBe("Quelque chose de nouveau");
    expect(shortActionLine(null, 0)).toBeNull();
  });
});
