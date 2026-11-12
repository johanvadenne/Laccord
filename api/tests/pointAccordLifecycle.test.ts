import { describe, expect, it } from "vitest";
import { isPointAccordEligible, minRatio, POINT_ACCORD_MIN_REACTIONS, POINT_ACCORD_RATIO } from "../src/domain/pointAccordLifecycle";

describe("isPointAccordEligible — R-640 (≥60% D'accord dans chaque camp, min. 5 réactions/camp)", () => {
  it("is not eligible when a camp has fewer than the minimum reactions, even at 100%", () => {
    const pour = { dAccord: 4, pasDAccord: 0 };
    const contre = { dAccord: 5, pasDAccord: 0 };
    expect(isPointAccordEligible(pour, contre)).toBe(false);
  });

  it("is not eligible when the ratio is below 60% in one camp", () => {
    const pour = { dAccord: 3, pasDAccord: 3 }; // 50%
    const contre = { dAccord: 5, pasDAccord: 0 }; // 100%
    expect(isPointAccordEligible(pour, contre)).toBe(false);
  });

  it("is eligible when both camps reach 60% with at least 5 reactions", () => {
    const pour = { dAccord: 3, pasDAccord: 2 }; // 60%, 5 reactions
    const contre = { dAccord: 4, pasDAccord: 1 }; // 80%, 5 reactions
    expect(isPointAccordEligible(pour, contre)).toBe(true);
  });

  it("is not eligible when a camp has zero reactions", () => {
    const pour = { dAccord: 0, pasDAccord: 0 };
    const contre = { dAccord: 5, pasDAccord: 0 };
    expect(isPointAccordEligible(pour, contre)).toBe(false);
  });

  it("exposes the exact thresholds used", () => {
    expect(POINT_ACCORD_RATIO).toBe(0.6);
    expect(POINT_ACCORD_MIN_REACTIONS).toBe(5);
  });
});

describe("minRatio — tri des points d'accord (R-641, les plus consensuels en premier)", () => {
  it("returns the smaller of the two camp ratios", () => {
    const pour = { dAccord: 4, pasDAccord: 1 }; // 80%
    const contre = { dAccord: 3, pasDAccord: 2 }; // 60%
    expect(minRatio(pour, contre)).toBeCloseTo(0.6);
  });

  it("returns 0 for an empty camp (defensive default)", () => {
    const pour = { dAccord: 0, pasDAccord: 0 };
    const contre = { dAccord: 5, pasDAccord: 0 };
    expect(minRatio(pour, contre)).toBe(0);
  });
});
