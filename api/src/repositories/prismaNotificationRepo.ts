import { Prisma, type PrismaClient } from "@prisma/client";
import type { NotificationRepository } from "../domain/repositories";

export function createPrismaNotificationRepo(prisma: PrismaClient): NotificationRepository {
  return {
    async findLatestForGroupingKey({ userId, type, groupId, sujetId }) {
      return prisma.notification.findFirst({
        where: { userId, type, groupId, sujetId },
        orderBy: { createdAt: "desc" },
      });
    },

    async create(data) {
      return prisma.notification.create({
        data: {
          userId: data.userId,
          groupId: data.groupId,
          sujetId: data.sujetId,
          type: data.type,
          titre: data.titre,
          lienUrl: data.lienUrl,
          important: data.important,
          groupedCount: 1,
          createdAt: data.now,
          updatedAt: data.now,
        },
      });
    },

    async incrementGroupIfUnread(id, data) {
      // Concurrence optimiste : n'incrémente que si la ligne est toujours non
      // lue au moment de l'écriture (même famille de garde que
      // `updateMembershipStatusIfCurrent`) — `groupedCount: { increment: 1 }`
      // est lui-même atomique côté SQL, pas de lecture-puis-écriture séparée.
      // `lienUrl` est rebasé sur l'événement le plus récent (voir doc de
      // l'interface) exactement comme `titre`/`createdAt`.
      const result = await prisma.notification.updateMany({
        where: { id, luAt: null },
        data: { titre: data.titre, lienUrl: data.lienUrl, createdAt: data.now, updatedAt: data.now, groupedCount: { increment: 1 } },
      });
      if (result.count !== 1) return null;
      return prisma.notification.findUnique({ where: { id } });
    },

    async createOrIncrementGrouped({ userId, type, groupId, sujetId, lienUrl, important, now, isGroupable, renderTitre }) {
      return prisma.$transaction(async (tx) => {
        // Verrou consultatif Postgres scopé à la clé de regroupement : toute
        // transaction concurrente appelant `createOrIncrementGrouped` pour la
        // MÊME clé (userId, type, groupId, sujetId) attend ici son tour —
        // jamais deux transactions ne peuvent lire "pas encore d'existante"
        // en même temps pour cette clé (correction de la course décrite dans
        // la doc de l'interface, revue #6). Relâché automatiquement à la fin
        // de la transaction (COMMIT ou ROLLBACK), jamais besoin de le libérer
        // explicitement. `hashtextextended` réduit la clé composite en un
        // seul entier 64 bits ; le second paramètre (seed) évite toute
        // collision avec un éventuel autre usage de verrou consultatif
        // ailleurs dans la base.
        const lockKey = `notification-grouping:${userId}:${type}:${groupId}:${sujetId ?? ""}`;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;

        const existing = await tx.notification.findFirst({
          where: { userId, type, groupId, sujetId },
          orderBy: { createdAt: "desc" },
        });

        if (existing && isGroupable(existing)) {
          const groupedCount = existing.groupedCount + 1;
          const updated = await tx.notification.updateMany({
            where: { id: existing.id, luAt: null },
            data: {
              titre: renderTitre(groupedCount),
              lienUrl,
              createdAt: now,
              updatedAt: now,
              groupedCount: { increment: 1 },
            },
          });
          // Le verrou protège contre un `emit()` concurrent sur la même clé,
          // mais pas contre un `markRead` concurrent sur CETTE ligne précise
          // (portée volontairement plus large que nécessaire) : si elle a été
          // lue entre la lecture et l'écriture ci-dessus, on retombe sur la
          // création d'une nouvelle ligne, exactement comme avant.
          if (updated.count === 1) {
            return tx.notification.findUniqueOrThrow({ where: { id: existing.id } });
          }
        }

        return tx.notification.create({
          data: {
            userId,
            groupId,
            sujetId,
            type,
            titre: renderTitre(1),
            lienUrl,
            important,
            groupedCount: 1,
            createdAt: now,
            updatedAt: now,
          },
        });
      });
    },

    async createForAnnouncementOnce({ userId, groupId, announcementId, titre, lienUrl, important, now }) {
      try {
        const notification = await prisma.notification.create({
          data: { userId, groupId, announcementId, type: "ANNONCE_PUBLIEE", titre, lienUrl, important, groupedCount: 1, createdAt: now, updatedAt: now },
        });
        return { notification, created: true };
      } catch (err: unknown) {
        // Violation de l'unicite (personne, annonce) : une diffusion precedente a deja cree cette notification.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
          const existing = await prisma.notification.findFirst({ where: { userId, announcementId } });
          if (existing) return { notification: existing, created: false };
        }
        throw err;
      }
    },

    async createOnceByKey({ userId, groupId, type, dedupKey, titre, lienUrl, important, now }) {
      try {
        const notification = await prisma.notification.create({
          data: { userId, groupId, type, dedupKey, titre, lienUrl, important, groupedCount: 1, createdAt: now, updatedAt: now },
        });
        return { notification, created: true };
      } catch (err: unknown) {
        // Violation de l'unicité (personne, clé) : une diffusion précédente a déjà créé cette notification.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
          const existing = await prisma.notification.findFirst({ where: { userId, dedupKey } });
          if (existing) return { notification: existing, created: false };
        }
        throw err;
      }
    },

    async findById(id) {
      return prisma.notification.findUnique({ where: { id } });
    },

    async listForUser(userId, groupId, page) {
      return prisma.notification.findMany({
        where: { userId, ...(groupId ? { groupId } : {}) },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        ...(page ? { take: page.limit, skip: page.offset } : {}),
      });
    },

    async countForUser(userId, groupId) {
      return prisma.notification.count({ where: { userId, ...(groupId ? { groupId } : {}) } });
    },

    async markAllReadForActiveMemberships(userId, now) {
      // Une seule instruction : « membre ACTIF et non suspendu » est évalué dans le même UPDATE (pas de lecture des adhésions, pas de N+1).
      // Un seul passage : deux appels simultanés ne marquent jamais deux fois la même ligne (luAt IS NULL est relu sous verrou de ligne).
      return prisma.$executeRaw`
        UPDATE "notifications" n SET "luAt" = (${now}::timestamptz AT TIME ZONE 'UTC')
        WHERE n."userId" = ${userId} AND n."luAt" IS NULL
          AND EXISTS (SELECT 1 FROM "memberships" m WHERE m."userId" = n."userId" AND m."groupId" = n."groupId" AND m."status" = 'ACTIF')
          AND NOT EXISTS (
            SELECT 1 FROM "sanctions" sa
            WHERE sa."groupId" = n."groupId" AND sa."userId" = n."userId" AND sa."niveau" = 'SUSPENSION'
              AND sa."expireAt" > (${now}::timestamptz AT TIME ZONE 'UTC'))`;
    },

    async countUnreadForUser(userId) {
      return prisma.notification.count({ where: { userId, luAt: null } });
    },

    async markReadIfOwned(id, userId, now) {
      const result = await prisma.notification.updateMany({
        where: { id, userId, luAt: null },
        data: { luAt: now },
      });
      if (result.count !== 1) return null;
      return prisma.notification.findUnique({ where: { id } });
    },

    async markAllReadForUser(userId, now, groupId, excludeGroupIds) {
      // R-1603 : "Tout lire" protégé contre la double exécution concurrente —
      // `updateMany` conditionnel sur `luAt IS NULL`, un second appel
      // simultané ne marque que ce qui est encore non lu à son propre
      // instant d'exécution (compte renvoyé = lignes effectivement touchées
      // par CET appel, jamais un recomptage après coup).
      // `excludeGroupIds` (itération 2, Bug Critique #1) : n'a d'effet que
      // pour la portée globale (`groupId` absent) — voir doc de l'interface.
      const groupFilter = groupId
        ? { groupId }
        : excludeGroupIds && excludeGroupIds.length > 0
          ? { groupId: { notIn: excludeGroupIds } }
          : {};
      const result = await prisma.notification.updateMany({
        where: { userId, luAt: null, ...groupFilter },
        data: { luAt: now },
      });
      return result.count;
    },

    async markTypeReadForGroup(groupId, type, now) {
      const result = await prisma.notification.updateMany({ where: { groupId, type, luAt: null }, data: { luAt: now } });
      return result.count;
    },

    async getPreference(userId) {
      return prisma.notificationPreference.findUnique({ where: { userId } });
    },

    async upsertPreference(userId, canalEmail, now) {
      return prisma.notificationPreference.upsert({
        where: { userId },
        create: { userId, canalEmail, createdAt: now, updatedAt: now },
        update: { canalEmail, updatedAt: now },
      });
    },

    async getGroupPreference(userId, groupId) {
      return prisma.groupNotificationPreference.findUnique({ where: { userId_groupId: { userId, groupId } } });
    },

    async listGroupPreferencesForUser(userId) {
      return prisma.groupNotificationPreference.findMany({ where: { userId } });
    },

    async upsertGroupPreference(userId, groupId, mode, now) {
      return prisma.groupNotificationPreference.upsert({
        where: { userId_groupId: { userId, groupId } },
        create: { userId, groupId, mode, createdAt: now, updatedAt: now },
        update: { mode, updatedAt: now },
      });
    },

    async markEmailSent(id, now) {
      await prisma.notification.update({ where: { id }, data: { emailEnvoyeAt: now } });
    },
  };
}
