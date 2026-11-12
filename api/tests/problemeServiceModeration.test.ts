import { describe, expect, it } from "vitest";
import { createModerationService } from "../src/domain/moderationService";
import { createProblemeService } from "../src/domain/problemeService";
import { createSujetService } from "../src/domain/sujetService";
import type { Sanction } from "../src/domain/types";
import { MemoryArgumentRepo } from "./support/memoryArgumentRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryModerationRepo } from "./support/memoryModerationRepo";
import { MemoryProblemeRepo } from "./support/memoryProblemeRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemorySujetRepo } from "./support/memorySujetRepo";

/**
 * Bug critique (revue post-GAN, point 2) : la Restriction ne vérifiait pas
 * du tout `problemeService` (`moderationRepo` n'était même pas une
 * dépendance du service). Ces tests couvrent les 4 actions listées dans la
 * revue : createProbleme, createSolution, proposeImprovement, supportSolution.
 */
async function setup() {
  const sanctions: Sanction[] = [];
  const groupRepo = new MemoryGroupRepo({ sanctions });
  const moderationRepo = new MemoryModerationRepo({ sanctions });
  const projectRepo = new MemoryProjectRepo();
  const sujetRepo = new MemorySujetRepo();
  const problemeRepo = new MemoryProblemeRepo();
  const argumentRepo = new MemoryArgumentRepo();

  const sujetService = createSujetService({ groupRepo, projectRepo, sujetRepo });
  const problemeService = createProblemeService({ groupRepo, sujetRepo, problemeRepo, moderationRepo });
  const moderationService = createModerationService({ groupRepo, sujetRepo, argumentRepo, moderationRepo });

  const group = await groupRepo.createGroup({ name: "Village" });
  await groupRepo.createMembership({ userId: "admin1", groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "member1", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "member2", groupId: group.id, role: "MEMBRE", status: "ACTIF" });

  const project = await projectRepo.createProject({ groupId: group.id, name: "Projet", createdByUserId: "admin1" });
  const proposed = await sujetService.proposeSujet({ now: new Date(), groupId: group.id, projectId: project.id, requestingUserId: "admin1", title: "T", description: "D" });
  if (!proposed.ok) throw new Error("setup failed");
  const now = new Date("2026-01-01T10:00:00Z");
  const debat = await sujetService.openDebatDirectly({ sujetId: proposed.value.id, requestingUserId: "admin1", now });
  if (!debat.ok) throw new Error("setup failed");
  const sujetId = debat.value.id;

  async function restrictMember1() {
    const sanction = await moderationService.applySanction({
      groupId: group.id,
      targetUserId: "member1",
      niveau: "RESTRICTION",
      motif: "Propos insultants",
      dureeJours: 7,
      sujetId,
      requestingUserId: "admin1",
      now,
    });
    expect(sanction.ok).toBe(true);
  }

  return { problemeService, moderationService, restrictMember1, groupId: group.id, sujetId, now };
}

describe("Restriction — bloque les actions de problemeService sur le sujet ciblé (R-696)", () => {
  it("rejects createProbleme once restricted on this sujet", async () => {
    const { problemeService, restrictMember1, sujetId, now } = await setup();
    await restrictMember1();
    const result = await problemeService.createProbleme({ sujetId, requestingUserId: "member1", title: "P", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("RESTRICTED");
  });

  it("rejects createSolution once restricted on this sujet", async () => {
    const { problemeService, restrictMember1, sujetId, now } = await setup();
    const probleme = await problemeService.createProbleme({ sujetId, requestingUserId: "member2", title: "P", now });
    if (!probleme.ok) throw new Error("setup failed");
    await restrictMember1();
    const result = await problemeService.createSolution({ problemeId: probleme.value.id, requestingUserId: "member1", title: "S", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("RESTRICTED");
  });

  it("rejects proposeImprovement once restricted on this sujet", async () => {
    const { problemeService, restrictMember1, sujetId, now } = await setup();
    const probleme = await problemeService.createProbleme({ sujetId, requestingUserId: "member2", title: "P", now });
    if (!probleme.ok) throw new Error("setup failed");
    const solution = await problemeService.createSolution({ problemeId: probleme.value.id, requestingUserId: "member2", title: "S", now });
    if (!solution.ok) throw new Error("setup failed");
    await restrictMember1();
    const result = await problemeService.proposeImprovement({ solutionId: solution.value.id, requestingUserId: "member1", title: "Amélioration", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("RESTRICTED");
  });

  it("rejects supportSolution once restricted on this sujet", async () => {
    const { problemeService, restrictMember1, sujetId, now } = await setup();
    const probleme = await problemeService.createProbleme({ sujetId, requestingUserId: "member2", title: "P", now });
    if (!probleme.ok) throw new Error("setup failed");
    const solution = await problemeService.createSolution({ problemeId: probleme.value.id, requestingUserId: "member2", title: "S", now });
    if (!solution.ok) throw new Error("setup failed");
    await restrictMember1();
    const result = await problemeService.supportSolution({ solutionId: solution.value.id, requestingUserId: "member1", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("RESTRICTED");
  });

  it("still allows a restricted member to give their avis (vote/avis unaffected by a Restriction)", async () => {
    const { problemeService, restrictMember1, sujetId, now } = await setup();
    const probleme = await problemeService.createProbleme({ sujetId, requestingUserId: "member2", title: "P", now });
    if (!probleme.ok) throw new Error("setup failed");
    await restrictMember1();
    const result = await problemeService.giveAvis({ problemeId: probleme.value.id, requestingUserId: "member1", valeur: "OUI", now });
    expect(result.ok).toBe(true);
  });
});
