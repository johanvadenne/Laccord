import { describe, expect, it } from "vitest";
import { nextOffsetOf } from "../src/lib/notificationsPaging";

describe("pagination des notifications (web)", () => {
  it("« plus anciennes » seulement s'il en reste, d'apres le total de l'API", () => {
    expect(nextOffsetOf({ offset: 0, shown: 100, total: 100 })).toBeNull(); // exactement une page pleine : pas de page vide
    expect(nextOffsetOf({ offset: 0, shown: 100, total: 101 })).toBe(100);
    expect(nextOffsetOf({ offset: 100, shown: 100, total: 250 })).toBe(200);
    expect(nextOffsetOf({ offset: 200, shown: 50, total: 250 })).toBeNull();
    expect(nextOffsetOf({ offset: 0, shown: 3, total: 3 })).toBeNull();
  });
  it("sans total fiable, une page pleine suppose une suite", () => {
    expect(nextOffsetOf({ offset: 0, shown: 100, total: null })).toBe(100);
    expect(nextOffsetOf({ offset: 0, shown: 40, total: null })).toBeNull();
  });
});
