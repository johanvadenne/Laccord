import { describe, expect, it } from "vitest";
import { GROUP_COLORS, contrastRatio, groupColor, groupInitial, initialsOf } from "../src/lib/format";

describe("initialsOf — avatar à initiales (R-200)", () => {
  it("prend la première lettre du prénom et du nom", () => {
    expect(initialsOf("Marie Dupont", "marie@example.org")).toBe("MD");
    expect(initialsOf("jean-pierre martin", "x@example.org")).toBe("JM");
  });

  it("une seule lettre pour un nom d'un mot ; ignore les espaces multiples", () => {
    expect(initialsOf("  Camille  ", "c@example.org")).toBe("C");
    expect(initialsOf("Anne   de   la Tour", "a@example.org")).toBe("AT");
  });

  it("retombe sur l'e-mail sans nom, et sur « ? » sans rien", () => {
    expect(initialsOf(null, "zoe@example.org")).toBe("Z");
    expect(initialsOf("", "")).toBe("?");
  });

  it("met en majuscules et garde les accents", () => {
    expect(initialsOf("élodie bernard", "e@example.org")).toBe("ÉB");
  });
});

describe("groupInitial — initiale du bloc de groupe", () => {
  it("première lettre significative en majuscule, en ignorant ponctuation et espaces", () => {
    expect(groupInitial("Village de Saint-X")).toBe("V");
    expect(groupInitial("  « Comité des fêtes »")).toBe("C");
    expect(groupInitial("")).toBe("?");
  });
});

describe("groupColor — couleur stable par groupe", () => {
  it("renvoie toujours la même couleur pour le même identifiant", () => {
    expect(groupColor("abc")).toBe(groupColor("abc"));
  });

  it("répartit des identifiants différents sur plusieurs couleurs de la palette", () => {
    const used = new Set(Array.from({ length: 40 }, (_, i) => groupColor(`groupe-${i}`)));
    expect(used.size).toBeGreaterThan(3);
    for (const color of used) expect(GROUP_COLORS).toContain(color);
  });
});

describe("contrastes de la palette (RGAA 3.2 : au moins 4,5:1)", () => {
  it("calcule le rapport de contraste WCAG", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 1);
  });

  it("chaque couleur d'initiale de groupe porte du texte blanc à 4,5:1 au moins", () => {
    for (const color of GROUP_COLORS) {
      expect(contrastRatio(color, "#ffffff"), color).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("indicateurs : action attendue (orange brûlé) et nouveauté (bleu) portent du texte blanc à 4,5:1 au moins, et ressortent sur le fond de page", async () => {
    const { INDICATOR_COLORS } = await import("../src/lib/format");
    expect(contrastRatio(INDICATOR_COLORS.action, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(INDICATOR_COLORS.nouveaute, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    // Les deux indicateurs restent distincts par la forme et le texte, jamais par la couleur seule : on vérifie aussi qu'ils sont lisibles sur la carte blanche.
    expect(contrastRatio(INDICATOR_COLORS.action, "#faf8f3")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(INDICATOR_COLORS.nouveaute, "#faf8f3")).toBeGreaterThanOrEqual(4.5);
  });
});
