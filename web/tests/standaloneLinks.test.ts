import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Cible tactile >= 44 px (mineur a) : tout lien seul dans son paragraphe porte la classe commune `standalone-link`. */
function svelteFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? svelteFiles(join(dir, entry.name)) : entry.name.endsWith(".svelte") ? [join(dir, entry.name)] : [],
  );
}

describe("liens autonomes", () => {
  it("la classe commune garantit 44 px de haut", () => {
    const css = readFileSync("src/app.css", "utf8");
    const rule = css.match(/\.standalone-link\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toMatch(/min-height:\s*44px/);
    expect(rule).toMatch(/display:\s*inline-flex/);
  });

  it("aucun lien seul dans son paragraphe n'est resté sans la classe", () => {
    const offenders: string[] = [];
    for (const file of svelteFiles("src")) {
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, index) => {
          // Un seul lien dans le paragraphe (le pied de page, qui en aligne deux, a sa propre règle de hauteur).
          const alone = line.match(/^\s*<p(?: class="[^"]*")?><a ([^>]*)>(?:(?!<a ).)*<\/a><\/p>\s*$/);
          if (alone && !/class="[^"]*(standalone-link|button|link-button)/.test(alone[1]!)) offenders.push(`${file}:${index + 1}`);
        });
    }
    expect(offenders).toEqual([]);
  });
});
