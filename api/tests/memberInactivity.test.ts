import { describe, expect, it, vi } from "vitest";
import { createGroupService } from "../src/domain/groupService";
import { createModerationService } from "../src/domain/moderationService";
import type { Sanction } from "../src/domain/types";
import { MemoryArgumentRepo } from "./support/memoryArgumentRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryModerationRepo } from "./support/memoryModerationRepo";
import { MemorySujetRepo } from "./support/memorySujetRepo";

/** DB-M1 : quitter un groupe, etre exclu ou suspendu libere les places des evenements a venir (port d'inactivite). */
const NOW = new Date("2026-10-20T10:00:00Z");

async function build() {
  const sanctions: Sanction[] = [];
  const groupRepo = new MemoryGroupRepo({ sanctions });
  const moderationRepo = new MemoryModerationRepo({ sanctions });
  const memberInactivity = { onMemberInactive: vi.fn(async () => undefined) };
  const groupService = createGroupService({ repo: groupRepo, moderationRepo, memberInactivity });
  const moderationService = createModerationService({
    groupRepo,
    sujetRepo: new MemorySujetRepo(),
    argumentRepo: new MemoryArgumentRepo(),
    moderationRepo,
    memberInactivity,
  });
  const created = await groupService.createGroup({ userId: "admin1", name: "Village" });
  if (!created.ok) throw new Error("setup");
  const groupId = created.value.group.id;
  await groupRepo.createMembership({ userId: "m1", groupId, role: "MEMBRE", status: "ACTIF" });
  return { groupService, moderationService, memberInactivity, groupId };
}

describe("port d'inactivite des membres", () => {
  it("quitter le groupe declenche la liberation des places", async () => {
    const { groupService, memberInactivity, groupId } = await build();
    expect((await groupService.leaveGroup({ groupId, userId: "m1", now: NOW })).ok).toBe(true);
    expect(memberInactivity.onMemberInactive).toHaveBeenCalledWith({ groupId, userId: "m1", now: NOW });
  });

  it("un depart refuse (dernier administrateur) ne libere rien", async () => {
    const { groupService, memberInactivity, groupId } = await build();
    expect((await groupService.leaveGroup({ groupId, userId: "admin1", now: NOW })).ok).toBe(false);
    expect(memberInactivity.onMemberInactive).not.toHaveBeenCalled();
  });

  it("suspension et exclusion declenchent la liberation ; un avertissement non", async () => {
    const { moderationService, memberInactivity, groupId } = await build();
    await moderationService.applySanction({ groupId, targetUserId: "m1", niveau: "AVERTISSEMENT", motif: "x", requestingUserId: "admin1", now: NOW });
    expect(memberInactivity.onMemberInactive).not.toHaveBeenCalled();
    await moderationService.applySanction({ groupId, targetUserId: "m1", niveau: "SUSPENSION", motif: "x", dureeJours: 7, requestingUserId: "admin1", now: NOW });
    expect(memberInactivity.onMemberInactive).toHaveBeenCalledTimes(1);
    await moderationService.applySanction({ groupId, targetUserId: "m1", niveau: "EXCLUSION", motif: "x", requestingUserId: "admin1", now: NOW });
    expect(memberInactivity.onMemberInactive).toHaveBeenCalledTimes(2);
  });

  it("une panne du port ne fait pas echouer le depart", async () => {
    const { groupService, memberInactivity, groupId } = await build();
    memberInactivity.onMemberInactive.mockRejectedValueOnce(new Error("boom"));
    expect((await groupService.leaveGroup({ groupId, userId: "m1", now: NOW })).ok).toBe(true);
  });
});
