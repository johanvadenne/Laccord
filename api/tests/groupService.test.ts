import { describe, expect, it } from "vitest";
import { createGroupService } from "../src/domain/groupService";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";

function buildService() {
  const repo = new MemoryGroupRepo();
  const service = createGroupService({ repo });
  return { repo, service };
}

describe("createGroup — R-251 (créateur devient Administrateur)", () => {
  it("creates the group and makes the creator an active administrator", async () => {
    const { service } = buildService();

    const result = await service.createGroup({ userId: "u1", name: "Village de Saint-X" });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.group.name).toBe("Village de Saint-X");
      expect(result.value.group.type).toBe("village");
      expect(result.value.membership.role).toBe("ADMINISTRATEUR");
      expect(result.value.membership.status).toBe("ACTIF");
    }
  });
});

describe("listGroupsForUser", () => {
  it("lists only the groups the user belongs to", async () => {
    const { service } = buildService();
    await service.createGroup({ userId: "u1", name: "Village A" });
    await service.createGroup({ userId: "u2", name: "Village B" });

    const result = await service.listGroupsForUser("u1", new Date());

    expect(result).toHaveLength(1);
    expect(result[0]?.group.name).toBe("Village A");
  });
});

describe("invitations — génération et consultation publique", () => {
  it("creates an invitation for an administrator and exposes public group info", async () => {
    const { service } = buildService();
    const created = await service.createGroup({ userId: "admin1", name: "Village du Lac" });
    if (!created.ok) throw new Error("setup failed");

    const invitation = await service.createInvitation({
      groupId: created.value.group.id,
      requestingUserId: "admin1",
      now: new Date(),
    });
    expect(invitation.ok).toBe(true);
    if (!invitation.ok) return;

    const info = await service.getInvitationPublicInfo(invitation.value.token, new Date());
    expect(info.ok).toBe(true);
    if (info.ok) expect(info.value.groupName).toBe("Village du Lac");
  });

  it("R-03: a revoked invitation is reported as invalid", async () => {
    const { service } = buildService();
    const created = await service.createGroup({ userId: "admin1", name: "Village du Lac" });
    if (!created.ok) throw new Error("setup failed");
    const invitation = await service.createInvitation({
      groupId: created.value.group.id,
      requestingUserId: "admin1",
      now: new Date(),
    });
    if (!invitation.ok) throw new Error("setup failed");

    const revoked = await service.revokeInvitation({
      invitationId: invitation.value.id,
      requestingUserId: "admin1",
      now: new Date(),
    });
    expect(revoked.ok).toBe(true);

    const info = await service.getInvitationPublicInfo(invitation.value.token, new Date());
    expect(info.ok).toBe(false);
    if (!info.ok) expect(info.error).toBe("REVOKED");
  });

  it("R-03: an expired invitation is reported as invalid", async () => {
    const { service } = buildService();
    const created = await service.createGroup({ userId: "admin1", name: "Village du Lac" });
    if (!created.ok) throw new Error("setup failed");
    const now = new Date("2026-01-01T10:00:00Z");
    const invitation = await service.createInvitation({
      groupId: created.value.group.id,
      requestingUserId: "admin1",
      expiresAt: new Date(now.getTime() + 1000),
      now,
    });
    if (!invitation.ok) throw new Error("setup failed");

    const info = await service.getInvitationPublicInfo(
      invitation.value.token,
      new Date(now.getTime() + 2000),
    );
    expect(info.ok).toBe(false);
    if (!info.ok) expect(info.error).toBe("EXPIRED");
  });
});

describe("joinViaInvitation → validation par l'administrateur", () => {
  it("creates a pending membership, then activates it once validated", async () => {
    const { service } = buildService();
    const created = await service.createGroup({ userId: "admin1", name: "Village du Lac" });
    if (!created.ok) throw new Error("setup failed");
    const invitation = await service.createInvitation({
      groupId: created.value.group.id,
      requestingUserId: "admin1",
      now: new Date(),
    });
    if (!invitation.ok) throw new Error("setup failed");

    const joined = await service.joinViaInvitation({
      token: invitation.value.token,
      userId: "member1",
      now: new Date(),
    });
    expect(joined.ok).toBe(true);
    if (joined.ok) expect(joined.value.status).toBe("EN_ATTENTE");

    const pending = await service.listMembershipRequests({
      groupId: created.value.group.id,
      requestingUserId: "admin1",
      now: new Date(),
    });
    expect(pending.ok).toBe(true);
    if (pending.ok) expect(pending.value).toHaveLength(1);

    if (!joined.ok) return;
    const validated = await service.validateMembership({
      groupId: created.value.group.id,
      membershipId: joined.value.id,
      requestingUserId: "admin1",
      now: new Date(),
    });
    expect(validated.ok).toBe(true);
    if (validated.ok) expect(validated.value.status).toBe("ACTIF");
  });
});

describe("listGroupMembers — résolution des noms, accessible à tout membre actif (R-25)", () => {
  it("lets a plain active member (not just an admin) list the group's members", async () => {
    const { service, repo } = buildService();
    const created = await service.createGroup({ userId: "admin1", name: "Village du Lac" });
    if (!created.ok) throw new Error("setup failed");
    await repo.createMembership({
      userId: "member1",
      groupId: created.value.group.id,
      role: "MEMBRE",
      status: "ACTIF",
    });

    const result = await service.listGroupMembers({
      groupId: created.value.group.id,
      requestingUserId: "member1",
      now: new Date(),
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.map((m) => m.userId).sort()).toEqual(["admin1", "member1"]);
    }
  });

  it("forbids a non-member from listing the group's members", async () => {
    const { service } = buildService();
    const created = await service.createGroup({ userId: "admin1", name: "Village du Lac" });
    if (!created.ok) throw new Error("setup failed");

    const result = await service.listGroupMembers({
      groupId: created.value.group.id,
      requestingUserId: "stranger",
      now: new Date(),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });
});
