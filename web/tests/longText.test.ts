import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * M4 (WCAG 1.4.10, reflow) : un mot sans espace saisi par un utilisateur (titre, description, contribution, nom)
 * ne doit jamais créer de défilement horizontal. jsdom ne calcule aucune mise en page : on vérifie donc la règle
 * de la mise en page commune (héritée par toutes les pages), la mesure réelle en navigateur étant faite à part.
 */
const layout = readFileSync("src/routes/+layout.svelte", "utf8");

function rule(selector: string): string {
  const match = layout.match(new RegExp(selector + String.raw`\s*\{([^}]*)\}`));
  if (!match) throw new Error(`règle introuvable : ${selector}`);
  return match[1]!;
}

describe("texte utilisateur long", () => {
  it("la zone principale coupe les mots trop longs (propriété héritée par tous les textes)", () => {
    // Tranche 18 : `break-word` (et non `anywhere`) coupe encore les chaînes trop longues pour leur boîte, sans jamais couper un mot court (texte agrandi).
    expect(rule("main")).toMatch(/overflow-wrap:\s*break-word/);
  });

  it("les enfants flex/grid de la zone principale peuvent rétrécir (min-width: 0)", () => {
    expect(layout).toMatch(/main\s*:global\(\*\)\s*\{[^}]*min-width:\s*0/);
  });
});
