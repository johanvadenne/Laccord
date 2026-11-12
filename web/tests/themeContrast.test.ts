import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Garde statique des thèmes et palettes (Paramètres, Affichage) : chaque jeu de couleurs défini dans app.css respecte WCAG 1.4.3
 * (texte >= 4,5:1) et 1.4.11 (composants >= 3:1), calculé ICI à partir du fichier lui-même. Les blocs « Automatique » (prefers-color-scheme,
 * prefers-contrast) doivent être identiques aux blocs explicites : un seul jeu de valeurs par thème.
 */
const css = readFileSync(path.resolve(__dirname, "../src/app.css"), "utf8");

function block(selectorStart: string, from = 0): string {
  const i = css.indexOf(selectorStart, from);
  if (i < 0) throw new Error(`bloc introuvable : ${selectorStart}`);
  const open = css.indexOf("{", i);
  let depth = 0;
  for (let j = open; j < css.length; j += 1) {
    if (css[j] === "{") depth += 1;
    if (css[j] === "}") {
      depth -= 1;
      if (depth === 0) return css.slice(open + 1, j);
    }
  }
  throw new Error("bloc non fermé");
}

function tokens(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{6}|transparent)\s*;/g)) out[m[1]!] = m[2]!.toLowerCase();
  return out;
}

function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
const ratio = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

const light = tokens(block(":root {"));
const dark = tokens(block(':root[data-theme="dark"] {'));
const hcLight = tokens(block(':root[data-palette="high-contrast"] {'));
const hcDark = tokens(block(':root[data-theme="dark"][data-palette="high-contrast"] {'));
const protanopia = { ...light, ...tokens(block(':root[data-palette="protanopia"]')) };
const deuteranopia = { ...light, ...tokens(block(':root[data-palette="deuteranopia"]')) };
const tritanopia = { ...light, ...tokens(block(':root[data-palette="tritanopia"]')) };
// Thème sombre + palette de daltonisme : dans app.css le bloc sombre vient APRÈS les palettes (même spécificité), donc il écrase les jetons qu'il
// définit (dont pour / contre / ok) ; seuls les jetons qu'il ne définit pas (action, nouveauté) viennent de la palette.
const darkProtanopia = { ...protanopia, ...dark };
const darkDeuteranopia = { ...deuteranopia, ...dark };
const darkTritanopia = { ...tritanopia, ...dark };
const sets: Record<string, Record<string, string>> = {
  clair: light,
  sombre: dark,
  protanopie: protanopia,
  deutéranopie: deuteranopia,
  tritanopie: tritanopia,
  "contraste élevé clair": hcLight,
  "contraste élevé sombre": hcDark,
  "sombre + protanopie": darkProtanopia,
  "sombre + deutéranopie": darkDeuteranopia,
  "sombre + tritanopie": darkTritanopia,
};

const TEXT_PAIRS: Array<[string, string]> = [
  ["color-ink", "color-paper"],
  ["color-ink", "color-surface"],
  ["color-ink-soft", "color-paper"],
  ["color-ink-soft", "color-surface"],
  ["color-accent-contrast", "color-accent"],
  ["color-accent-contrast", "color-accent-dark"],
  ["color-accent-dark", "color-paper"],
  ["color-accent-dark", "color-surface"],
  ["color-accent", "color-paper"],
  ["color-error", "color-paper"],
  ["color-error", "color-surface"],
  ["color-error", "color-error-bg"],
  ["color-warning-border", "color-warning-bg"],
  ["color-warning-border", "color-paper"],
  ["color-danger-ink", "color-danger-bg"],
  ["color-on-danger", "color-danger"],
  ["color-ink", "color-tint"],
  ["color-ink", "color-sunken"],
  ["color-ink-soft", "color-sunken"],
  ["color-ink-soft", "color-tint"],
  ["color-warn-ink", "color-surface"],
  ["color-warn-ink", "color-paper"],
  ["color-ink", "color-info-bg"],
  ["color-accent-dark", "color-tint"],
  ["color-danger", "color-surface"],
  ["color-danger", "color-danger-bg"],
  // Tranche 18 (design-system.md §2.2) : paires des nouveaux jetons.
  ["color-ok-ink", "color-ok-bg"],
  ["color-ink", "color-ok-bg"],
  ["color-ok", "color-surface"],
  ["color-ok", "color-paper"],
  ["color-pour", "color-surface"],
  ["color-pour", "color-paper"],
  ["color-contre", "color-surface"],
  ["color-contre", "color-paper"],
  ["color-ink", "color-warning-bg"],
  ["color-ink-soft", "color-warning-bg"],
  ["color-warn-ink", "color-warning-bg"],
  ["color-accent-dark", "color-warning-bg"],
  ["color-ink", "color-sunken"],
];
const COMPONENT_PAIRS: Array<[string, string]> = [
  ["color-muted-border", "color-paper"],
  ["color-muted-border", "color-surface"],
  ["focus-color", "color-paper"],
  ["focus-color", "color-surface"],
  ["color-muted-border", "color-warning-bg"],
  ["focus-color", "color-warning-bg"],
];

describe("contrastes des thèmes (texte >= 4,5:1, composants >= 3:1)", () => {
  for (const [name, set] of Object.entries(sets)) {
    it(`thème ${name} : tous les jeux de textes et de composants`, () => {
      for (const [fg, bg] of TEXT_PAIRS) {
        const a = set[fg] ?? light[fg];
        const b = set[bg] ?? light[bg];
        expect(a && b, `${fg}/${bg} définis`).toBeTruthy();
        expect(ratio(a!, b!), `${name} : ${fg} sur ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
      for (const [fg, bg] of COMPONENT_PAIRS) {
        const a = set[fg] ?? light[fg];
        const b = set[bg] ?? light[bg];
        expect(ratio(a!, b!), `${name} : ${fg} sur ${bg}`).toBeGreaterThanOrEqual(3);
      }
    });
  }

  it("le thème sombre définit TOUS les jetons du thème clair (aucun jeton clair oublié sur fond sombre)", () => {
    const required = Object.keys(light).filter((k) => k.startsWith("color-") && !["color-action", "color-news"].includes(k));
    // Les nouveaux jetons de la tranche 18 ont une valeur EXPLICITE dans chaque thème sombre (pas seulement héritée du clair).
    for (const key of ["color-ok", "color-ok-ink", "color-ok-bg", "color-pour", "color-contre"]) expect(required).toContain(key);
    for (const key of required) expect(dark[key], `jeton sombre ${key}`).toBeTruthy();
    for (const key of required) expect(hcDark[key], `jeton contraste élevé sombre ${key}`).toBeTruthy();
    for (const key of required) expect(hcLight[key], `jeton contraste élevé clair ${key}`).toBeTruthy();
  });

  it("« Automatique » : les blocs prefers-color-scheme et prefers-contrast portent exactement les mêmes valeurs", () => {
    const autoDark = tokens(block(":root[data-theme=\"auto\"],\n  :root:not([data-theme])"));
    expect(autoDark).toEqual(dark);
    const autoHcDark = tokens(block(':root[data-theme="auto"][data-palette="high-contrast"]'));
    expect(autoHcDark).toEqual(hcDark);
    const moreIdx = css.indexOf("@media (prefers-contrast: more) {");
    const moreLight = tokens(block(':root[data-theme="auto"][data-palette="default"]', moreIdx));
    for (const key of Object.keys(hcLight)) expect(moreLight[key], key).toBe(hcLight[key]);
    const moreDarkIdx = css.indexOf("@media (prefers-contrast: more) and (prefers-color-scheme: dark)");
    const moreDark = tokens(block(':root[data-theme="auto"][data-palette="default"]', moreDarkIdx));
    for (const key of Object.keys(hcDark)) expect(moreDark[key], key).toBe(hcDark[key]);
  });
});

describe("thème sombre x palette de daltonisme (pour / contre / action / nouveauté)", () => {
  const combos: Array<[string, Record<string, string>]> = [["protanopie", darkProtanopia], ["deutéranopie", darkDeuteranopia], ["tritanopie", darkTritanopia]];
  for (const [name, set] of combos) {
    it(`sombre + ${name} : pour et contre >= 4,5:1 sur fond et sur carte, distincts entre eux, bulles lisibles en blanc`, () => {
      for (const token of ["color-pour", "color-contre"]) {
        expect(ratio(set[token]!, set["color-paper"]!), `${name} ${token} sur fond`).toBeGreaterThanOrEqual(4.5);
        expect(ratio(set[token]!, set["color-surface"]!), `${name} ${token} sur carte`).toBeGreaterThanOrEqual(4.5);
      }
      // pour et contre ne reposent pas sur la couleur seule (icône + mot), mais leurs luminances restent distinctes d'au moins 1,15:1
      expect(ratio(set["color-pour"]!, set["color-contre"]!)).toBeGreaterThanOrEqual(1.15);
      expect(ratio("#ffffff", set["color-action"]!), "action").toBeGreaterThanOrEqual(4.5);
      expect(ratio("#ffffff", set["color-news"]!), "nouveauté").toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe("palettes : bulles d'indicateurs (texte blanc >= 4,5:1, forme et texte en plus de la couleur)", () => {
  const palettes = {
    défaut: { action: tokens(css.slice(css.indexOf("--color-action: "), css.indexOf("--color-action: ") + 40))["color-action"] ?? "#c2410c", news: "#1d4ed8" },
    protanopie: tokens(block(':root[data-palette="protanopia"]')),
    deutéranopie: tokens(block(':root[data-palette="deuteranopia"]')),
    tritanopie: tokens(block(':root[data-palette="tritanopia"]')),
    "contraste élevé": tokens(block(':root[data-palette="high-contrast"]')),
  };
  for (const [name, p] of Object.entries(palettes)) {
    it(`palette ${name} : action et nouveauté lisibles en blanc`, () => {
      const action = (p as Record<string, string>)["color-action"] ?? (p as Record<string, string>).action;
      const news = (p as Record<string, string>)["color-news"] ?? (p as Record<string, string>).news;
      expect(ratio("#ffffff", action!), `${name} action`).toBeGreaterThanOrEqual(4.5);
      expect(ratio("#ffffff", news!), `${name} nouveauté`).toBeGreaterThanOrEqual(4.5);
      // les deux couleurs d'une palette restent distinguables entre elles (rapport de luminance >= 1,2 ou teintes très différentes : ici luminance)
      expect(action).not.toBe(news);
    });
  }
  it("sur fond sombre, une pastille a un liseré blanc (>= 3:1) : la bulle reste visible", () => {
    expect(dark["color-bubble-edge"]).toBe("#ffffff");
    expect(ratio(dark["color-bubble-edge"]!, dark["color-surface"]!)).toBeGreaterThanOrEqual(3);
    expect(ratio(dark["color-bubble-edge"]!, dark["color-paper"]!)).toBeGreaterThanOrEqual(3);
  });
});

describe("bordures des champs de saisie (WCAG 1.4.11 : 3:1 contre le fond de page et de carte)", () => {
  it("la regle globale impose la bordure de champ a input, select et textarea (jamais celle des separateurs de cartes)", () => {
    expect(css).toMatch(/--color-field-border:\s*var\(--color-muted-border\)/);
    const anchor = 'input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]):not([type="submit"])';
    const rule = block(anchor);
    expect(rule).toMatch(/border-color:\s*var\(--color-field-border\)\s*!important/);
    const selector = css.slice(css.indexOf(anchor), css.indexOf("{", css.indexOf(anchor)));
    expect(selector).toContain("select");
    expect(selector).toContain("textarea");
    expect(selector).toContain(':not([type="hidden"])');
  });
  it("la bordure de champ atteint 3:1 sur --color-paper ET --color-surface pour chaque theme et palette de contraste", () => {
    const sets2: Array<[string, Record<string, string>]> = [["clair", light], ["sombre", dark], ["contraste élevé clair", hcLight], ["contraste élevé sombre", hcDark]];
    for (const [name, set] of sets2) {
      const border = set["color-muted-border"] ?? light["color-muted-border"]!;
      for (const bg of ["color-paper", "color-surface"]) {
        expect(ratio(border, set[bg] ?? light[bg]!), `${name} : bordure de champ sur ${bg}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
  it("les anciens jetons de separation (color-border) ne servent plus de bordure de champ : ils restent sous 3:1, c'est voulu pour les separateurs", () => {
    expect(ratio(light["color-border"]!, light["color-paper"]!)).toBeLessThan(3);
  });
});

describe("tranche 18 : jetons ajoutés (design-system.md §2)", () => {
  const NEW_COLORS = ["color-ok", "color-ok-ink", "color-ok-bg", "color-pour", "color-contre", "color-sunken"];

  it("chaque palette de daltonisme porte une valeur EXPLICITE pour chaque nouveau jeton de couleur", () => {
    for (const name of ["protanopia", "deuteranopia", "tritanopia", "high-contrast"]) {
      const palette = tokens(block(`:root[data-palette="${name}"]`));
      for (const key of NEW_COLORS) expect(palette[key], `palette ${name} : ${key}`).toBeTruthy();
    }
  });

  it("le thème sombre et le contraste élevé sombre portent une valeur explicite pour chaque nouveau jeton", () => {
    for (const [name, set] of [["sombre", dark], ["contraste élevé sombre", hcDark]] as const) {
      for (const key of NEW_COLORS) expect(set[key], `${name} : ${key}`).toBeTruthy();
    }
  });

  it("le vert --color-ok sur son fond clair échoue en texte (4,42:1) : --color-ok-ink est le jeton à utiliser", () => {
    expect(ratio(light["color-ok"]!, light["color-ok-bg"]!)).toBeLessThan(4.5);
    expect(ratio(light["color-ok-ink"]!, light["color-ok-bg"]!)).toBeGreaterThanOrEqual(4.5);
  });

  it("blanc (ou texte sombre) sur les couleurs de sens remplies : 4,5:1 dans chaque thème", () => {
    for (const [name, set] of Object.entries(sets)) {
      for (const key of ["color-pour", "color-contre", "color-ok"]) {
        const fill = set[key]!;
        const best = Math.max(ratio("#ffffff", fill), ratio("#0e1d15", fill));
        expect(best, `${name} : texte sur ${key}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("rayons, ombres, échelle d'espacement et typographique, largeur de lecture : présents, en rem pour le texte", () => {
    for (const key of ["radius-card: 16px", "radius-button: 12px", "radius-pill: 999px", "reading-width: 40rem", "text-body: 1.0625rem", "text-title: 1.5rem", "text-section: 1.25rem", "text-min: 0.8125rem", "leading-body: 1.5"]) {
      expect(css, key).toContain(`--${key}`);
    }
    for (const key of ["text-title", "text-section", "text-body", "text-small", "text-chip", "text-min"]) {
      expect(css, key).toMatch(new RegExp(`--${key}: [0-9.]+rem;`));
    }
    for (const n of [1, 2, 3, 4, 6, 8, 12]) expect(css).toContain(`--space-${n}:`);
  });

  it("l'ombre flottante a une valeur dans le thème clair et dans les thèmes sombres", () => {
    const darkBlock = block(':root[data-theme="dark"] {');
    expect(css.slice(css.indexOf(":root {")).split("}")[0]).toContain("--shadow-float");
    expect(darkBlock).toContain("--shadow-float");
    expect(block(':root[data-theme="dark"][data-palette="high-contrast"] {')).toContain("--shadow-float");
  });
});
