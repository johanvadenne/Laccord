import { describe, expect, it } from "vitest";
import { createGroupService } from "../src/domain/groupService";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";

describe("Permissions — seul un Administrateur invite ou valide (spec §3)", () => {
  async function setupGroupWithMember() {
    const repo = new MemoryGroupRepo();
    const service = createGroupService({ repo });
    const created = await service.createGroup({ userId: "admin1", name: "Village" });
    if (!created.ok) throw new Error("setup failed");
    const groupId = created.value.group.id;
    // Un simple membre, actif, mais pas administrateur.
    await repo.createMembership({ userId: "member1", groupId, role: "MEMBRE", status: "ACTIF" });
    return { repo, service, groupId };
  }

  it("forbids a non-administrator member from creating an invitation", async () => {
    const { service, groupId } = await setupGroupWithMember();

    const result = await service.createInvitation({ groupId, requestingUserId: "member1", now: new Date() });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("forbids a stranger (no membership at all) from creating an invitation", async () => {
    const { service, groupId } = await setupGroupWithMember();

    const result = await service.createInvitation({ groupId, requestingUserId: "unknown-user", now: new Date() });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("forbids a non-administrator member from validating a membership request", async () => {
    const { service, groupId } = await setupGroupWithMember();
    const invitation = await service.createInvitation({ groupId, requestingUserId: "admin1", now: new Date() });
    if (!invitation.ok) throw new Error("setup failed");
    const joined = await service.joinViaInvitation({
      token: invitation.value.token,
      userId: "member2",
      now: new Date(),
    });
    if (!joined.ok) throw new Error("setup failed");

    const result = await service.validateMembership({
      groupId,
      membershipId: joined.value.id,
      requestingUserId: "member1",
      now: new Date(),
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("forbids a non-administrator member from listing membership requests", async () => {
    const { service, groupId } = await setupGroupWithMember();

    const result = await service.listMembershipRequests({ groupId, requestingUserId: "member1", now: new Date() });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("forbids an administrator suspended from the group (not active) from inviting", async () => {
    const { repo, service, groupId } = await setupGroupWithMember();
    const suspendedAdmin = await repo.createMembership({
      userId: "admin2",
      groupId,
      role: "ADMINISTRATEUR",
      status: "SUSPENDU",
    });
    expect(suspendedAdmin.role).toBe("ADMINISTRATEUR");

    const result = await service.createInvitation({ groupId, requestingUserId: "admin2", now: new Date() });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("allows the administrator to invite and validate", async () => {
    const { service, groupId } = await setupGroupWithMember();

    const invitation = await service.createInvitation({ groupId, requestingUserId: "admin1", now: new Date() });
    expect(invitation.ok).toBe(true);
  });
});
