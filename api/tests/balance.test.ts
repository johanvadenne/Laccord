import { describe, expect, it } from "vitest";
import { computeBalanceSides } from "../src/domain/balance";

describe("computeBalanceSides — logique partagée Argument (Pour/Contre) et Choix (Avantage/Inconvénient)", () => {
  it("caps both sides to the same preview count when both sides are non-empty", () => {
    const { left, right } = computeBalanceSides([1, 2, 3, 4, 5], [1, 2], 3);
    expect(left.shown).toEqual([1, 2]);
    expect(left.remainingCount).toBe(3);
    expect(left.totalCount).toBe(5);
    expect(right.shown).toEqual([1, 2]);
    expect(right.remainingCount).toBe(0);
    expect(right.totalCount).toBe(2);
  });

  it("does not hide the non-empty side when the other side has zero elements (regression guard)", () => {
    const { left, right } = computeBalanceSides([1, 2, 3, 4], [], 3);
    expect(left.shown).toEqual([1, 2, 3]);
    expect(left.remainingCount).toBe(1);
    expect(right.shown).toEqual([]);
    expect(right.totalCount).toBe(0);
  });

  it("handles both sides empty without throwing", () => {
    const { left, right } = computeBalanceSides([], [], 3);
    expect(left).toEqual({ shown: [], remainingCount: 0, totalCount: 0 });
    expect(right).toEqual({ shown: [], remainingCount: 0, totalCount: 0 });
  });

  it("never shows more than previewCap even if both sides are large and equal", () => {
    const { left, right } = computeBalanceSides([1, 2, 3, 4, 5], [1, 2, 3, 4, 5], 3);
    expect(left.shown.length).toBe(3);
    expect(right.shown.length).toBe(3);
    expect(left.remainingCount).toBe(2);
    expect(right.remainingCount).toBe(2);
  });
});
