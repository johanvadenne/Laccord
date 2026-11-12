import { describe, expect, it } from "vitest";
import { createHomeInvalidator } from "../src/domain/homeInvalidation";
import { MemoryAuthRepo } from "./support/memoryAuthRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryRealtime } from "./support/memoryRealtime";

async function setup() {
  const groupRepo = new MemoryGroupRepo();
  const authRepo = new MemoryAuthRepo();
  const realtime = new MemoryRealtime();
  const admin = await authRepo.createUser({ email: "a@example.com", name: "A" });
  const member = await authRepo.createUser({ email: "m@example.com", name: "M" });
  const pending = await authRepo.createUser({ email: "p@example.com", name: "P" });
  const left = await authRepo.createUser({ email: "l@example.com", name: "L" });
  const outsider = await authRepo.createUser({ email: "o@example.com", name: "O" });
  const { group } = await groupRepo.createGroupWithAdminMembership({ name: "G", type: "village", adminUserId: admin.id });
  await groupRepo.createMembership({ userId: member.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: pending.id, groupId: group.id, role: "MEMBRE", status: "EN_ATTENTE" });
  await groupRepo.createMembership({ userId: left.id, groupId: group.id, role: "MEMBRE", status: "PARTI" });
  const invalidator = createHomeInvalidator({ groupRepo, realtime });
  return { invalidator, realtime, group, admin, member, pending, left, outsider };
}

describe("homeInvalidator", () => {
  it("cible uniquement les membres actifs du groupe", async () => {
    const { invalidator, realtime, group, admin, member } = await setup();
    await invalidator.invalidate({ groupId: group.id });
    expect(realtime.published).toHaveLength(1);
    const event = realtime.published[0]!;
    expect(event.kind).toBe("home");
    expect([...event.targetUserIds].sort()).toEqual([admin.id, member.id].sort());
    expect(event.payload).toEqual({ groupId: group.id });
  });

  it("peut se limiter aux administrateurs", async () => {
    const { invalidator, realtime, group, admin } = await setup();
    await invalidator.invalidate({ groupId: group.id, audience: "ADMINS" });
    expect(realtime.published[0]?.targetUserIds).toEqual([admin.id]);
  });

  it("peut se limiter a des utilisateurs precis, sans jamais viser un non-membre", async () => {
    const { invalidator, realtime, group, member, outsider, pending } = await setup();
    await invalidator.invalidate({ groupId: group.id, onlyUserIds: [member.id, outsider.id, pending.id] });
    expect(realtime.published[0]?.targetUserIds).toEqual([member.id]);
  });

  it("n'emet rien quand personne n'est concerne et n'echoue jamais", async () => {
    const { invalidator, realtime, outsider } = await setup();
    await invalidator.invalidate({ groupId: "inconnu", onlyUserIds: [outsider.id] });
    expect(realtime.published).toHaveLength(0);
    const failing = createHomeInvalidator({
      groupRepo: { listMembershipsForGroup: async () => { throw new Error("boom"); } } as never,
      realtime,
    });
    await expect(failing.invalidate({ groupId: "x" })).resolves.toBeUndefined();
  });
});
