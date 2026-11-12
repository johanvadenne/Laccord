import { describe, expect, it } from "vitest";
import { hasLineBreak, hasUnsafeTextChars } from "../src/domain/textSafety";
import { cleanQuestion, validateChoixOptions } from "../src/domain/pollValidation";
import { cleanDescription, cleanLieu, cleanMotif, cleanTitle } from "../src/domain/eventValidation";

describe("caractères de contrôle", () => {
  const bad = ["\u0000", "\u0007", "\u001b", "\u007f", "\u0085", "\u009f", "\u000b", "\u000c"];
  it.each(bad)("refuse %j partout", (c) => {
    expect(hasUnsafeTextChars(`a${c}b`)).toBe(true);
    expect(cleanTitle(`a${c}b`).ok).toBe(false);
    expect(cleanLieu(`a${c}b`).ok).toBe(false);
    expect(cleanDescription(`a${c}b`).ok).toBe(false);
    expect(cleanMotif(`a${c}b`, true).ok).toBe(false);
  });
  it("garde la tabulation et les sauts de ligne dans la description et le motif, pas dans le titre ni le lieu", () => {
    expect(cleanDescription("ligne 1\n\tligne 2\r\nligne 3").ok).toBe(true);
    expect(cleanMotif("a\nb", true).ok).toBe(true);
    expect(cleanTitle("a\tb").ok).toBe(false);
    expect(cleanLieu("a\tb").ok).toBe(false);
  });
  it("NEL est un saut de ligne interdit dans un titre", () => {
    expect(hasLineBreak("a\u0085b")).toBe(true);
  });
  it("accepte accents, emoji et texte normal", () => {
    expect(hasUnsafeTextChars("Fête à l'école ☕ 🎉")).toBe(false);
  });
});

describe("caractères bidirectionnels et invisibles (TEXTE-1)", () => {
  const invisible = ["​", "‌", "‍", "‎", "‏", "‪", "‫", "‬", "‭", "‮", "⁦", "⁧", "⁨", "⁩", "﻿"];
  it.each(invisible)("refuse %j dans un texte", (c) => {
    expect(hasUnsafeTextChars(`a${c}b`)).toBe(true);
    expect(cleanTitle(`a${c}b`).ok).toBe(false);
  });
  it("refuse un libellé de sondage fait uniquement de caractères invisibles ou d'espaces", () => {
    expect(cleanQuestion("​").ok).toBe(false);
    expect(cleanQuestion("      ").ok).toBe(false);
    expect(validateChoixOptions(["​", "B"]).ok).toBe(false);
    expect(validateChoixOptions(["A‮B", "C"]).ok).toBe(false);
    expect(cleanQuestion("Quel thème ?").ok).toBe(true);
  });
  it("accepte l'arabe, l'hébreu et les accents (écriture de droite à gauche sans caractère de contrôle)", () => {
    expect(hasUnsafeTextChars("مرحبا שלום Fête")).toBe(false);
  });
});
