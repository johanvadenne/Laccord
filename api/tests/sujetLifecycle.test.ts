import { describe, expect, it } from "vitest";
import {
  VOTE_INTERET_PARTICIPATION_THRESHOLD,
  computeDebatDeadline,
  computeVoteInteretDeadline,
  decideVoteInteretOutcome,
  isVoteInteretDeadlinePassed,
} from "../src/domain/sujetLifecycle";

describe("computeVoteInteretDeadline — R-18/§18 (durée par défaut 7 jours)", () => {
  it("adds exactly 7 days to the opening date", () => {
    const now = new Date("2026-01-01T10:00:00Z");
    const deadline = computeVoteInteretDeadline(now);
    expect(deadline.toISOString()).toBe("2026-01-08T10:00:00.000Z");
  });
});

describe("computeDebatDeadline — durée max 21 jours (affichage seulement, R-23 de spec.md)", () => {
  it("adds exactly 21 days to the opening date", () => {
    const now = new Date("2026-01-01T10:00:00Z");
    const deadline = computeDebatDeadline(now);
    expect(deadline.toISOString()).toBe("2026-01-22T10:00:00.000Z");
  });
});

describe("isVoteInteretDeadlinePassed", () => {
  it("is false strictly before the deadline", () => {
    const deadline = new Date("2026-01-08T10:00:00Z");
    expect(isVoteInteretDeadlinePassed(deadline, new Date(deadline.getTime() - 1))).toBe(false);
  });

  it("is true at or after the deadline", () => {
    const deadline = new Date("2026-01-08T10:00:00Z");
    expect(isVoteInteretDeadlinePassed(deadline, deadline)).toBe(true);
    expect(isVoteInteretDeadlinePassed(deadline, new Date(deadline.getTime() + 1))).toBe(true);
  });
});

describe("decideVoteInteretOutcome — seuil 10% de participation + majorité de Oui", () => {
  it("R-18: moves to DEBAT when participation >= 10% and Oui is strictly in the majority", () => {
    // 10 membres actifs, 1 votant (10% exactement), Oui.
    const outcome = decideVoteInteretOutcome({ activeMemberCount: 10, ouiCount: 1, nonCount: 0 });
    expect(outcome).toBe("DEBAT");
  });

  it("falls back to PAS_RETENU when participation is below 10%", () => {
    // 100 membres, 9 votants (9%) : participation insuffisante malgré une majorité de Oui.
    const outcome = decideVoteInteretOutcome({ activeMemberCount: 100, ouiCount: 9, nonCount: 0 });
    expect(outcome).toBe("PAS_RETENU");
  });

  it("falls back to PAS_RETENU when Non is in the majority despite enough participation", () => {
    const outcome = decideVoteInteretOutcome({ activeMemberCount: 10, ouiCount: 2, nonCount: 3 });
    expect(outcome).toBe("PAS_RETENU");
  });

  it("falls back to PAS_RETENU on a tie between Oui and Non (Oui must be strictly majoritaire)", () => {
    const outcome = decideVoteInteretOutcome({ activeMemberCount: 10, ouiCount: 2, nonCount: 2 });
    expect(outcome).toBe("PAS_RETENU");
  });

  it("falls back to PAS_RETENU when there are no active members (avoids division by zero)", () => {
    const outcome = decideVoteInteretOutcome({ activeMemberCount: 0, ouiCount: 0, nonCount: 0 });
    expect(outcome).toBe("PAS_RETENU");
  });

  it("exposes the 10% threshold constant used by the decision", () => {
    expect(VOTE_INTERET_PARTICIPATION_THRESHOLD).toBe(0.1);
  });
});
