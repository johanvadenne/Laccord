import { describe, expect, it } from "vitest";
import { computeSteps, createCreatorStepsService, type CreatorStepFacts } from "../src/domain/creatorStepsService";
import { MemoryAuthRepo } from "./support/memoryAuthRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";

const NOW = new Date("2026-10-26T10:00:00Z");
const none: CreatorStepFacts = { invitations: 0, activeMembers: 1, projects: 0, announcements: 0, parameterChanges: 0 };

async function setup(facts: CreatorStepFacts = none) {
  const groupRepo = new MemoryGroupRepo();
  const authRepo = new MemoryAuthRepo();
  let current = facts;
  const service = createCreatorStepsService({ groupRepo, repo: { facts: async () => current } });
  const admin = await authRepo.createUser({ email: "a@example.test", name: "A" });
  const member = await authRepo.createUser({ email: "m@example.test", name: "M" });
  const group = await groupRepo.createGroup({ name: "G" });
  await groupRepo.createMembership({ userId: admin.id, groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: member.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  return { service, groupRepo, admin, member, group, set: (f: CreatorStepFacts) => (current = f) };
}

describe("etapes du createur (R-1725)", () => {
  it("cases cochees automatiquement selon les faits", () => {
    const steps = computeSteps({ invitations: 1, activeMembers: 1, projects: 0, announcements: 2, parameterChanges: 0 }, "g1");
    expect(steps.map((s) => [s.key, s.done])).toEqual([["INVITER", true], ["PROJET", false], ["ANNONCE", true], ["REGLAGES", false]]);
    expect(computeSteps({ ...none, activeMembers: 2 }, "g1")[0]?.done).toBe(true);
  });
  it("visible des administrateurs seulement ; 403 pour un membre ordinaire", async () => {
    const { service, admin, member, group } = await setup();
    const r = await service.get({ groupId: group.id, requestingUserId: admin.id, now: NOW });
    expect(r.ok && r.value.visible).toBe(true);
    const denied = await service.get({ groupId: group.id, requestingUserId: member.id, now: NOW });
    expect(denied.ok).toBe(false);
    expect((await service.close({ groupId: group.id, requestingUserId: member.id, now: NOW })).ok).toBe(false);
  });
  it("disparait quand tout est fait", async () => {
    const { service, admin, group, set } = await setup();
    set({ invitations: 1, activeMembers: 3, projects: 1, announcements: 1, parameterChanges: 1 });
    const r = await service.get({ groupId: group.id, requestingUserId: admin.id, now: NOW });
    expect(r.ok && r.value.visible).toBe(false);
  });
  it("disparait quand un administrateur la ferme, et reste fermee", async () => {
    const { service, admin, group } = await setup();
    expect((await service.close({ groupId: group.id, requestingUserId: admin.id, now: NOW })).ok).toBe(true);
    const r = await service.get({ groupId: group.id, requestingUserId: admin.id, now: NOW });
    expect(r.ok && r.value).toEqual({ visible: false, steps: [] });
  });
});
