import { describe, expect, it } from "vitest";
import { createModerationService } from "../src/domain/moderationService";
import { createQuestionService } from "../src/domain/questionService";
import { createSujetService } from "../src/domain/sujetService";
import type { Sanction } from "../src/domain/types";
import { MemoryArgumentRepo } from "./support/memoryArgumentRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryModerationRepo } from "./support/memoryModerationRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemoryQuestionRepo } from "./support/memoryQuestionRepo";
import { MemorySujetRepo } from "./support/memorySujetRepo";

async function setup() {
  const sanctions: Sanction[] = [];
  const groupRepo = new MemoryGroupRepo({ sanctions });
  const moderationRepo = new MemoryModerationRepo({ sanctions });
  const projectRepo = new MemoryProjectRepo();
  const sujetRepo = new MemorySujetRepo();
  const questionRepo = new MemoryQuestionRepo();
  const argumentRepo = new MemoryArgumentRepo();

  const sujetService = createSujetService({ groupRepo, projectRepo, sujetRepo });
  const questionService = createQuestionService({ groupRepo, sujetRepo, questionRepo, moderationRepo });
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

  return { questionService, moderationService, groupId: group.id, sujetId: debat.value.id, now };
}

describe("createQuestion — bloqué par une Restriction active sur ce sujet (R-696)", () => {
  it("rejects posing a question once restricted on this sujet", async () => {
    const { questionService, moderationService, groupId, sujetId, now } = await setup();
    await moderationService.applySanction({
      groupId,
      targetUserId: "member1",
      niveau: "RESTRICTION",
      motif: "Propos insultants",
      dureeJours: 7,
      sujetId,
      requestingUserId: "admin1",
      now,
    });

    const result = await questionService.createQuestion({ sujetId, requestingUserId: "member1", title: "Une question ?", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("RESTRICTED");
  });

  it("still allows a non-restricted member to pose a question", async () => {
    const { questionService, sujetId, now } = await setup();
    const result = await questionService.createQuestion({ sujetId, requestingUserId: "member1", title: "Une question ?", now });
    expect(result.ok).toBe(true);
  });
});

describe("supportResponse — bloqué par une Restriction active sur ce sujet (R-696, revue post-GAN point 2)", () => {
  it("rejects supporting a response once restricted on this sujet", async () => {
    const { questionService, moderationService, groupId, sujetId, now } = await setup();
    const question = await questionService.createQuestion({ sujetId, requestingUserId: "member2", title: "Une question ?", now });
    if (!question.ok) throw new Error("setup failed");
    const response = await questionService.respondToQuestion({ questionId: question.value.id, requestingUserId: "member2", text: "Une réponse", now });
    if (!response.ok) throw new Error("setup failed");
    await moderationService.applySanction({
      groupId,
      targetUserId: "member1",
      niveau: "RESTRICTION",
      motif: "Propos insultants",
      dureeJours: 7,
      sujetId,
      requestingUserId: "admin1",
      now,
    });

    const result = await questionService.supportResponse({ responseId: response.value.id, requestingUserId: "member1", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("RESTRICTED");
  });

  it("still allows a restricted member to mark interest (vote/avis unaffected by a Restriction)", async () => {
    const { questionService, moderationService, groupId, sujetId, now } = await setup();
    const question = await questionService.createQuestion({ sujetId, requestingUserId: "member2", title: "Une question ?", now });
    if (!question.ok) throw new Error("setup failed");
    await moderationService.applySanction({
      groupId,
      targetUserId: "member1",
      niveau: "RESTRICTION",
      motif: "Propos insultants",
      dureeJours: 7,
      sujetId,
      requestingUserId: "admin1",
      now,
    });

    const result = await questionService.markInterest({ questionId: question.value.id, requestingUserId: "member1", now });
    expect(result.ok).toBe(true);
  });
});
