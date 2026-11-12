import type { PrismaClient } from "@prisma/client";
import type { ChoixRepository } from "../domain/repositories";
import { assertProjectOpenForChoix } from "./projectWriteGuard";
import type { ChoixVote } from "../domain/types";

function toChoixVote(vote: { id: string; choixId: string; userId: string; lesDeuxConvient: boolean; aucuneConvient: boolean; createdAt: Date; updatedAt: Date; options: Array<{ optionId: string }> }): ChoixVote {
  return {
    id: vote.id,
    choixId: vote.choixId,
    userId: vote.userId,
    lesDeuxConvient: vote.lesDeuxConvient,
    aucuneConvient: vote.aucuneConvient,
    optionIds: vote.options.map((o) => o.optionId),
    createdAt: vote.createdAt,
    updatedAt: vote.updatedAt,
  };
}

export function createPrismaChoixRepo(prisma: PrismaClient): ChoixRepository {
  return {
    async createChoix(data) {
      const choix = await prisma.choix.create({
        data: {
          sujetId: data.sujetId,
          authorUserId: data.authorUserId,
          title: data.title,
          detail: data.detail ?? null,
          voteDebutAt: data.voteDebutAt,
          createdAt: data.now,
          options: {
            create: data.options.map((label, i) => ({ label, ordre: i, createdAt: data.now })),
          },
        },
        include: { options: true },
      });
      const { options, ...choixFields } = choix;
      return { choix: choixFields, options };
    },

    async findChoixById(id) {
      return prisma.choix.findUnique({ where: { id } });
    },

    async listChoixForSujet(sujetId) {
      return prisma.choix.findMany({ where: { sujetId }, orderBy: { createdAt: "asc" } });
    },

    async listOptions(choixId) {
      return prisma.choixOption.findMany({ where: { choixId }, orderBy: { ordre: "asc" } });
    },

    async findOptionById(optionId) {
      return prisma.choixOption.findUnique({ where: { id: optionId } });
    },

    async countOptions(choixId) {
      return prisma.choixOption.count({ where: { choixId } });
    },

    async addOption(data) {
      return prisma.choixOption.create({ data: { choixId: data.choixId, label: data.label, ordre: data.ordre } });
    },

    async updateChoixStatusIfCurrent(id, from, to, extra) {
      const result = await prisma.choix.updateMany({
        where: { id, status: { in: from } },
        data: {
          status: to,
          ...(extra.voteDeadlineAt !== undefined ? { voteDeadlineAt: extra.voteDeadlineAt } : {}),
          ...(extra.retainedOptionId !== undefined ? { retainedOptionId: extra.retainedOptionId } : {}),
          ...(extra.closedAt !== undefined ? { closedAt: extra.closedAt } : {}),
        },
      });
      if (result.count !== 1) return null;
      return prisma.choix.findUnique({ where: { id } });
    },

    async addAvantageInconvenient(data) {
      return prisma.choixAvantageInconvenient.create({
        data: {
          choixOptionId: data.choixOptionId,
          authorUserId: data.authorUserId,
          type: data.type,
          text: data.text,
          createdAt: data.now,
        },
      });
    },

    async findAvantageInconvenientById(id) {
      return prisma.choixAvantageInconvenient.findUnique({ where: { id } });
    },

    async listAvantagesInconvenientsForChoix(choixId) {
      const options = await prisma.choixOption.findMany({ where: { choixId }, select: { id: true } });
      return prisma.choixAvantageInconvenient.findMany({
        where: { choixOptionId: { in: options.map((o) => o.id) } },
        orderBy: { createdAt: "asc" },
      });
    },

    async upsertReaction(data) {
      return prisma.choixAvantageInconvenientReaction.upsert({
        where: { itemId_userId: { itemId: data.itemId, userId: data.userId } },
        create: { itemId: data.itemId, userId: data.userId, type: data.type },
        update: { type: data.type },
      });
    },

    async findReaction(itemId, userId) {
      return prisma.choixAvantageInconvenientReaction.findUnique({ where: { itemId_userId: { itemId, userId } } });
    },

    async countReactions(itemId) {
      const [dAccord, pasDAccord] = await Promise.all([
        prisma.choixAvantageInconvenientReaction.count({ where: { itemId, type: "D_ACCORD" } }),
        prisma.choixAvantageInconvenientReaction.count({ where: { itemId, type: "PAS_D_ACCORD" } }),
      ]);
      return { dAccord, pasDAccord };
    },

    async upsertAvisRapide(data) {
      return prisma.choixAvisRapide.upsert({
        where: { choixId_userId: { choixId: data.choixId, userId: data.userId } },
        create: {
          choixId: data.choixId,
          userId: data.userId,
          optionId: data.optionId,
          jeNeSaisPas: data.jeNeSaisPas,
          firstGivenAt: data.now,
          updatedAt: data.now,
        },
        update: { optionId: data.optionId, jeNeSaisPas: data.jeNeSaisPas, updatedAt: data.now },
      });
    },

    async findAvisRapide(choixId, userId) {
      return prisma.choixAvisRapide.findUnique({ where: { choixId_userId: { choixId, userId } } });
    },

    async listAvisRapideForChoix(choixId) {
      return prisma.choixAvisRapide.findMany({ where: { choixId } });
    },

    async upsertVote(data) {
      // R-758 : un vote est modifiable jusqu'à l'échéance, y compris l'ensemble
      // des options cochées en approbation — remplacement complet des lignes
      // ChoixVoteOption dans la même transaction que l'upsert du vote, pour ne
      // jamais laisser une ancienne option cochée orpheline.
      return prisma.$transaction(async (tx) => {
        // Garde atomique de clôture (SEC-5) : verrou partagé sur le projet dans la même transaction.
        await assertProjectOpenForChoix(tx, data.choixId);
        const vote = await tx.choixVote.upsert({
          where: { choixId_userId: { choixId: data.choixId, userId: data.userId } },
          create: {
            choixId: data.choixId,
            userId: data.userId,
            lesDeuxConvient: data.lesDeuxConvient,
            aucuneConvient: data.aucuneConvient,
            createdAt: data.now,
            updatedAt: data.now,
          },
          update: { lesDeuxConvient: data.lesDeuxConvient, aucuneConvient: data.aucuneConvient, updatedAt: data.now },
        });
        await tx.choixVoteOption.deleteMany({ where: { voteId: vote.id } });
        if (data.optionIds.length > 0) {
          await tx.choixVoteOption.createMany({
            data: data.optionIds.map((optionId) => ({ voteId: vote.id, optionId, createdAt: data.now })),
          });
        }
        const options = await tx.choixVoteOption.findMany({ where: { voteId: vote.id } });
        return toChoixVote({ ...vote, options });
      });
    },

    async findVote(choixId, userId) {
      const vote = await prisma.choixVote.findUnique({
        where: { choixId_userId: { choixId, userId } },
        include: { options: true },
      });
      return vote ? toChoixVote(vote) : null;
    },

    async listVotesForChoix(choixId) {
      const votes = await prisma.choixVote.findMany({ where: { choixId }, include: { options: true } });
      return votes.map(toChoixVote);
    },
  };
}
