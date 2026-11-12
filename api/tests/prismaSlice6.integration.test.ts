import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { createNotificationService } from "../src/domain/notificationService";
import type { AuthRepository } from "../src/domain/repositories";
import { createPrismaNotificationRepo } from "../src/repositories/prismaNotificationRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryNotificationMail } from "./support/memoryNotificationMail";
import { MemoryRealtime } from "./support/memoryRealtime";

/**
 * Tests d'intégration contre la base Postgres réelle (tranche 6) : vérifie
 * la contrainte d'unicité (userId, groupId) sur les préférences par groupe,
 * le marquage "Tout lire" protégé contre une double exécution concurrente
 * réelle (même principe que `setMasqueIfNotAlready` en tranche 5), et le
 * regroupement anti-saturation (R-1610/1611) rejoué contre la vraie table.
 */
const prisma = new PrismaClient();
const notificationRepo = createPrismaNotificationRepo(prisma);

async function createGroupWithUser() {
  const group = await prisma.group.create({ data: { name: `Village-${randomUUID()}` } });
  const user = await prisma.user.create({ data: { email: `${randomUUID()}@example.org` } });
  await prisma.membership.create({ data: { userId: user.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" } });
  return { group, user };
}

afterAll(async () => {
  await prisma.$disconnect();
});

describe("GroupNotificationPreference — contrainte d'unicité (userId, groupId)", () => {
  it("upsertGroupPreference ne crée jamais deux lignes pour le même (userId, groupId)", async () => {
    const { group, user } = await createGroupWithUser();
    const now = new Date();

    const first = await notificationRepo.upsertGroupPreference(user.id, group.id, "AUCUNE", now);
    const second = await notificationRepo.upsertGroupPreference(user.id, group.id, "IMPORTANTES", now);

    expect(first.id).toBe(second.id);
    const rows = await prisma.groupNotificationPreference.findMany({ where: { userId: user.id, groupId: group.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.mode).toBe("IMPORTANTES");
  });
});

describe("markAllReadForUser — protégé contre la double exécution concurrente (réel, DB)", () => {
  it("ne compte jamais une même ligne deux fois quand deux appels sont lancés en parallèle", async () => {
    const { group, user } = await createGroupWithUser();
    const now = new Date();
    for (let i = 0; i < 5; i++) {
      await notificationRepo.create({
        userId: user.id,
        groupId: group.id,
        sujetId: null,
        type: "SANCTION_APPLIQUEE",
        titre: `Notification ${i}`,
        lienUrl: "/moderation",
        important: true,
        now,
      });
    }

    const [countA, countB] = await Promise.all([
      notificationRepo.markAllReadForUser(user.id, now),
      notificationRepo.markAllReadForUser(user.id, now),
    ]);

    expect(countA + countB).toBe(5);
    expect(await notificationRepo.countUnreadForUser(user.id)).toBe(0);
  });

  it("excludeGroupIds (Bug Critique #1, itération 2) exclut réellement un groupe de la portée globale, en SQL réel", async () => {
    const { group: groupA, user } = await createGroupWithUser();
    const groupB = await prisma.group.create({ data: { name: `Village-${randomUUID()}` } });
    await prisma.membership.create({ data: { userId: user.id, groupId: groupB.id, role: "MEMBRE", status: "ACTIF" } });
    const now = new Date();

    await notificationRepo.create({
      userId: user.id,
      groupId: groupA.id,
      sujetId: null,
      type: "SANCTION_APPLIQUEE",
      titre: "Notification dans A (groupe suspendu)",
      lienUrl: "/moderation",
      important: true,
      now,
    });
    await notificationRepo.create({
      userId: user.id,
      groupId: groupB.id,
      sujetId: null,
      type: "SANCTION_APPLIQUEE",
      titre: "Notification dans B (groupe actif)",
      lienUrl: "/moderation",
      important: true,
      now,
    });

    const count = await notificationRepo.markAllReadForUser(user.id, now, null, [groupA.id]);

    expect(count).toBe(1);
    const inA = await prisma.notification.findFirst({ where: { userId: user.id, groupId: groupA.id } });
    const inB = await prisma.notification.findFirst({ where: { userId: user.id, groupId: groupB.id } });
    expect(inA!.luAt).toBeNull();
    expect(inB!.luAt).not.toBeNull();
  });
});

describe("Regroupement (R-1610/1611) — rejoué contre la vraie table", () => {
  it("incrementGroupIfUnread renvoie null si la notification a déjà été lue entre-temps", async () => {
    const { group, user } = await createGroupWithUser();
    const now = new Date();
    const notification = await notificationRepo.create({
      userId: user.id,
      groupId: group.id,
      sujetId: null,
      type: "REPONSE_CONTRIBUTION",
      titre: "Première réponse",
      lienUrl: "/sujets/sujet-inconnu",
      important: true,
      now,
    });

    await notificationRepo.markReadIfOwned(notification.id, user.id, now);

    const result = await notificationRepo.incrementGroupIfUnread(notification.id, {
      titre: "2 nouvelles réponses",
      lienUrl: notification.lienUrl,
      now,
    });
    expect(result).toBeNull();
  });

  it("incrementGroupIfUnread met aussi à jour lienUrl vers le lien le plus récent (Bug Majeur #1, itération 1)", async () => {
    const { group, user } = await createGroupWithUser();
    const now = new Date();
    const notification = await notificationRepo.create({
      userId: user.id,
      groupId: group.id,
      sujetId: null,
      type: "REPONSE_CONTRIBUTION",
      titre: "Eval B a répondu à votre contribution.",
      lienUrl: "/sujets/sujet-1#argument-X",
      important: true,
      now,
    });

    const updated = await notificationRepo.incrementGroupIfUnread(notification.id, {
      titre: "2 nouvelles réponses",
      lienUrl: "/sujets/sujet-1#argument-Y",
      now,
    });

    expect(updated).not.toBeNull();
    expect(updated!.lienUrl).toBe("/sujets/sujet-1#argument-Y");
    const persisted = await notificationRepo.findById(notification.id);
    expect(persisted!.lienUrl).toBe("/sujets/sujet-1#argument-Y");
  });

  it("findLatestForGroupingKey distingue deux groupes différents même avec sujetId = null", async () => {
    const { group: groupA, user } = await createGroupWithUser();
    const groupB = await prisma.group.create({ data: { name: `Village-${randomUUID()}` } });
    await prisma.membership.create({ data: { userId: user.id, groupId: groupB.id, role: "MEMBRE", status: "ACTIF" } });
    const now = new Date();

    await notificationRepo.create({
      userId: user.id,
      groupId: groupA.id,
      sujetId: null,
      type: "NOUVELLE_DEMANDE_ADHESION",
      titre: "Demande dans A",
      lienUrl: "/moderation",
      important: true,
      now,
    });

    const found = await notificationRepo.findLatestForGroupingKey({
      userId: user.id,
      type: "NOUVELLE_DEMANDE_ADHESION",
      groupId: groupB.id,
      sujetId: null,
    });
    expect(found).toBeNull();
  });
});

describe("Regroupement — course réelle sur deux emit() concurrents (revue #6, itération 3)", () => {
  it("deux emit() strictement concurrents pour la même clé de regroupement ne produisent qu'UNE notification groupée, jamais deux", async () => {
    const { group, user } = await createGroupWithUser();
    const actorA = await prisma.user.create({ data: { email: `${randomUUID()}@example.org` } });
    const actorB = await prisma.user.create({ data: { email: `${randomUUID()}@example.org` } });

    // `emit()` n'a besoin de `groupRepo` que pour markRead/markAllRead/
    // setGroupPreference, jamais pour émettre : un faux dépôt vide suffit
    // ici, c'est `notificationRepo` (le vrai, contre Postgres) qui porte la
    // correction testée.
    const groupRepo = new MemoryGroupRepo();
    const mail = new MemoryNotificationMail();
    const realtime = new MemoryRealtime();
    const authRepo: Pick<AuthRepository, "findUserById"> = {
      async findUserById(id: string) {
        if (id === user.id) return user as unknown as Awaited<ReturnType<AuthRepository["findUserById"]>>;
        if (id === actorA.id) return actorA as unknown as Awaited<ReturnType<AuthRepository["findUserById"]>>;
        if (id === actorB.id) return actorB as unknown as Awaited<ReturnType<AuthRepository["findUserById"]>>;
        return null;
      },
    };
    const service = createNotificationService({
      groupRepo,
      notificationRepo,
      authRepo,
      mail,
      realtime,
      webBaseUrl: "http://localhost:3000",
    });

    const now = new Date();
    const emitOnce = (actorUserId: string) =>
      service.emit({
        type: "REPONSE_CONTRIBUTION",
        actorUserId,
        recipientUserIds: [user.id],
        groupId: group.id,
        sujetId: null,
        lienUrl: `/sujets/sujet-course-1#argument-${actorUserId}`,
        important: true,
        context: { sujetTitle: "Course de regroupement" },
        now,
      });

    // Lancés réellement en parallèle (Promise.all, pas en séquence) : avant
    // la correction, chacun pouvait lire "pas encore de notification
    // existante" avant que l'autre n'ait écrit la sienne, créant deux lignes
    // séparées au lieu d'une seule regroupée.
    await Promise.all([emitOnce(actorA.id), emitOnce(actorB.id)]);

    const notifications = await prisma.notification.findMany({
      where: { userId: user.id, groupId: group.id, sujetId: null, type: "REPONSE_CONTRIBUTION" },
    });

    expect(notifications).toHaveLength(1);
    expect(notifications[0]!.groupedCount).toBe(2);
  });
});
