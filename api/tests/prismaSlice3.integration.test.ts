import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { createPrismaArgumentRepo } from "../src/repositories/prismaArgumentRepo";
import { createPrismaChoixRepo } from "../src/repositories/prismaChoixRepo";
import { createPrismaPointAccordRepo } from "../src/repositories/prismaPointAccordRepo";
import { createPrismaProblemeRepo } from "../src/repositories/prismaProblemeRepo";
import { createPrismaProjectRepo } from "../src/repositories/prismaProjectRepo";
import { createPrismaSujetRepo } from "../src/repositories/prismaSujetRepo";

/**
 * Tests d'intégration contre la base Postgres réelle (tranche 3) : vérifie
 * les contraintes d'unicité en base (section 3 de la grille d'évaluation),
 * la clé étrangère `Solution.parentSolutionId` réellement déclarée (pas
 * seulement calculée côté application, leçon de la tranche 2a), et la
 * transition optimiste persistée réellement en base.
 */
const prisma = new PrismaClient();
const projectRepo = createPrismaProjectRepo(prisma);
const sujetRepo = createPrismaSujetRepo(prisma);
const argumentRepo = createPrismaArgumentRepo(prisma);
const problemeRepo = createPrismaProblemeRepo(prisma);
const choixRepo = createPrismaChoixRepo(prisma);
const pointAccordRepo = createPrismaPointAccordRepo(prisma);

async function createGroupWithUsers(n: number) {
  const group = await prisma.group.create({ data: { name: `Village-${randomUUID()}` } });
  const users = [];
  for (let i = 0; i < n; i++) {
    const user = await prisma.user.create({ data: { email: `${randomUUID()}@example.org` } });
    await prisma.membership.create({ data: { userId: user.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" } });
    users.push(user);
  }
  return { group, users };
}

async function createDebatSujet(groupId: string, authorUserId: string) {
  const project = await projectRepo.createProject({ groupId, name: "Projet", createdByUserId: authorUserId });
  return sujetRepo.createSujet({ projectId: project.id, groupId, title: "T", description: "D", authorUserId, status: "DEBAT" });
}

afterAll(async () => {
  await prisma.$disconnect();
});

describe("contraintes d'unicité en base — tranche 3", () => {
  it("rejects a second ProblemeAvis for the same (probleme, user)", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const sujet = await createDebatSujet(group.id, users[0]!.id);
    const probleme = await problemeRepo.createProbleme({ sujetId: sujet.id, authorUserId: users[0]!.id, title: "P", now: new Date() });
    await prisma.problemeAvis.create({ data: { problemeId: probleme.id, userId: users[0]!.id, valeur: "OUI" } });
    await expect(
      prisma.problemeAvis.create({ data: { problemeId: probleme.id, userId: users[0]!.id, valeur: "NON" } }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("rejects a second SolutionSupport for the same (solution, user)", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const sujet = await createDebatSujet(group.id, users[0]!.id);
    const probleme = await problemeRepo.createProbleme({ sujetId: sujet.id, authorUserId: users[0]!.id, title: "P", now: new Date() });
    const solution = await problemeRepo.createSolution({ problemeId: probleme.id, authorUserId: users[0]!.id, title: "S", now: new Date() });
    await prisma.solutionSupport.create({ data: { solutionId: solution.id, userId: users[0]!.id } });
    await expect(
      prisma.solutionSupport.create({ data: { solutionId: solution.id, userId: users[0]!.id } }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("rejects a second ChoixVote for the same (choix, user)", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const sujet = await createDebatSujet(group.id, users[0]!.id);
    const { choix } = await choixRepo.createChoix({
      sujetId: sujet.id,
      authorUserId: users[0]!.id,
      title: "Où ?",
      options: ["A", "B"],
      voteDebutAt: new Date(),
      now: new Date(),
    });
    await prisma.choixVote.create({ data: { choixId: choix.id, userId: users[0]!.id } });
    await expect(prisma.choixVote.create({ data: { choixId: choix.id, userId: users[0]!.id } })).rejects.toMatchObject({ code: "P2002" });
  });

  it("rejects a second ChoixAvisRapide for the same (choix, user)", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const sujet = await createDebatSujet(group.id, users[0]!.id);
    const { choix } = await choixRepo.createChoix({
      sujetId: sujet.id,
      authorUserId: users[0]!.id,
      title: "Où ?",
      options: ["A", "B"],
      voteDebutAt: new Date(),
      now: new Date(),
    });
    await prisma.choixAvisRapide.create({ data: { choixId: choix.id, userId: users[0]!.id, jeNeSaisPas: true } });
    await expect(
      prisma.choixAvisRapide.create({ data: { choixId: choix.id, userId: users[0]!.id, jeNeSaisPas: true } }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("rejects a second ChoixAvantageInconvenientReaction for the same (item, user)", async () => {
    const { group, users } = await createGroupWithUsers(2);
    const sujet = await createDebatSujet(group.id, users[0]!.id);
    const { choix, options } = await choixRepo.createChoix({
      sujetId: sujet.id,
      authorUserId: users[0]!.id,
      title: "Où ?",
      options: ["A", "B"],
      voteDebutAt: new Date(),
      now: new Date(),
    });
    void choix;
    const item = await choixRepo.addAvantageInconvenient({
      choixOptionId: options[0]!.id,
      authorUserId: users[0]!.id,
      type: "AVANTAGE",
      text: "x",
      now: new Date(),
    });
    await prisma.choixAvantageInconvenientReaction.create({ data: { itemId: item.id, userId: users[1]!.id, type: "D_ACCORD" } });
    await expect(
      prisma.choixAvantageInconvenientReaction.create({ data: { itemId: item.id, userId: users[1]!.id, type: "PAS_D_ACCORD" } }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("rejects a second PointAccord for the same argument", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const sujet = await createDebatSujet(group.id, users[0]!.id);
    const argument = await argumentRepo.createArgument({ sujetId: sujet.id, authorUserId: users[0]!.id, orientation: "POUR", text: "Texte" });
    await pointAccordRepo.findOrCreateEnCours(argument.id, new Date());
    await expect(prisma.pointAccord.create({ data: { argumentId: argument.id } })).rejects.toMatchObject({ code: "P2002" });
  });
});

describe("Solution.parentSolutionId — clé étrangère réellement déclarée dès cette première migration (R-745/746)", () => {
  it("rejects a Solution referencing a non-existent parentSolutionId", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const sujet = await createDebatSujet(group.id, users[0]!.id);
    const probleme = await problemeRepo.createProbleme({ sujetId: sujet.id, authorUserId: users[0]!.id, title: "P", now: new Date() });
    await expect(
      prisma.solution.create({
        data: { problemeId: probleme.id, authorUserId: users[0]!.id, title: "S", parentSolutionId: randomUUID() },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
  });

  it("accepts a Solution improving an existing one and exposes the reverse relation", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const sujet = await createDebatSujet(group.id, users[0]!.id);
    const probleme = await problemeRepo.createProbleme({ sujetId: sujet.id, authorUserId: users[0]!.id, title: "P", now: new Date() });
    const original = await problemeRepo.createSolution({ problemeId: probleme.id, authorUserId: users[0]!.id, title: "Original", now: new Date() });
    const improvement = await problemeRepo.createSolution({
      problemeId: probleme.id,
      authorUserId: users[0]!.id,
      title: "Amélioration",
      parentSolutionId: original.id,
      now: new Date(),
    });
    const withImprovements = await prisma.solution.findUnique({ where: { id: original.id }, include: { improvements: true } });
    expect(withImprovements?.improvements.map((s) => s.id)).toContain(improvement.id);
  });
});

describe("transitions optimistes persistées réellement en base — tranche 3", () => {
  it("updateProblemeStatusIfCurrent only transitions a Probleme whose status matches", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const sujet = await createDebatSujet(group.id, users[0]!.id);
    const probleme = await problemeRepo.createProbleme({ sujetId: sujet.id, authorUserId: users[0]!.id, title: "P", now: new Date() });

    const first = await problemeRepo.updateProblemeStatusIfCurrent(probleme.id, ["OUVERT"], "NON_RESOLU", { closedAt: new Date() });
    expect(first?.status).toBe("NON_RESOLU");

    // Rejeu : le statut n'est plus OUVERT, la transition ne doit pas s'appliquer une seconde fois.
    const second = await problemeRepo.updateProblemeStatusIfCurrent(probleme.id, ["OUVERT"], "RESOLU", { closedAt: new Date() });
    expect(second).toBeNull();

    const fresh = await problemeRepo.findProblemeById(probleme.id);
    expect(fresh?.status).toBe("NON_RESOLU");
  });

  it("updateChoixStatusIfCurrent only transitions a Choix whose status matches", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const sujet = await createDebatSujet(group.id, users[0]!.id);
    const { choix } = await choixRepo.createChoix({
      sujetId: sujet.id,
      authorUserId: users[0]!.id,
      title: "Où ?",
      options: ["A", "B"],
      voteDebutAt: new Date(),
      now: new Date(),
    });

    const first = await choixRepo.updateChoixStatusIfCurrent(choix.id, ["DISCUSSION"], "VOTE", { voteDeadlineAt: new Date() });
    expect(first?.status).toBe("VOTE");

    const second = await choixRepo.updateChoixStatusIfCurrent(choix.id, ["DISCUSSION"], "VOTE", { voteDeadlineAt: new Date() });
    expect(second).toBeNull();
  });

  it("validateIfCurrent only transitions a PointAccord that is still EN_COURS", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const sujet = await createDebatSujet(group.id, users[0]!.id);
    const argument = await argumentRepo.createArgument({ sujetId: sujet.id, authorUserId: users[0]!.id, orientation: "POUR", text: "Texte" });
    await pointAccordRepo.findOrCreateEnCours(argument.id, new Date());

    const snapshot = { snapshotPourDAccord: 5, snapshotPourPasDAccord: 0, snapshotContreDAccord: 5, snapshotContrePasDAccord: 0 };
    const first = await pointAccordRepo.validateIfCurrent(argument.id, users[0]!.id, new Date(), snapshot);
    expect(first?.statut).toBe("VALIDE");

    const second = await pointAccordRepo.validateIfCurrent(argument.id, users[0]!.id, new Date(), snapshot);
    expect(second).toBeNull();
  });
});
