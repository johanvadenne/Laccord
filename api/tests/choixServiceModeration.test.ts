import { describe, expect, it } from "vitest";
import { createChoixService } from "../src/domain/choixService";
import { createModerationService } from "../src/domain/moderationService";
import { createSujetService } from "../src/domain/sujetService";
import type { Sanction } from "../src/domain/types";
import { MemoryArgumentRepo } from "./support/memoryArgumentRepo";
import { MemoryChoixRepo } from "./support/memoryChoixRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryModerationRepo } from "./support/memoryModerationRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemorySujetRepo } from "./support/memorySujetRepo";

const FAR_FUTURE = new Date("2026-02-01T00:00:00Z");

/**
 * Bug critique (revue post-GAN, point 2) : la Restriction ne vérifiait pas
 * du tout `choixService` (`moderationRepo` n'était même pas une dépendance
 * du service). Ces tests couvrent les 4 actions listées dans la revue :
 * createChoix, addOption, addAvantageInconvenient, reactToAvantageInconvenient.
 */
async function setup() {
  const sanctions: Sanction[] = [];
  const groupRepo = new MemoryGroupRepo({ sanctions });
  const moderationRepo = new MemoryModerationRepo({ sanctions });
  const projectRepo = new MemoryProjectRepo();
  const sujetRepo = new MemorySujetRepo();
  const choixRepo = new MemoryChoixRepo();
  const argumentRepo = new MemoryArgumentRepo();

  const sujetService = createSujetService({ groupRepo, projectRepo, sujetRepo });
  const choixService = createChoixService({ groupRepo, sujetRepo, choixRepo, moderationRepo });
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

  return { choixService, moderationService, restrictMember1, groupId: group.id, sujetId, now };
}

describe("Restriction — bloque les actions de choixService sur le sujet ciblé (R-696)", () => {
  it("rejects createChoix once restricted on this sujet", async () => {
    const { choixService, restrictMember1, sujetId, now } = await setup();
    await restrictMember1();
    const result = await choixService.createChoix({
      sujetId,
      requestingUserId: "member1",
      title: "Où ?",
      options: ["Lac", "École"],
      voteDebutAt: FAR_FUTURE,
      now,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("RESTRICTED");
  });

  it("rejects addOption once restricted on this sujet, even for the choix's own author", async () => {
    const { choixService, restrictMember1, sujetId, now } = await setup();
    const created = await choixService.createChoix({
      sujetId,
      requestingUserId: "member1",
      title: "Où ?",
      options: ["Lac", "École"],
      voteDebutAt: FAR_FUTURE,
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    await restrictMember1();
    const result = await choixService.addOption({ choixId: created.value.choix.id, requestingUserId: "member1", label: "Mairie", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("RESTRICTED");
  });

  it("rejects addAvantageInconvenient once restricted on this sujet", async () => {
    const { choixService, restrictMember1, sujetId, now } = await setup();
    const created = await choixService.createChoix({
      sujetId,
      requestingUserId: "member2",
      title: "Où ?",
      options: ["Lac", "École"],
      voteDebutAt: FAR_FUTURE,
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    await restrictMember1();
    const result = await choixService.addAvantageInconvenient({
      choixOptionId: created.value.options[0]!.id,
      requestingUserId: "member1",
      type: "AVANTAGE",
      text: "Plus proche",
      now,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("RESTRICTED");
  });

  it("rejects reactToAvantageInconvenient once restricted on this sujet", async () => {
    const { choixService, restrictMember1, sujetId, now } = await setup();
    const created = await choixService.createChoix({
      sujetId,
      requestingUserId: "member2",
      title: "Où ?",
      options: ["Lac", "École"],
      voteDebutAt: FAR_FUTURE,
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    const item = await choixService.addAvantageInconvenient({
      choixOptionId: created.value.options[0]!.id,
      requestingUserId: "member2",
      type: "AVANTAGE",
      text: "Plus proche",
      now,
    });
    if (!item.ok) throw new Error("setup failed");
    await restrictMember1();
    const result = await choixService.reactToAvantageInconvenient({ itemId: item.value.id, requestingUserId: "member1", type: "D_ACCORD", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("RESTRICTED");
  });

  it("still allows a restricted member to cast a vote (vote/avis unaffected by a Restriction)", async () => {
    const { choixService, restrictMember1, sujetId, now } = await setup();
    const created = await choixService.createChoix({
      sujetId,
      requestingUserId: "member2",
      title: "Où ?",
      options: ["Lac", "École"],
      voteDebutAt: now,
      now,
    });
    if (!created.ok) throw new Error("setup failed");
    await choixService.startVote({ choixId: created.value.choix.id, requestingUserId: "admin1", now });
    await restrictMember1();
    const result = await choixService.castVote({
      choixId: created.value.choix.id,
      requestingUserId: "member1",
      optionIds: [created.value.options[0]!.id],
      lesDeuxConvient: false,
      aucuneConvient: false,
      now,
    });
    expect(result.ok).toBe(true);
  });
});
