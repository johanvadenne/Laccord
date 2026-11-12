import { describe, expect, it } from "vitest";
import { createGroupService } from "../src/domain/groupService";
import type { Sanction } from "../src/domain/types";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryModerationRepo } from "./support/memoryModerationRepo";

async function buildService() {
  const sanctions: Sanction[] = [];
  const repo = new MemoryGroupRepo({ sanctions });
  const moderationRepo = new MemoryModerationRepo({ sanctions });
  const service = createGroupService({ repo, moderationRepo });
  const created = await service.createGroup({ userId: "admin1", name: "Village" });
  if (!created.ok) throw new Error("setup failed");
  await repo.createMembership({ userId: "member1", groupId: created.value.group.id, role: "MEMBRE", status: "ACTIF" });
  return { repo, moderationRepo, service, groupId: created.value.group.id };
}

describe("updateAnonymatMode — Confidentialité du groupe (§14, réservé à un administrateur)", () => {
  it("defaults to NOMINATIF", async () => {
    const { repo, groupId } = await buildService();
    const group = await repo.findGroupById(groupId);
    expect(group?.anonymatMode).toBe("NOMINATIF");
  });

  it("lets an administrator switch the group to Mixte and journals it", async () => {
    const { service, moderationRepo, groupId } = await buildService();
    const result = await service.updateAnonymatMode({ groupId, requestingUserId: "admin1", mode: "MIXTE", now: new Date() });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.anonymatMode).toBe("MIXTE");

    const journal = await moderationRepo.listJournalForGroup(groupId);
    expect(journal.some((j) => j.type === "PARAMETRE_MODIFIE")).toBe(true);
  });

  it("forbids a plain member from changing the anonymat mode", async () => {
    const { service, groupId } = await buildService();
    const result = await service.updateAnonymatMode({ groupId, requestingUserId: "member1", mode: "ANONYME", now: new Date() });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });
});

describe("updateSeuilMasquageAuto — Modération du groupe (§15, réservé à un administrateur)", () => {
  it("defaults to 3", async () => {
    const { repo, groupId } = await buildService();
    const group = await repo.findGroupById(groupId);
    expect(group?.seuilMasquageAuto).toBe(3);
  });

  it("lets an administrator change the threshold and journals it", async () => {
    const { service, moderationRepo, groupId } = await buildService();
    const result = await service.updateSeuilMasquageAuto({ groupId, requestingUserId: "admin1", seuil: 5, now: new Date() });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.seuilMasquageAuto).toBe(5);
    const journal = await moderationRepo.listJournalForGroup(groupId);
    expect(journal.some((j) => j.type === "PARAMETRE_MODIFIE")).toBe(true);
  });

  it("rejects a threshold below 1", async () => {
    const { service, groupId } = await buildService();
    const result = await service.updateSeuilMasquageAuto({ groupId, requestingUserId: "admin1", seuil: 0, now: new Date() });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("INVALID_INPUT");
  });

  it("forbids a plain member from changing the threshold", async () => {
    const { service, groupId } = await buildService();
    const result = await service.updateSeuilMasquageAuto({ groupId, requestingUserId: "member1", seuil: 5, now: new Date() });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });
});
