import type { PrismaClient } from "@prisma/client";
import type { PointAccordRepository } from "../domain/repositories";

export function createPrismaPointAccordRepo(prisma: PrismaClient): PointAccordRepository {
  return {
    async findByArgumentId(argumentId) {
      return prisma.pointAccord.findUnique({ where: { argumentId } });
    },

    async listByArgumentIds(argumentIds) {
      if (argumentIds.length === 0) return [];
      return prisma.pointAccord.findMany({ where: { argumentId: { in: argumentIds } } });
    },

    async findOrCreateEnCours(argumentId, now) {
      // Idempotent : une course entre deux lectures concurrentes qui
      // détecteraient toutes deux l'éligibilité pour la première fois ne doit
      // jamais produire deux lignes (contrainte unique sur argumentId) ni
      // faire échouer l'une des deux requêtes.
      const existing = await prisma.pointAccord.findUnique({ where: { argumentId } });
      if (existing) return existing;
      try {
        return await prisma.pointAccord.create({ data: { argumentId, statut: "EN_COURS", createdAt: now } });
      } catch {
        const fresh = await prisma.pointAccord.findUnique({ where: { argumentId } });
        if (fresh) return fresh;
        throw new Error("Échec de création du point d'accord.");
      }
    },

    async validateIfCurrent(argumentId, validatedByUserId, now, snapshot) {
      const result = await prisma.pointAccord.updateMany({
        where: { argumentId, statut: "EN_COURS" },
        data: {
          statut: "VALIDE",
          validatedAt: now,
          validatedByUserId,
          snapshotPourDAccord: snapshot.snapshotPourDAccord,
          snapshotPourPasDAccord: snapshot.snapshotPourPasDAccord,
          snapshotContreDAccord: snapshot.snapshotContreDAccord,
          snapshotContrePasDAccord: snapshot.snapshotContrePasDAccord,
        },
      });
      if (result.count !== 1) return null;
      return prisma.pointAccord.findUnique({ where: { argumentId } });
    },
  };
}
