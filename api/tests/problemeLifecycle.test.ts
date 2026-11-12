import { describe, expect, it } from "vitest";
import {
  computeProblemeClosureThreshold,
  decideAutoRetainedSolution,
  PROBLEME_CLOSURE_MIN_SUPPORT,
} from "../src/domain/problemeLifecycle";

describe("computeProblemeClosureThreshold — 50 % des intéressés, min. 5 (spec.md §Problème)", () => {
  it("uses the absolute minimum when 50% of interested members is lower", () => {
    expect(computeProblemeClosureThreshold(4)).toBe(PROBLEME_CLOSURE_MIN_SUPPORT);
    expect(computeProblemeClosureThreshold(0)).toBe(PROBLEME_CLOSURE_MIN_SUPPORT);
  });

  it("uses 50% (rounded up) once it exceeds the absolute minimum", () => {
    expect(computeProblemeClosureThreshold(20)).toBe(10);
    expect(computeProblemeClosureThreshold(21)).toBe(11); // ceil(10.5)
  });
});

describe("decideAutoRetainedSolution — clôture automatique 'Résolu' (évaluation paresseuse)", () => {
  const now = new Date("2026-01-01T00:00:00Z");
  const later = new Date("2026-01-02T00:00:00Z");

  it("returns null when no solution reaches the threshold", () => {
    const result = decideAutoRetainedSolution({
      interestedCount: 10,
      solutions: [{ id: "s1", supportCount: 4, createdAt: now }],
    });
    expect(result).toBeNull();
  });

  it("retains the solution reaching the threshold (min 5 support)", () => {
    const result = decideAutoRetainedSolution({
      interestedCount: 4, // 50% -> 2, but absolute min is 5
      solutions: [{ id: "s1", supportCount: 5, createdAt: now }],
    });
    expect(result).toBe("s1");
  });

  it("does not retain a solution below the absolute minimum even if it is 50% of a tiny interested group", () => {
    const result = decideAutoRetainedSolution({
      interestedCount: 2,
      solutions: [{ id: "s1", supportCount: 1, createdAt: now }],
    });
    expect(result).toBeNull();
  });

  it("picks the most supported eligible solution when several reach the threshold", () => {
    const result = decideAutoRetainedSolution({
      interestedCount: 10,
      solutions: [
        { id: "s1", supportCount: 5, createdAt: now },
        { id: "s2", supportCount: 7, createdAt: later },
      ],
    });
    expect(result).toBe("s2");
  });

  it("breaks a tie in support by the oldest solution (deterministic)", () => {
    const result = decideAutoRetainedSolution({
      interestedCount: 10,
      solutions: [
        { id: "newer", supportCount: 6, createdAt: later },
        { id: "older", supportCount: 6, createdAt: now },
      ],
    });
    expect(result).toBe("older");
  });

  it("handles zero solutions gracefully", () => {
    expect(decideAutoRetainedSolution({ interestedCount: 10, solutions: [] })).toBeNull();
  });
});
