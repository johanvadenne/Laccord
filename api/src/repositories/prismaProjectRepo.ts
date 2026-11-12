import type { PrismaClient } from "@prisma/client";
import type { ProjectRepository } from "../domain/repositories";

export function createPrismaProjectRepo(prisma: PrismaClient): ProjectRepository {
  return {
    async createProject(data) {
      return prisma.project.create({
        data: {
          groupId: data.groupId,
          name: data.name,
          pourquoi: data.pourquoi ?? null,
          quoi: data.quoi ?? null,
          qui: data.qui ?? null,
          quand: data.quand ?? null,
          createdByUserId: data.createdByUserId,
        },
      });
    },

    async findProjectById(id) {
      return prisma.project.findUnique({ where: { id } });
    },

    async findProjectsByIds(groupId, ids) {
      if (ids.length === 0) return [];
      return prisma.project.findMany({ where: { groupId, id: { in: ids } } });
    },

    async listProjectsForGroup(groupId) {
      return prisma.project.findMany({ where: { groupId }, orderBy: { createdAt: "asc" } });
    },

    async closeProjectIfOpen(id, closedByUserId, now) {
      const result = await prisma.project.updateMany({
        where: { id, status: "EN_COURS" },
        data: { status: "CLOS", closedAt: now, closedByUserId },
      });
      if (result.count !== 1) return null;
      return prisma.project.findUnique({ where: { id } });
    },

    async reopenProjectIfClosed(id) {
      const result = await prisma.project.updateMany({
        where: { id, status: "CLOS" },
        data: { status: "EN_COURS", closedAt: null, closedByUserId: null },
      });
      if (result.count !== 1) return null;
      return prisma.project.findUnique({ where: { id } });
    },
  };
}
