import { describe, expect, it } from "vitest";
import { createGroupService } from "../src/domain/groupService";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";

describe("R-02 — unicité (userId, groupId)", () => {
  it("the repository refuses a second membership for the same user and group", async () => {
    const repo = new MemoryGroupRepo();
    const group = await repo.createGroup({ name: "Village" });
    await repo.createMembership({ userId: "u1", groupId: group.id, role: "MEMBRE", status: "EN_ATTENTE" });

    await expect(
      repo.createMembership({ userId: "u1", groupId: group.id, role: "MEMBRE", status: "EN_ATTENTE" }),
    ).rejects.toThrow(/UNIQUE_CONSTRAINT/);
  });

  it("joinViaInvitation does not create a duplicate membership for a user who already requested to join", async () => {
    const repo = new MemoryGroupRepo();
    const service = createGroupService({ repo });
    const created = await service.createGroup({ userId: "admin1", name: "Village" });
    if (!created.ok) throw new Error("setup failed");
    const invitation = await service.createInvitation({
      groupId: created.value.group.id,
      requestingUserId: "admin1",
      now: new Date(),
    });
    if (!invitation.ok) throw new Error("setup failed");

    const first = await service.joinViaInvitation({
      token: invitation.value.token,
      userId: "member1",
      now: new Date(),
    });
    const second = await service.joinViaInvitation({
      token: invitation.value.token,
      userId: "member1",
      now: new Date(),
    });

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (first.ok && second.ok) {
      expect(second.value.id).toBe(first.value.id);
    }
    expect(repo.memberships.filter((m) => m.userId === "member1")).toHaveLength(1);
  });

  it("race: two concurrent joinViaInvitation calls for the same user still yield a single membership", async () => {
    const repo = new MemoryGroupRepo();
    const service = createGroupService({ repo });
    const created = await service.createGroup({ userId: "admin1", name: "Village" });
    if (!created.ok) throw new Error("setup failed");
    const invitation = await service.createInvitation({
      groupId: created.value.group.id,
      requestingUserId: "admin1",
      now: new Date(),
    });
    if (!invitation.ok) throw new Error("setup failed");

    const [first, second] = await Promise.all([
      service.joinViaInvitation({ token: invitation.value.token, userId: "member1", now: new Date() }),
      service.joinViaInvitation({ token: invitation.value.token, userId: "member1", now: new Date() }),
    ]);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (first.ok && second.ok) {
      expect(second.value.id).toBe(first.value.id);
    }
    expect(repo.memberships.filter((m) => m.userId === "member1")).toHaveLength(1);
  });
});

describe("Transitions de statut de membership", () => {
  it("goes from En attente to Actif only through validation", async () => {
    const repo = new MemoryGroupRepo();
    const group = await repo.createGroup({ name: "Village" });
    const membership = await repo.createMembership({
      userId: "u1",
      groupId: group.id,
      role: "MEMBRE",
      status: "EN_ATTENTE",
    });

    expect(membership.status).toBe("EN_ATTENTE");
    const updated = await repo.updateMembershipStatus(membership.id, "ACTIF");
    expect(updated.status).toBe("ACTIF");
  });

  it("R-01: only an Actif member is eligible to vote/contribute (status check helper)", async () => {
    const repo = new MemoryGroupRepo();
    const group = await repo.createGroup({ name: "Village" });
    const pending = await repo.createMembership({
      userId: "u1",
      groupId: group.id,
      role: "MEMBRE",
      status: "EN_ATTENTE",
    });
    const active = await repo.createMembership({
      userId: "u2",
      groupId: group.id,
      role: "MEMBRE",
      status: "ACTIF",
    });

    const { canContribute } = await import("../src/domain/groupService");
    expect(canContribute(pending)).toBe(false);
    expect(canContribute(active)).toBe(true);
  });

  it("supports the full status lifecycle Invité → En attente → Actif → Suspendu/Parti", async () => {
    const repo = new MemoryGroupRepo();
    const group = await repo.createGroup({ name: "Village" });
    const membership = await repo.createMembership({
      userId: "u1",
      groupId: group.id,
      role: "MEMBRE",
      status: "INVITE",
    });

    const states: Array<typeof membership.status> = ["EN_ATTENTE", "ACTIF", "SUSPENDU"];
    let current = membership;
    for (const next of states) {
      current = await repo.updateMembershipStatus(current.id, next);
      expect(current.status).toBe(next);
    }

    const parti = await repo.updateMembershipStatus(membership.id, "PARTI");
    expect(parti.status).toBe("PARTI");
  });
});

describe("validateMembership — garde de transition (seul En attente → Actif)", () => {
  it("refuses to reactivate a Suspendu member via validateMembership (replay protection)", async () => {
    const repo = new MemoryGroupRepo();
    const service = createGroupService({ repo });
    const created = await service.createGroup({ userId: "admin1", name: "Village" });
    if (!created.ok) throw new Error("setup failed");
    const groupId = created.value.group.id;
    const suspended = await repo.createMembership({
      userId: "member1",
      groupId,
      role: "MEMBRE",
      status: "SUSPENDU",
    });

    const result = await service.validateMembership({
      groupId,
      membershipId: suspended.id,
      requestingUserId: "admin1",
      now: new Date(),
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("NOT_PENDING");
    const unchanged = await repo.findMembershipById(suspended.id);
    expect(unchanged?.status).toBe("SUSPENDU");
  });

  it("refuses a replayed validation request (second call fails once the first already activated)", async () => {
    const repo = new MemoryGroupRepo();
    const service = createGroupService({ repo });
    const created = await service.createGroup({ userId: "admin1", name: "Village" });
    if (!created.ok) throw new Error("setup failed");
    const groupId = created.value.group.id;
    const pending = await repo.createMembership({
      userId: "member1",
      groupId,
      role: "MEMBRE",
      status: "EN_ATTENTE",
    });

    const first = await service.validateMembership({
      groupId,
      membershipId: pending.id,
      requestingUserId: "admin1",
      now: new Date(),
    });
    const second = await service.validateMembership({
      groupId,
      membershipId: pending.id,
      requestingUserId: "admin1",
      now: new Date(),
    });

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toBe("NOT_PENDING");
  });
});
