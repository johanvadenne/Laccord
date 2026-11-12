import type { PrismaClient } from "@prisma/client";
import type { QuestionRepository } from "../domain/repositories";

export function createPrismaQuestionRepo(prisma: PrismaClient): QuestionRepository {
  return {
    async createQuestion(data) {
      return prisma.question.create({
        data: {
          sujetId: data.sujetId,
          authorUserId: data.authorUserId,
          title: data.title,
          detail: data.detail ?? null,
          createdAt: data.now,
        },
      });
    },

    async findQuestionById(id) {
      return prisma.question.findUnique({ where: { id } });
    },

    async listQuestionsForSujet(sujetId) {
      return prisma.question.findMany({ where: { sujetId }, orderBy: { createdAt: "asc" } });
    },

    async updateQuestionStatusIfCurrent(id, from, to, extra) {
      const result = await prisma.question.updateMany({
        where: { id, status: { in: from } },
        data: {
          status: to,
          ...(extra.retainedResponseId !== undefined ? { retainedResponseId: extra.retainedResponseId } : {}),
          ...(extra.closedAt !== undefined ? { closedAt: extra.closedAt } : {}),
          ...(extra.closedByUserId !== undefined ? { closedByUserId: extra.closedByUserId } : {}),
          ...(extra.closureComment !== undefined ? { closureComment: extra.closureComment } : {}),
        },
      });
      if (result.count !== 1) return null;
      return prisma.question.findUnique({ where: { id } });
    },

    async addInterest(data) {
      return prisma.questionInterest.upsert({
        where: { questionId_userId: { questionId: data.questionId, userId: data.userId } },
        create: { questionId: data.questionId, userId: data.userId, createdAt: data.now },
        update: {},
      });
    },

    async findInterest(questionId, userId) {
      return prisma.questionInterest.findUnique({ where: { questionId_userId: { questionId, userId } } });
    },

    async listInterestedUserIds(questionId) {
      const [interests, responses] = await Promise.all([
        prisma.questionInterest.findMany({ where: { questionId }, select: { userId: true } }),
        prisma.questionResponse.findMany({ where: { questionId }, select: { authorUserId: true } }),
      ]);
      const ids = new Set<string>();
      for (const i of interests) ids.add(i.userId);
      for (const r of responses) ids.add(r.authorUserId);
      return Array.from(ids);
    },

    async addResponse(data) {
      return prisma.questionResponse.create({
        data: {
          questionId: data.questionId,
          authorUserId: data.authorUserId,
          text: data.text,
          createdAt: data.now,
        },
      });
    },

    async findResponseById(id) {
      return prisma.questionResponse.findUnique({ where: { id } });
    },

    async listResponses(questionId) {
      return prisma.questionResponse.findMany({ where: { questionId }, orderBy: { createdAt: "asc" } });
    },

    async addSupport(data) {
      return prisma.questionResponseSupport.upsert({
        where: { responseId_userId: { responseId: data.responseId, userId: data.userId } },
        create: { responseId: data.responseId, userId: data.userId, createdAt: data.now },
        update: {},
      });
    },

    async findSupport(responseId, userId) {
      return prisma.questionResponseSupport.findUnique({ where: { responseId_userId: { responseId, userId } } });
    },

    async countSupportByResponse(questionId) {
      const responses = await prisma.questionResponse.findMany({ where: { questionId }, select: { id: true } });
      const tally: Record<string, number> = {};
      for (const response of responses) {
        tally[response.id] = await prisma.questionResponseSupport.count({ where: { responseId: response.id } });
      }
      return tally;
    },

    async lastActivityAt(questionId) {
      const question = await prisma.question.findUnique({ where: { id: questionId } });
      const timestamps: number[] = question ? [question.createdAt.getTime()] : [];

      const responses = await prisma.questionResponse.findMany({ where: { questionId } });
      for (const r of responses) timestamps.push(r.createdAt.getTime());

      const interests = await prisma.questionInterest.findMany({ where: { questionId } });
      for (const i of interests) timestamps.push(i.createdAt.getTime());

      const responseIds = responses.map((r) => r.id);
      if (responseIds.length > 0) {
        const supports = await prisma.questionResponseSupport.findMany({
          where: { responseId: { in: responseIds } },
        });
        for (const s of supports) timestamps.push(s.createdAt.getTime());
      }
      return new Date(Math.max(...timestamps));
    },
  };
}
