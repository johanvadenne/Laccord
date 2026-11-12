import type { PrismaClient } from "@prisma/client";
import type { ProblemeRepository } from "../domain/repositories";

export function createPrismaProblemeRepo(prisma: PrismaClient): ProblemeRepository {
  return {
    async createProbleme(data) {
      return prisma.probleme.create({
        data: {
          sujetId: data.sujetId,
          authorUserId: data.authorUserId,
          title: data.title,
          detail: data.detail ?? null,
          createdAt: data.now,
        },
      });
    },

    async findProblemeById(id) {
      return prisma.probleme.findUnique({ where: { id } });
    },

    async listProblemesForSujet(sujetId) {
      return prisma.probleme.findMany({ where: { sujetId }, orderBy: { createdAt: "asc" } });
    },

    async updateProblemeStatusIfCurrent(id, from, to, extra) {
      const result = await prisma.probleme.updateMany({
        where: { id, status: { in: from } },
        data: {
          status: to,
          ...(extra.retainedSolutionId !== undefined ? { retainedSolutionId: extra.retainedSolutionId } : {}),
          ...(extra.closedAt !== undefined ? { closedAt: extra.closedAt } : {}),
          ...(extra.closedByUserId !== undefined ? { closedByUserId: extra.closedByUserId } : {}),
          ...(extra.closureComment !== undefined ? { closureComment: extra.closureComment } : {}),
        },
      });
      if (result.count !== 1) return null;
      return prisma.probleme.findUnique({ where: { id } });
    },

    async upsertAvis(data) {
      return prisma.problemeAvis.upsert({
        where: { problemeId_userId: { problemeId: data.problemeId, userId: data.userId } },
        create: { problemeId: data.problemeId, userId: data.userId, valeur: data.valeur, firstGivenAt: data.now, updatedAt: data.now },
        update: { valeur: data.valeur, updatedAt: data.now },
      });
    },

    async findAvis(problemeId, userId) {
      return prisma.problemeAvis.findUnique({ where: { problemeId_userId: { problemeId, userId } } });
    },

    async listAvisForProbleme(problemeId) {
      return prisma.problemeAvis.findMany({ where: { problemeId } });
    },

    async createSolution(data) {
      return prisma.solution.create({
        data: {
          problemeId: data.problemeId,
          authorUserId: data.authorUserId,
          title: data.title,
          detail: data.detail ?? null,
          parentSolutionId: data.parentSolutionId ?? null,
          createdAt: data.now,
        },
      });
    },

    async findSolutionById(id) {
      return prisma.solution.findUnique({ where: { id } });
    },

    async listSolutionsForProbleme(problemeId) {
      return prisma.solution.findMany({ where: { problemeId }, orderBy: { createdAt: "asc" } });
    },

    async addSupport(data) {
      return prisma.solutionSupport.upsert({
        where: { solutionId_userId: { solutionId: data.solutionId, userId: data.userId } },
        create: { solutionId: data.solutionId, userId: data.userId, createdAt: data.now },
        update: {},
      });
    },

    async findSupport(solutionId, userId) {
      return prisma.solutionSupport.findUnique({ where: { solutionId_userId: { solutionId, userId } } });
    },

    async countSupportBySolution(problemeId) {
      const solutions = await prisma.solution.findMany({ where: { problemeId }, select: { id: true } });
      const tally: Record<string, number> = {};
      for (const solution of solutions) {
        tally[solution.id] = await prisma.solutionSupport.count({ where: { solutionId: solution.id } });
      }
      return tally;
    },

    async addReply(data) {
      return prisma.solutionReply.create({
        data: { solutionId: data.solutionId, authorUserId: data.authorUserId, text: data.text, createdAt: data.now },
      });
    },

    async listReplies(solutionId) {
      return prisma.solutionReply.findMany({ where: { solutionId }, orderBy: { createdAt: "asc" } });
    },

    async lastActivityAt(problemeId) {
      const probleme = await prisma.probleme.findUnique({ where: { id: problemeId } });
      const timestamps: number[] = probleme ? [probleme.createdAt.getTime()] : [];

      const avisList = await prisma.problemeAvis.findMany({ where: { problemeId } });
      for (const a of avisList) timestamps.push(a.updatedAt.getTime());

      const solutions = await prisma.solution.findMany({ where: { problemeId } });
      for (const s of solutions) timestamps.push(s.createdAt.getTime());
      const solutionIds = solutions.map((s) => s.id);

      if (solutionIds.length > 0) {
        const supports = await prisma.solutionSupport.findMany({ where: { solutionId: { in: solutionIds } } });
        for (const sup of supports) timestamps.push(sup.createdAt.getTime());
        const replies = await prisma.solutionReply.findMany({ where: { solutionId: { in: solutionIds } } });
        for (const r of replies) timestamps.push(r.createdAt.getTime());
      }
      return new Date(Math.max(...timestamps));
    },
  };
}
