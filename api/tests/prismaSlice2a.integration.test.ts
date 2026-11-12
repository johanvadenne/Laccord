import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { createPrismaArgumentRepo } from "../src/repositories/prismaArgumentRepo";
import { createPrismaProjectRepo } from "../src/repositories/prismaProjectRepo";
import { createPrismaQuestionRepo } from "../src/repositories/prismaQuestionRepo";
import { createPrismaSujetRepo } from "../src/repositories/prismaSujetRepo";

/**
 * Tests d'intégration contre la base Postgres réelle : vérifie les
 * contraintes d'unicité en base (pas seulement en mémoire) pour les avis,
 * votes, réactions et soutiens de la tranche 2a (section 3 de la grille
 * d'évaluation), ainsi que la transition paresseuse du vote d'intérêt
 * persistée réellement en base (et pas seulement simulée en mémoire).
 */
const prisma = new PrismaClient();
const projectRepo = createPrismaProjectRepo(prisma);
const sujetRepo = createPrismaSujetRepo(prisma);
const argumentRepo = createPrismaArgumentRepo(prisma);
const questionRepo = createPrismaQuestionRepo(prisma);

async function createGroupWithUsers(n: number) {
  const group = await prisma.group.create({ data: { name: `Village-${randomUUID()}` } });
  const users = [];
  for (let i = 0; i < n; i++) {
    const user = await prisma.user.create({ data: { email: `${randomUUID()}@example.org` } });
    await prisma.membership.create({
      data: { userId: user.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" },
    });
    users.push(user);
  }
  return { group, users };
}

afterAll(async () => {
  await prisma.$disconnect();
});

describe("contraintes d'unicité en base (intégration DB réelle)", () => {
  it("rejects a second SujetAvis for the same (sujet, user)", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const project = await projectRepo.createProject({ groupId: group.id, name: "Projet", createdByUserId: users[0]!.id });
    const sujet = await sujetRepo.createSujet({
      projectId: project.id,
      groupId: group.id,
      title: "T",
      description: "D",
      authorUserId: users[0]!.id,
      status: "DEBAT",
    });

    await sujetRepo.upsertAvis({ sujetId: sujet.id, userId: users[0]!.id, valeur: "POUR", now: new Date() });
    // upsertAvis gère déjà la contrainte via upsert ; on vérifie la contrainte brute ici.
    await expect(
      prisma.sujetAvis.create({ data: { sujetId: sujet.id, userId: users[0]!.id, valeur: "CONTRE" } }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("rejects a second VoteInteret for the same (sujet, user)", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const project = await projectRepo.createProject({ groupId: group.id, name: "Projet", createdByUserId: users[0]!.id });
    const sujet = await sujetRepo.createSujet({
      projectId: project.id,
      groupId: group.id,
      title: "T",
      description: "D",
      authorUserId: users[0]!.id,
      status: "VOTE_INTERET",
    });

    await prisma.voteInteret.create({ data: { sujetId: sujet.id, userId: users[0]!.id, valeur: "OUI" } });
    await expect(
      prisma.voteInteret.create({ data: { sujetId: sujet.id, userId: users[0]!.id, valeur: "NON" } }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("rejects a second ArgumentReaction for the same (argument, user)", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const project = await projectRepo.createProject({ groupId: group.id, name: "Projet", createdByUserId: users[0]!.id });
    const sujet = await sujetRepo.createSujet({
      projectId: project.id,
      groupId: group.id,
      title: "T",
      description: "D",
      authorUserId: users[0]!.id,
      status: "DEBAT",
    });
    const argument = await argumentRepo.createArgument({
      sujetId: sujet.id,
      authorUserId: users[0]!.id,
      orientation: "POUR",
      text: "Texte",
    });

    await prisma.argumentReaction.create({ data: { argumentId: argument.id, userId: users[0]!.id, type: "D_ACCORD" } });
    await expect(
      prisma.argumentReaction.create({ data: { argumentId: argument.id, userId: users[0]!.id, type: "PAS_D_ACCORD" } }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("rejects a second QuestionResponseSupport for the same (response, user)", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const project = await projectRepo.createProject({ groupId: group.id, name: "Projet", createdByUserId: users[0]!.id });
    const sujet = await sujetRepo.createSujet({
      projectId: project.id,
      groupId: group.id,
      title: "T",
      description: "D",
      authorUserId: users[0]!.id,
      status: "DEBAT",
    });
    const question = await questionRepo.createQuestion({
      sujetId: sujet.id,
      authorUserId: users[0]!.id,
      title: "Question ?",
      now: new Date(),
    });
    const response = await questionRepo.addResponse({
      questionId: question.id,
      authorUserId: users[0]!.id,
      text: "Réponse",
      now: new Date(),
    });

    await prisma.questionResponseSupport.create({ data: { responseId: response.id, userId: users[0]!.id } });
    await expect(
      prisma.questionResponseSupport.create({ data: { responseId: response.id, userId: users[0]!.id } }),
    ).rejects.toMatchObject({ code: "P2002" });
  });
});

describe("withdrawOrDeleteArgument — recomptage atomique en base (R-659)", () => {
  it("deletes the argument when it truly has no reaction nor reply", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const project = await projectRepo.createProject({ groupId: group.id, name: "Projet", createdByUserId: users[0]!.id });
    const sujet = await sujetRepo.createSujet({
      projectId: project.id,
      groupId: group.id,
      title: "T",
      description: "D",
      authorUserId: users[0]!.id,
      status: "DEBAT",
    });
    const argument = await argumentRepo.createArgument({
      sujetId: sujet.id,
      authorUserId: users[0]!.id,
      orientation: "POUR",
      text: "Texte",
    });

    const result = await argumentRepo.withdrawOrDeleteArgument(argument.id, new Date());
    expect(result.deleted).toBe(true);
    const found = await argumentRepo.findArgumentById(argument.id);
    expect(found).toBeNull();
  });

  it("withdraws with cleared text instead of deleting when a reaction already exists", async () => {
    const { group, users } = await createGroupWithUsers(2);
    const project = await projectRepo.createProject({ groupId: group.id, name: "Projet", createdByUserId: users[0]!.id });
    const sujet = await sujetRepo.createSujet({
      projectId: project.id,
      groupId: group.id,
      title: "T",
      description: "D",
      authorUserId: users[0]!.id,
      status: "DEBAT",
    });
    const argument = await argumentRepo.createArgument({
      sujetId: sujet.id,
      authorUserId: users[0]!.id,
      orientation: "POUR",
      text: "Texte",
    });
    await prisma.argumentReaction.create({ data: { argumentId: argument.id, userId: users[1]!.id, type: "D_ACCORD" } });

    const result = await argumentRepo.withdrawOrDeleteArgument(argument.id, new Date());
    expect(result.deleted).toBe(false);
    if (!result.deleted) {
      expect(result.argument.withdrawnTextCleared).toBe(true);
      expect(result.argument.text).toBeNull();
    }
    // La réaction n'a pas été supprimée au passage.
    const reaction = await prisma.argumentReaction.findUnique({
      where: { argumentId_userId: { argumentId: argument.id, userId: users[1]!.id } },
    });
    expect(reaction).not.toBeNull();
  });
});

describe("transition paresseuse VOTE_INTERET -> DEBAT persistée réellement en base", () => {
  it("updateSujetStatusIfCurrent only transitions a sujet whose status matches, and persists the new status", async () => {
    const { group, users } = await createGroupWithUsers(10);
    const project = await projectRepo.createProject({ groupId: group.id, name: "Projet", createdByUserId: users[0]!.id });
    const openedAt = new Date("2026-01-01T10:00:00Z");
    const sujet = await sujetRepo.createSujet({
      projectId: project.id,
      groupId: group.id,
      title: "T",
      description: "D",
      authorUserId: users[0]!.id,
      status: "VOTE_INTERET",
    });
    await prisma.sujet.update({
      where: { id: sujet.id },
      data: { voteInteretOuvertAt: openedAt, voteInteretDeadlineAt: new Date(openedAt.getTime() + 1000) },
    });
    await sujetRepo.upsertVoteInteret({ sujetId: sujet.id, userId: users[0]!.id, valeur: "OUI", now: openedAt });

    // La même ligne ne peut être transitionnée qu'une fois depuis VOTE_INTERET.
    const first = await sujetRepo.updateSujetStatusIfCurrent(sujet.id, ["VOTE_INTERET"], "DEBAT");
    expect(first?.status).toBe("DEBAT");

    const second = await sujetRepo.updateSujetStatusIfCurrent(sujet.id, ["VOTE_INTERET"], "PAS_RETENU");
    expect(second).toBeNull();

    const persisted = await sujetRepo.findSujetById(sujet.id);
    expect(persisted?.status).toBe("DEBAT");
  });
});
