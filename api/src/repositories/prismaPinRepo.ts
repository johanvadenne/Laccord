import type { PrismaClient } from "@prisma/client";
import type { PinMoveOutcome, PinRepository } from "../domain/repositories";
import { lockUserPins, renumberPins } from "./pinLock";

/**
 * Épingles de groupes (tranche 8). Toute écriture se fait dans une transaction
 * sous un verrou consultatif par utilisateur : les positions d'un utilisateur
 * restent une suite dense 0..n-1 même avec des requêtes concurrentes (deux
 * « Monter » simultanés, épingler pendant qu'on déplace, etc.).
 */
export function createPrismaPinRepo(prisma: PrismaClient): PinRepository {
  return {
    async listForUser(userId) {
      return prisma.groupPin.findMany({ where: { userId }, orderBy: { position: "asc" } });
    },

    async pinToTop(userId, groupId, now) {
      return prisma.$transaction(async (tx) => {
        await lockUserPins(tx, userId);
        // L'appartenance est vérifiée SOUS le verrou : un départ concurrent (qui retire l'épingle
        // sous le même verrou, après avoir passé le membership à PARTI) ne laisse pas d'épingle orpheline.
        const membership = await tx.membership.findUnique({ where: { userId_groupId: { userId, groupId } } });
        if (!membership || (membership.status !== "ACTIF" && membership.status !== "SUSPENDU")) return null;
        const existing = await tx.groupPin.findUnique({ where: { userId_groupId: { userId, groupId } } });
        if (existing) return existing;
        await tx.groupPin.updateMany({ where: { userId }, data: { position: { increment: 1 } } });
        return tx.groupPin.create({ data: { userId, groupId, position: 0, createdAt: now } });
      });
    },

    async unpin(userId, groupId) {
      return prisma.$transaction(async (tx) => {
        await lockUserPins(tx, userId);
        const result = await tx.groupPin.deleteMany({ where: { userId, groupId } });
        if (result.count === 0) return false;
        await renumberPins(tx, userId);
        return true;
      });
    },

    async move(userId, groupId, direction): Promise<PinMoveOutcome> {
      return prisma.$transaction(async (tx) => {
        await lockUserPins(tx, userId);
        const pins = await tx.groupPin.findMany({ where: { userId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
        const index = pins.findIndex((p) => p.groupId === groupId);
        if (index < 0) return "NOT_PINNED";
        const target = direction === "UP" ? index - 1 : index + 1;
        if (target < 0 || target >= pins.length) return "AT_BOUNDARY";
        // On échange dans le TABLEAU puis on réécrit les positions par index : cela répare aussi
        // d'éventuels trous ou doublons de positions (au lieu d'échanger deux valeurs corrompues).
        const reordered = [...pins];
        [reordered[index], reordered[target]] = [reordered[target]!, reordered[index]!];
        for (const [position, pin] of reordered.entries()) {
          if (pin.position !== position) await tx.groupPin.update({ where: { id: pin.id }, data: { position } });
        }
        return "MOVED";
      });
    },

    async pruneOrphans(userId) {
      return prisma.$transaction(async (tx) => {
        await lockUserPins(tx, userId);
        const removed = await tx.$executeRaw`
          DELETE FROM "group_pins" gp
          WHERE gp."userId" = ${userId}
            AND NOT EXISTS (
              SELECT 1 FROM "memberships" m
              WHERE m."userId" = gp."userId" AND m."groupId" = gp."groupId" AND m."status" IN ('ACTIF', 'SUSPENDU')
            )`;
        if (removed > 0) await renumberPins(tx, userId);
        return removed;
      });
    },
  };
}
