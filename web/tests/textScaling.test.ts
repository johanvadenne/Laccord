import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Texte agrandi (html { font-size: 200 % }, 320 et 375 px) : garde statique des règles qui évitent le débordement de la barre haute et les mots
 * coupés au milieu (« Événemen / t »). Les mesures dans Chrome sont faites avec `scripts/ux-mesure.mjs --fontsize 200` (mots coupés, défilement
 * horizontal, cibles) ; ce test empêche seulement le retour des causes connues.
 */
const read = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");
const rule = (css: string, selector: string) => {
  const i = css.indexOf(`${selector} {`);
  expect(i, selector).toBeGreaterThanOrEqual(0);
  return css.slice(i, css.indexOf("}", i));
};

describe("texte agrandi", () => {
  it("la barre haute passe à la ligne selon l'espace réel (aucun seuil en px, aucun nowrap sur la navigation)", () => {
    const bar = read("lib/components/TopBar.svelte");
    expect(rule(bar, ".main-nav")).toContain("flex-wrap: wrap");
    expect(rule(bar, ".top-bar-inner")).toContain("flex-wrap: wrap");
    expect(bar).not.toMatch(/flex-wrap:\s*nowrap/);
    // Les seuils de mise en page de la barre sont en rem (suivent la taille de texte), jamais en px.
    expect(bar.match(/@media \(min-width: [^)]*\)/g)?.every((m) => !m.includes("px") || m.includes("rem")) ?? true).toBe(true);
  });

  it("`overflow-wrap: anywhere` n'est plus utilisé : un mot court n'est jamais coupé au milieu (break-word)", () => {
    for (const file of ["routes/+layout.svelte", "lib/components/TodoCard.svelte", "lib/components/GroupBlock.svelte", "routes/groupes/[id]/+page.svelte", "lib/components/HighlightsBlock.svelte"]) {
      expect(read(file), file).not.toMatch(/overflow-wrap:\s*anywhere/);
    }
    expect(rule(read("routes/+layout.svelte"), "main")).toContain("overflow-wrap: break-word");
  });

  it("les blocs en ligne passent à la ligne au lieu d'écraser leur texte (carte « À faire », groupe, à la une)", () => {
    expect(rule(read("lib/components/TodoCard.svelte"), ".kind")).toContain("flex-wrap: wrap");
    expect(rule(read("lib/components/GroupBlock.svelte"), ".block")).toContain("flex-wrap: wrap");
    expect(rule(read("lib/components/GroupBlock.svelte"), ".body")).toContain("flex-wrap: wrap");
    expect(rule(read("lib/components/HighlightsBlock.svelte"), ".event-line")).toContain("flex-wrap: wrap");
  });
});
