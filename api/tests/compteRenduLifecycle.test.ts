import { describe, expect, it } from "vitest";
import {
  computeRelectureDeadline,
  computeVoteFinalDeadline,
  isProtectedSection,
  PROTECTED_SECTION_KEYS,
} from "../src/domain/compteRenduLifecycle";

describe("computeRelectureDeadline (R-40/R-250, 48h)", () => {
  it("adds 48h to the closure date", () => {
    const closedAt = new Date("2026-01-10T10:00:00Z");
    const deadline = computeRelectureDeadline(closedAt);
    expect(deadline.toISOString()).toBe("2026-01-12T10:00:00.000Z");
  });
});

describe("computeVoteFinalDeadline (7 jours après approbation)", () => {
  it("adds 7 days to the approval date", () => {
    const approvedAt = new Date("2026-01-10T10:00:00Z");
    const deadline = computeVoteFinalDeadline(approvedAt);
    expect(deadline.toISOString()).toBe("2026-01-17T10:00:00.000Z");
  });
});

describe("isProtectedSection (R-92/R-830)", () => {
  it("protects the vote d'intérêt result, participation, disagreements and minority positions", () => {
    for (const key of PROTECTED_SECTION_KEYS) {
      expect(isProtectedSection(key)).toBe(true);
    }
  });

  it("protects the 'faits verrouillés' sections too (points d'accord, réponses, solutions, options retenues)", () => {
    expect(isProtectedSection("pointsAccord")).toBe(true);
    expect(isProtectedSection("questionsReponses")).toBe(true);
    expect(isProtectedSection("problemesSolutions")).toBe(true);
    expect(isProtectedSection("choixTranches")).toBe(true);
  });

  it("does not protect narrative sections an administrator may legitimately nuance", () => {
    expect(isProtectedSection("leSujet")).toBe(false);
    expect(isProtectedSection("argumentsPour")).toBe(false);
    expect(isProtectedSection("argumentsContre")).toBe(false);
    expect(isProtectedSection("propositionVote")).toBe(false);
  });
});
