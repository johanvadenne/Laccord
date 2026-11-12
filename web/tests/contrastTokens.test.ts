import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** Garde statique des contrastes (WCAG 1.4.3) : la couleur d'avertissement sert aussi de TEXTE (evaluation 002 : 4,21:1 avant correction). */
const css = readFileSync(path.resolve(__dirname, "../src/app.css"), "utf8");
const token = (name: string) => new RegExp(`--${name}: *(#[0-9a-fA-F]{6})`).exec(css)?.[1] ?? "";
function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
const ratio = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

describe("contrastes des jetons de couleur", () => {
  it("l'avertissement atteint 4,5:1 en texte sur son fond, le papier et le blanc", () => {
    const warn = token("color-warning-border");
    expect(warn).not.toBe("");
    for (const bg of [token("color-warning-bg"), token("color-paper"), token("color-surface")]) expect(ratio(warn, bg), bg).toBeGreaterThanOrEqual(4.5);
  });
  it("encre, encre douce, accent et erreur : 4,5:1 sur le papier et le blanc", () => {
    for (const fg of ["color-ink", "color-ink-soft", "color-accent", "color-error"]) {
      for (const bg of ["color-paper", "color-surface"]) expect(ratio(token(fg), token(bg)), `${fg} sur ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("texte blanc sur accent et sur erreur (boutons) : 4,5:1", () => {
    expect(ratio(token("color-accent-contrast"), token("color-accent"))).toBeGreaterThanOrEqual(4.5);
    expect(ratio("#ffffff", token("color-error"))).toBeGreaterThanOrEqual(4.5);
  });
});
