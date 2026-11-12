import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { createPrismaArgumentRepo } from "../src/repositories/prismaArgumentRepo";
import { createPrismaGroupRepo } from "../src/repositories/prismaGroupRepo";
import { createPrismaModerationRepo } from "../src/repositories/prismaModerationRepo";
import { createPrismaProjectRepo } from "../src/repositories/prismaProjectRepo";
import { createPrismaSujetRepo } from "../src/repositories/prismaSujetRepo";

/**
 * Tests d'intégration contre la base Postgres réelle (tranche 5) : vérifie
 * la contrainte d'unicité du signalement, le masquage automatique protégé
 * contre une double exécution concurrente réelle (pas seulement en mémoire,
 * voir prismaSlice4.integration.test.ts pour le même principe appliqué à
 * `upsertInscriptionIfRoom`), l'attribution race-safe d'un pseudonyme, et la
 * garde centrale "membre Actif suspendu" dans `GroupRepository.findMembership`.
 */
const prisma = new PrismaClient();
const groupRepo = createPrismaGroupRepo(prisma);
const projectRepo = createPrismaProjectRepo(prisma);
const sujetRepo = createPrismaSujetRepo(prisma);
const argumentRepo = createPrismaArgumentRepo(prisma);
const moderationRepo = createPrismaModerationRepo(prisma);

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

async function createDebatSujetWithArgument(groupId: string, authorUserId: string) {
  const project = await projectRepo.createProject({ groupId, name: "Projet", createdByUserId: authorUserId });
  const sujet = await sujetRepo.createSujet({ projectId: project.id, groupId, title: "T", description: "D", authorUserId, status: "DEBAT" });
  const argument = await argumentRepo.createArgument({ sujetId: sujet.id, authorUserId, orientation: "POUR", text: "texte" });
  return { sujet, argument };
}

afterAll(async () => {
  await prisma.$disconnect();
});

describe("Signalement — contrainte d'unicité en base (R-1250)", () => {
  it("rejects a second signalement of the same content by the same reporter", async () => {
    const { group, users } = await createGroupWithUsers(2);
    const { argument } = await createDebatSujetWithArgument(group.id, users[0]!.id);

    await moderationRepo.createSignalement({
      contentType: "ARGUMENT",
      contentId: argument.id,
      groupId: group.id,
      reporterUserId: users[1]!.id,
      motif: "INSULTE",
      commentaire: null,
      now: new Date(),
    });

    await expect(
      moderationRepo.createSignalement({
        contentType: "ARGUMENT",
        contentId: argument.id,
        groupId: group.id,
        reporterUserId: users[1]!.id,
        motif: "AUTRE",
        commentaire: null,
        now: new Date(),
      }),
    ).rejects.toThrow(/UNIQUE_CONSTRAINT/);
  });
});

describe("setMasqueIfNotAlready — masquage automatique protégé contre une double exécution concurrente (réel, DB)", () => {
  it("applies exactly once when raced concurrently", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const { argument } = await createDebatSujetWithArgument(group.id, users[0]!.id);

    const now = new Date();
    // Deux appels réellement lancés en parallèle (pas en séquence) : seul le
    // premier `updateMany` conditionnel (masqueAt IS NULL) doit matcher une
    // ligne ; Postgres garantit l'atomicité de chaque UPDATE, donc aucune
    // fenêtre artificielle n'est nécessaire ici (contrairement au
    // SELECT-puis-UPDATE de upsertInscriptionIfRoom en tranche 4).
    const [a, b] = await Promise.all([
      argumentRepo.setMasqueIfNotAlready(argument.id, { motif: "Masquage auto (A)", automatique: true, byUserId: null, now }),
      argumentRepo.setMasqueIfNotAlready(argument.id, { motif: "Masquage auto (B)", automatique: true, byUserId: null, now }),
    ]);
    const appliedCount = [a.applied, b.applied].filter(Boolean).length;
    expect(appliedCount).toBe(1);

    const persisted = await prisma.argument.findUnique({ where: { id: argument.id } });
    expect(persisted?.masqueAt).not.toBeNull();
    // Le motif gagnant doit être celui du seul appel réellement appliqué.
    const winningMotif = a.applied ? "Masquage auto (A)" : "Masquage auto (B)";
    expect(persisted?.masqueMotif).toBe(winningMotif);
  });

  it("retablirMasque clears the masque fields", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const { argument } = await createDebatSujetWithArgument(group.id, users[0]!.id);
    await argumentRepo.setMasqueIfNotAlready(argument.id, { motif: "motif", automatique: false, byUserId: users[0]!.id, now: new Date() });
    const restored = await argumentRepo.retablirMasque(argument.id);
    expect(restored.masqueAt).toBeNull();
    expect(restored.masqueAutomatique).toBe(false);
  });
});

describe("findOrCreatePseudonyme — attribution race-safe par sujet (R-120)", () => {
  it("assigns distinct, stable pseudonyme numbers to two users racing concurrently", async () => {
    const { group, users } = await createGroupWithUsers(2);
    const { sujet } = await createDebatSujetWithArgument(group.id, users[0]!.id);
    const now = new Date();

    const [p1, p2] = await Promise.all([
      moderationRepo.findOrCreatePseudonyme(sujet.id, users[0]!.id, now),
      moderationRepo.findOrCreatePseudonyme(sujet.id, users[1]!.id, now),
    ]);
    expect(p1.numero).not.toBe(p2.numero);
    expect(new Set([p1.numero, p2.numero]).size).toBe(2);

    // Un second appel pour le même utilisateur renvoie le même numéro (R-120 : stable).
    const again = await moderationRepo.findOrCreatePseudonyme(sujet.id, users[0]!.id, now);
    expect(again.numero).toBe(p1.numero);
  });
});

describe("GroupRepository.findMembership — garde centrale membre Actif suspendu (R-131)", () => {
  it("reports a member as SUSPENDU while an active Suspension sanction exists, then ACTIF again after it expires", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const admin = await prisma.user.create({ data: { email: `${randomUUID()}@example.org` } });
    await prisma.membership.create({ data: { userId: admin.id, groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" } });

    const now = new Date("2026-01-01T10:00:00Z");
    await moderationRepo.createSanction({
      groupId: group.id,
      userId: users[0]!.id,
      niveau: "SUSPENSION",
      motif: "Récidive",
      dureeJours: 7,
      sujetId: null,
      expireAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
      appliedByUserId: admin.id,
      now,
    });

    const during = await groupRepo.findMembership(users[0]!.id, group.id, now);
    expect(during?.status).toBe("SUSPENDU");

    const after = await groupRepo.findMembership(users[0]!.id, group.id, new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000));
    expect(after?.status).toBe("ACTIF");
  });

  it("excludeMembership transitions ACTIF -> PARTI with exclu=true, and is a no-op if already PARTI", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const membership = await prisma.membership.findFirstOrThrow({ where: { userId: users[0]!.id, groupId: group.id } });

    const excluded = await groupRepo.excludeMembership(membership.id, new Date());
    expect(excluded?.status).toBe("PARTI");
    expect(excluded?.exclu).toBe(true);

    const again = await groupRepo.excludeMembership(membership.id, new Date());
    expect(again).toBeNull();
  });
});
