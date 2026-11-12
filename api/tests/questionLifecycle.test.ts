import { describe, expect, it } from "vitest";
import {
  QUESTION_CLOSURE_MIN_SUPPORT,
  QUESTION_CLOSURE_SUPPORT_RATIO,
  QUESTION_INACTIVITY_DELAY_MS,
  computeQuestionClosureThreshold,
  decideAutoRetainedResponse,
  isInactiveSince,
} from "../src/domain/questionLifecycle";

describe("computeQuestionClosureThreshold — 50% des intéressés, minimum absolu 3", () => {
  it("uses the absolute minimum of 3 when 50% of interested people is lower", () => {
    expect(computeQuestionClosureThreshold(2)).toBe(3);
    expect(computeQuestionClosureThreshold(4)).toBe(3);
  });

  it("uses 50% (rounded up) once it exceeds the absolute minimum", () => {
    expect(computeQuestionClosureThreshold(10)).toBe(5);
    expect(computeQuestionClosureThreshold(11)).toBe(6); // ceil(5.5)
  });

  it("exposes the constants used by the decision", () => {
    expect(QUESTION_CLOSURE_SUPPORT_RATIO).toBe(0.5);
    expect(QUESTION_CLOSURE_MIN_SUPPORT).toBe(3);
  });
});

describe("decideAutoRetainedResponse — R-727/clôture par seuil (spec.md §Question)", () => {
  it("returns null when no response reaches the threshold", () => {
    const result = decideAutoRetainedResponse({
      interestedCount: 10,
      responses: [{ id: "r1", supportCount: 2, createdAt: new Date("2026-01-01") }],
    });
    expect(result).toBeNull();
  });

  it("returns the response id once it reaches the threshold (min 3 absolute)", () => {
    const result = decideAutoRetainedResponse({
      interestedCount: 4, // threshold = max(3, ceil(2)) = 3
      responses: [{ id: "r1", supportCount: 3, createdAt: new Date("2026-01-01") }],
    });
    expect(result).toBe("r1");
  });

  it("picks the most supported response when several reach the threshold", () => {
    const result = decideAutoRetainedResponse({
      interestedCount: 10, // threshold = 5
      responses: [
        { id: "r1", supportCount: 5, createdAt: new Date("2026-01-02") },
        { id: "r2", supportCount: 7, createdAt: new Date("2026-01-03") },
      ],
    });
    expect(result).toBe("r2");
  });

  it("breaks ties by the earliest response", () => {
    const result = decideAutoRetainedResponse({
      interestedCount: 10, // threshold = 5
      responses: [
        { id: "later", supportCount: 5, createdAt: new Date("2026-01-05") },
        { id: "earlier", supportCount: 5, createdAt: new Date("2026-01-01") },
      ],
    });
    expect(result).toBe("earlier");
  });

  it("never closes with fewer than 3 supports even if 50% of a tiny interested group is reached", () => {
    const result = decideAutoRetainedResponse({
      interestedCount: 2, // 50% = 1, but absolute minimum is 3
      responses: [{ id: "r1", supportCount: 2, createdAt: new Date("2026-01-01") }],
    });
    expect(result).toBeNull();
  });
});

describe("isInactiveSince — R-780/781 (délai d'inactivité par défaut 7 jours)", () => {
  it("exposes the default delay constant (7 days)", () => {
    expect(QUESTION_INACTIVITY_DELAY_MS).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it("is false before the delay has elapsed", () => {
    const lastActivityAt = new Date("2026-01-01T00:00:00Z");
    const now = new Date(lastActivityAt.getTime() + QUESTION_INACTIVITY_DELAY_MS - 1);
    expect(isInactiveSince(lastActivityAt, now)).toBe(false);
  });

  it("is true once the delay has elapsed", () => {
    const lastActivityAt = new Date("2026-01-01T00:00:00Z");
    const now = new Date(lastActivityAt.getTime() + QUESTION_INACTIVITY_DELAY_MS);
    expect(isInactiveSince(lastActivityAt, now)).toBe(true);
  });
});
