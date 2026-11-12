import { describe, expect, it } from "vitest";
import { displayAttributes, isPalette, isTheme } from "../src/lib/display";

describe("attributs d'affichage poses sur <html>", () => {
  it("valeurs par defaut : theme automatique, palette par defaut", () => {
    expect(displayAttributes(null)).toBe(' data-theme="auto" data-palette="default"');
    expect(displayAttributes({})).toBe(' data-theme="auto" data-palette="default"');
  });
  it("traduit chaque theme et chaque palette", () => {
    expect(displayAttributes({ theme: "SOMBRE", palette: "CONTRASTE_ELEVE" })).toBe(' data-theme="dark" data-palette="high-contrast"');
    expect(displayAttributes({ theme: "CLAIR", palette: "TRITANOPIE" })).toBe(' data-theme="light" data-palette="tritanopia"');
    expect(displayAttributes({ theme: "AUTO", palette: "PROTANOPIE" })).toBe(' data-theme="auto" data-palette="protanopia"');
    expect(displayAttributes({ palette: "DEUTERANOPIE" })).toContain('data-palette="deuteranopia"');
  });
  it("une valeur inconnue ou hostile retombe sur le defaut (aucune injection d'attribut)", () => {
    expect(displayAttributes({ theme: '"><script>', palette: "x" as never })).toBe(' data-theme="auto" data-palette="default"');
    expect(isTheme("NEON")).toBe(false);
    expect(isPalette("DEFAUT")).toBe(true);
  });
});
