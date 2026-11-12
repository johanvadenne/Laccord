import { describe, expect, it } from "vitest";
import {
  computeChoixVoteDeadline,
  decideApprobationOutcome,
  decideSimpleOutcome,
  isVoteDeadlinePassed,
  isVoteStartDue,
  tallyApprobationVotes,
  tallySimpleVotes,
  voteKindForOptionCount,
} from "../src/domain/choixLifecycle";

describe("échéances (lazy transition, même mécanique que sujetLifecycle)", () => {
  it("isVoteStartDue is true once now reaches the planned date", () => {
    const debut = new Date("2026-01-10T00:00:00Z");
    expect(isVoteStartDue(debut, new Date("2026-01-09T00:00:00Z"))).toBe(false);
    expect(isVoteStartDue(debut, debut)).toBe(true);
    expect(isVoteStartDue(debut, new Date("2026-01-11T00:00:00Z"))).toBe(true);
  });

  it("computeChoixVoteDeadline adds the default duration", () => {
    const openedAt = new Date("2026-01-10T00:00:00Z");
    const deadline = computeChoixVoteDeadline(openedAt);
    expect(isVoteDeadlinePassed(deadline, new Date("2026-01-16T00:00:00Z"))).toBe(false);
    expect(isVoteDeadlinePassed(deadline, new Date("2026-01-17T00:00:01Z"))).toBe(true);
  });
});

describe("voteKindForOptionCount", () => {
  it("is SIMPLE for exactly 2 options", () => {
    expect(voteKindForOptionCount(2)).toBe("SIMPLE");
  });

  it("is APPROBATION for 3 or 4 options", () => {
    expect(voteKindForOptionCount(3)).toBe("APPROBATION");
    expect(voteKindForOptionCount(4)).toBe("APPROBATION");
  });
});

describe("tallySimpleVotes / decideSimpleOutcome — vote simple 2 options (R-756b/c, R-760, R-761)", () => {
  const optionIds = ["lac", "ecole"];

  it("counts votes per option, lesDeuxConvient and aucuneConvient separately", () => {
    const tally = tallySimpleVotes(optionIds, [
      { optionId: "lac", lesDeuxConvient: false, aucuneConvient: false },
      { optionId: "lac", lesDeuxConvient: false, aucuneConvient: false },
      { optionId: "ecole", lesDeuxConvient: false, aucuneConvient: false },
      { optionId: null, lesDeuxConvient: true, aucuneConvient: false },
      { optionId: null, lesDeuxConvient: false, aucuneConvient: true },
    ]);
    expect(tally.perOption).toEqual({ lac: 2, ecole: 1 });
    expect(tally.lesDeuxConvient).toBe(1);
    expect(tally.aucuneConvient).toBe(1);
  });

  it("'Les deux conviennent' does not count toward any option (R-760)", () => {
    const tally = tallySimpleVotes(optionIds, [
      { optionId: "lac", lesDeuxConvient: false, aucuneConvient: false },
      { optionId: null, lesDeuxConvient: true, aucuneConvient: false },
      { optionId: null, lesDeuxConvient: true, aucuneConvient: false },
    ]);
    const outcome = decideSimpleOutcome(tally);
    expect(outcome).toEqual({ kind: "OPTION_RETENUE", optionId: "lac" });
  });

  it("retains the option with the most votes", () => {
    const tally = tallySimpleVotes(optionIds, [
      { optionId: "lac", lesDeuxConvient: false, aucuneConvient: false },
      { optionId: "lac", lesDeuxConvient: false, aucuneConvient: false },
      { optionId: "ecole", lesDeuxConvient: false, aucuneConvient: false },
    ]);
    expect(decideSimpleOutcome(tally)).toEqual({ kind: "OPTION_RETENUE", optionId: "lac" });
  });

  it("is Non déterminé on a tie between the two options (R-761)", () => {
    const tally = tallySimpleVotes(optionIds, [
      { optionId: "lac", lesDeuxConvient: false, aucuneConvient: false },
      { optionId: "ecole", lesDeuxConvient: false, aucuneConvient: false },
    ]);
    expect(decideSimpleOutcome(tally)).toEqual({ kind: "NON_DETERMINE" });
  });

  it("is Non déterminé when no option received any vote", () => {
    const tally = tallySimpleVotes(optionIds, [
      { optionId: null, lesDeuxConvient: false, aucuneConvient: true },
      { optionId: null, lesDeuxConvient: true, aucuneConvient: false },
    ]);
    expect(decideSimpleOutcome(tally)).toEqual({ kind: "NON_DETERMINE" });
  });
});

describe("tallyApprobationVotes / decideApprobationOutcome — vote par approbation 3-4 options (R-756b/c)", () => {
  const optionIds = ["lac", "ecole", "mairie"];

  it("counts each checked option once per voter who checked it", () => {
    const tally = tallyApprobationVotes(optionIds, [
      { optionIds: ["lac", "ecole"], aucuneConvient: false },
      { optionIds: ["lac"], aucuneConvient: false },
      { optionIds: [], aucuneConvient: true },
    ]);
    expect(tally.perOption).toEqual({ lac: 2, ecole: 1, mairie: 0 });
    expect(tally.aucuneConvient).toBe(1);
  });

  it("checking multiple options counts for each of them (R-756c)", () => {
    const tally = tallyApprobationVotes(optionIds, [
      { optionIds: ["lac", "ecole", "mairie"], aucuneConvient: false },
    ]);
    expect(tally.perOption).toEqual({ lac: 1, ecole: 1, mairie: 1 });
  });

  it("retains the option(s) with the most approvals", () => {
    const tally = tallyApprobationVotes(optionIds, [
      { optionIds: ["lac"], aucuneConvient: false },
      { optionIds: ["lac"], aucuneConvient: false },
      { optionIds: ["ecole"], aucuneConvient: false },
    ]);
    expect(decideApprobationOutcome(tally)).toEqual({ kind: "OPTION_RETENUE", optionId: "lac" });
  });

  it("is Non déterminé on a tie between two options", () => {
    const tally = tallyApprobationVotes(optionIds, [
      { optionIds: ["lac"], aucuneConvient: false },
      { optionIds: ["ecole"], aucuneConvient: false },
    ]);
    expect(decideApprobationOutcome(tally)).toEqual({ kind: "NON_DETERMINE" });
  });

  it("is Non déterminé when nobody approved any option", () => {
    const tally = tallyApprobationVotes(optionIds, [{ optionIds: [], aucuneConvient: true }]);
    expect(decideApprobationOutcome(tally)).toEqual({ kind: "NON_DETERMINE" });
  });
});
