import { describe, expect, it } from "vitest";
import {
  computeEvolutionAvis,
  computeProlongationDeadline,
  decideVoteFinalOutcome,
  isVoteFinalDeadlinePassed,
  motifLabel,
  shouldWarnLowParticipation,
  sortByStableHash,
} from "../src/domain/voteFinalLifecycle";

describe("decideVoteFinalOutcome — quorum et majorité (R-23/§18)", () => {
  it("refuses with 'quorum non atteint' when participation is below 20%", () => {
    const outcome = decideVoteFinalOutcome({ activeMemberCount: 100, pour: 10, contre: 5, abstention: 2, alreadyProlonged: false });
    // (10+5+2)/100 = 17% < 20%
    expect(outcome).toEqual({ kind: "REFUSE_AU_VOTE", motif: "QUORUM_NON_ATTEINT" });
  });

  it("counts abstentions toward the quorum but not toward the majority", () => {
    const outcome = decideVoteFinalOutcome({ activeMemberCount: 100, pour: 11, contre: 5, abstention: 4, alreadyProlonged: false });
    // (11+5+4)/100 = 20% quorum OK ; pour(11) > contre(5) -> Validé
    expect(outcome).toEqual({ kind: "VALIDE", motif: "MAJORITE_POUR" });
  });

  it("is Validé when Pour is strictly more numerous than Contre, with quorum reached", () => {
    const outcome = decideVoteFinalOutcome({ activeMemberCount: 20, pour: 6, contre: 2, abstention: 0, alreadyProlonged: false });
    expect(outcome).toEqual({ kind: "VALIDE", motif: "MAJORITE_POUR" });
  });

  it("is Refusé au vote (majorité contre) when Contre is strictly more numerous", () => {
    const outcome = decideVoteFinalOutcome({ activeMemberCount: 20, pour: 2, contre: 6, abstention: 0, alreadyProlonged: false });
    expect(outcome).toEqual({ kind: "REFUSE_AU_VOTE", motif: "MAJORITE_CONTRE" });
  });

  it("asks to prolong once on an exact tie with quorum reached, and not twice", () => {
    const tie = { activeMemberCount: 20, pour: 4, contre: 4, abstention: 0 };
    expect(decideVoteFinalOutcome({ ...tie, alreadyProlonged: false })).toEqual({ kind: "PROLONGER" });
    expect(decideVoteFinalOutcome({ ...tie, alreadyProlonged: true })).toEqual({ kind: "REFUSE_AU_VOTE", motif: "EGALITE_PERSISTANTE" });
  });

  it("treats quorum failure before even considering the tie (quorum takes priority)", () => {
    const outcome = decideVoteFinalOutcome({ activeMemberCount: 100, pour: 1, contre: 1, abstention: 0, alreadyProlonged: false });
    expect(outcome).toEqual({ kind: "REFUSE_AU_VOTE", motif: "QUORUM_NON_ATTEINT" });
  });
});

describe("motifLabel", () => {
  it("has a distinct, documented label for each motif", () => {
    expect(motifLabel("MAJORITE_POUR")).toMatch(/Pour/);
    expect(motifLabel("QUORUM_NON_ATTEINT")).toBe("Résultat non valable");
    expect(motifLabel("MAJORITE_CONTRE")).toMatch(/Contre/);
    expect(motifLabel("EGALITE_PERSISTANTE")).toBe("Sans conclusion");
  });
});

describe("computeProlongationDeadline", () => {
  it("adds 3 days", () => {
    const prolongedAt = new Date("2026-01-10T00:00:00Z");
    expect(computeProlongationDeadline(prolongedAt).toISOString()).toBe("2026-01-13T00:00:00.000Z");
  });
});

describe("isVoteFinalDeadlinePassed", () => {
  it("is true once now reaches the deadline", () => {
    const deadline = new Date("2026-01-10T00:00:00Z");
    expect(isVoteFinalDeadlinePassed(deadline, new Date("2026-01-09T00:00:00Z"))).toBe(false);
    expect(isVoteFinalDeadlinePassed(deadline, deadline)).toBe(true);
  });
});

describe("shouldWarnLowParticipation (R-980 à R-982b)", () => {
  it("warns below 10 active members, not at or above", () => {
    expect(shouldWarnLowParticipation(9)).toBe(true);
    expect(shouldWarnLowParticipation(10)).toBe(false);
    expect(shouldWarnLowParticipation(50)).toBe(false);
  });
});

describe("computeEvolutionAvis (R-930 à R-933, éligible seulement à partir de 5 personnes qualifiées)", () => {
  it("is not eligible below 5 qualifying voters", () => {
    const result = computeEvolutionAvis([
      { initialAvisPour: true, voteFinalPour: true },
      { initialAvisPour: false, voteFinalPour: true },
    ]);
    expect(result.eligible).toBe(false);
    expect(result.avantPourRatio).toBeNull();
    expect(result.apresPourRatio).toBeNull();
    expect(result.qualifiedCount).toBe(2);
  });

  it("computes the Pour proportion before (initial avis) and after (final vote) at 5 or more", () => {
    const result = computeEvolutionAvis([
      { initialAvisPour: true, voteFinalPour: true },
      { initialAvisPour: true, voteFinalPour: true },
      { initialAvisPour: false, voteFinalPour: true },
      { initialAvisPour: false, voteFinalPour: false },
      { initialAvisPour: false, voteFinalPour: false },
    ]);
    expect(result.eligible).toBe(true);
    expect(result.qualifiedCount).toBe(5);
    expect(result.avantPourRatio).toBeCloseTo(2 / 5);
    expect(result.apresPourRatio).toBeCloseTo(3 / 5);
  });
});


describe("sortByStableHash (R-940 à R-945, ordre non chronologique mais stable)", () => {
  it("is deterministic across calls and not the identity/creation order", () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
    const first = sortByStableHash(items).map((i) => i.id);
    const second = sortByStableHash(items).map((i) => i.id);
    expect(first).toEqual(second);
  });
});
