import { describe, expect, it } from "vitest";
import { createArgumentService } from "../src/domain/argumentService";
import { createModerationService } from "../src/domain/moderationService";
import { createSujetService } from "../src/domain/sujetService";
import type { Sanction } from "../src/domain/types";
import { MemoryArgumentRepo } from "./support/memoryArgumentRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryModerationRepo } from "./support/memoryModerationRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemorySujetRepo } from "./support/memorySujetRepo";

async function setup(groupAnonymatMode: "NOMINATIF" | "ANONYME" | "MIXTE" = "MIXTE") {
  const sanctions: Sanction[] = [];
  const groupRepo = new MemoryGroupRepo({ sanctions });
  const moderationRepo = new MemoryModerationRepo({ sanctions });
  const projectRepo = new MemoryProjectRepo();
  const sujetRepo = new MemorySujetRepo();
  const argumentRepo = new MemoryArgumentRepo();

  const sujetService = createSujetService({ groupRepo, projectRepo, sujetRepo });
  const argumentService = createArgumentService({ groupRepo, sujetRepo, argumentRepo, moderationRepo });
  const moderationService = createModerationService({ groupRepo, sujetRepo, argumentRepo, moderationRepo });

  const group = await groupRepo.createGroup({ name: "Village" });
  await groupRepo.updateGroupAnonymatMode(group.id, groupAnonymatMode);
  await groupRepo.createMembership({ userId: "admin1", groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "member1", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "member2", groupId: group.id, role: "MEMBRE", status: "ACTIF" });

  const project = await projectRepo.createProject({ groupId: group.id, name: "Projet", createdByUserId: "admin1" });
  const proposed = await sujetService.proposeSujet({ now: new Date(), groupId: group.id, projectId: project.id, requestingUserId: "admin1", title: "T", description: "D" });
  if (!proposed.ok) throw new Error("setup failed");
  const now = new Date("2026-01-01T10:00:00Z");
  const debat = await sujetService.openDebatDirectly({ sujetId: proposed.value.id, requestingUserId: "admin1", now });
  if (!debat.ok) throw new Error("setup failed");

  return { groupRepo, moderationRepo, argumentRepo, argumentService, moderationService, groupId: group.id, sujetId: debat.value.id, now };
}

describe("createArgument — anonymat Mixte respecte le choix de l'auteur (R-120)", () => {
  it("publishes with the real author by default", async () => {
    const { argumentService, sujetId, now } = await setup("MIXTE");
    const result = await argumentService.createArgument({ sujetId, requestingUserId: "member1", orientation: "POUR", text: "texte", now });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.estAnonyme).toBe(false);
  });

  it("publishes anonymously when the author asks for it, assigning a stable pseudonyme", async () => {
    const { argumentService, moderationRepo, sujetId, now } = await setup("MIXTE");
    const result = await argumentService.createArgument({ sujetId, requestingUserId: "member1", orientation: "POUR", text: "texte", estAnonyme: true, now });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.estAnonyme).toBe(true);
    const pseudo = await moderationRepo.findPseudonyme(sujetId, "member1");
    expect(pseudo?.numero).toBe(1);
  });

  it("keeps the same pseudonyme number across several anonymous contributions of the same author on the same sujet", async () => {
    const { argumentService, moderationRepo, sujetId, now } = await setup("MIXTE");
    await argumentService.createArgument({ sujetId, requestingUserId: "member1", orientation: "POUR", text: "un", estAnonyme: true, now });
    await argumentService.createArgument({ sujetId, requestingUserId: "member2", orientation: "CONTRE", text: "deux", estAnonyme: true, now });
    const third = await argumentService.createArgument({ sujetId, requestingUserId: "member1", orientation: "POUR", text: "trois", estAnonyme: true, now });
    expect(third.ok).toBe(true);

    const member1Pseudo = await moderationRepo.findPseudonyme(sujetId, "member1");
    const member2Pseudo = await moderationRepo.findPseudonyme(sujetId, "member2");
    // Même numéro conservé pour member1 malgré une seconde contribution anonyme entre-temps ; member2 reçoit un numéro distinct.
    expect(member1Pseudo?.numero).toBe(1);
    expect(member2Pseudo?.numero).toBe(2);
    expect(member1Pseudo?.numero).not.toBe(member2Pseudo?.numero);
  });
});

describe("createArgument — Nominatif force, Anonyme force (R-120)", () => {
  it("ignores the author's anonymous request in NOMINATIF mode", async () => {
    const { argumentService, sujetId, now } = await setup("NOMINATIF");
    const result = await argumentService.createArgument({ sujetId, requestingUserId: "member1", orientation: "POUR", text: "texte", estAnonyme: true, now });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.estAnonyme).toBe(false);
  });

  it("forces anonymous publication in ANONYME mode even without asking", async () => {
    const { argumentService, sujetId, now } = await setup("ANONYME");
    const result = await argumentService.createArgument({ sujetId, requestingUserId: "member1", orientation: "POUR", text: "texte", now });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.estAnonyme).toBe(true);
  });
});

describe("Restriction — bloque la contribution sur le sujet ciblé mais pas le vote (R-696)", () => {
  it("rejects creating a new argument once restricted on this sujet", async () => {
    const result = await setup("NOMINATIF");
    const sanction = await result.moderationService.applySanction({
      groupId: result.groupId,
      targetUserId: "member1",
      niveau: "RESTRICTION",
      motif: "Propos insultants",
      dureeJours: 7,
      sujetId: result.sujetId,
      requestingUserId: "admin1",
      now: result.now,
    });
    expect(sanction.ok).toBe(true);

    const created = await result.argumentService.createArgument({
      sujetId: result.sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "texte",
      now: result.now,
    });
    expect(created.ok).toBe(false);
    if (!created.ok) expect(created.error).toBe("RESTRICTED");
  });

  it("no longer blocks once the restriction has expired", async () => {
    const result = await setup("NOMINATIF");
    await result.moderationService.applySanction({
      groupId: result.groupId,
      targetUserId: "member1",
      niveau: "RESTRICTION",
      motif: "Propos insultants",
      dureeJours: 7,
      sujetId: result.sujetId,
      requestingUserId: "admin1",
      now: result.now,
    });
    const later = new Date(result.now.getTime() + 8 * 24 * 60 * 60 * 1000);
    const created = await result.argumentService.createArgument({
      sujetId: result.sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "texte",
      now: later,
    });
    expect(created.ok).toBe(true);
  });

  it("does not block a restricted member on a different sujet", async () => {
    const result = await setup("NOMINATIF");
    // Restriction posée sur un autre sujet fictif.
    await result.moderationService.applySanction({
      groupId: result.groupId,
      targetUserId: "member1",
      niveau: "RESTRICTION",
      motif: "motif",
      dureeJours: 7,
      sujetId: "autre-sujet",
      requestingUserId: "admin1",
      now: result.now,
    });
    const created = await result.argumentService.createArgument({
      sujetId: result.sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "texte",
      now: result.now,
    });
    expect(created.ok).toBe(true);
  });
});

describe("Restriction — bloque aussi réagir et répondre à un Argument (R-696, revue post-GAN point 2)", () => {
  it("rejects reacting to an argument once restricted on this sujet", async () => {
    const result = await setup("NOMINATIF");
    const argument = await result.argumentService.createArgument({
      sujetId: result.sujetId,
      requestingUserId: "member2",
      orientation: "POUR",
      text: "texte",
      now: result.now,
    });
    if (!argument.ok) throw new Error("setup failed");
    const sanction = await result.moderationService.applySanction({
      groupId: result.groupId,
      targetUserId: "member1",
      niveau: "RESTRICTION",
      motif: "Propos insultants",
      dureeJours: 7,
      sujetId: result.sujetId,
      requestingUserId: "admin1",
      now: result.now,
    });
    expect(sanction.ok).toBe(true);

    const reaction = await result.argumentService.reactToArgument({
      argumentId: argument.value.id,
      requestingUserId: "member1",
      type: "D_ACCORD",
      now: result.now,
    });
    expect(reaction.ok).toBe(false);
    if (!reaction.ok) expect(reaction.error).toBe("RESTRICTED");
  });

  it("rejects replying to an argument once restricted on this sujet", async () => {
    const result = await setup("NOMINATIF");
    const argument = await result.argumentService.createArgument({
      sujetId: result.sujetId,
      requestingUserId: "member2",
      orientation: "POUR",
      text: "texte",
      now: result.now,
    });
    if (!argument.ok) throw new Error("setup failed");
    const sanction = await result.moderationService.applySanction({
      groupId: result.groupId,
      targetUserId: "member1",
      niveau: "RESTRICTION",
      motif: "Propos insultants",
      dureeJours: 7,
      sujetId: result.sujetId,
      requestingUserId: "admin1",
      now: result.now,
    });
    expect(sanction.ok).toBe(true);

    const reply = await result.argumentService.replyToArgument({
      argumentId: argument.value.id,
      requestingUserId: "member1",
      text: "réponse",
      now: result.now,
    });
    expect(reply.ok).toBe(false);
    if (!reply.ok) expect(reply.error).toBe("RESTRICTED");
  });
});

describe("Suspension — bloque toute action sur le groupe, y compris créer un Argument (R-131)", () => {
  it("rejects contributing once suspended", async () => {
    const result = await setup("NOMINATIF");
    await result.moderationService.applySanction({
      groupId: result.groupId,
      targetUserId: "member1",
      niveau: "SUSPENSION",
      motif: "Récidive",
      dureeJours: 7,
      requestingUserId: "admin1",
      now: result.now,
    });
    const created = await result.argumentService.createArgument({
      sujetId: result.sujetId,
      requestingUserId: "member1",
      orientation: "POUR",
      text: "texte",
      now: result.now,
    });
    expect(created.ok).toBe(false);
    if (!created.ok) expect(created.error).toBe("FORBIDDEN");
  });
});
