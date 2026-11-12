import type { PrismaClient } from "@prisma/client";
import type { ArgumentRepository } from "../domain/repositories";

export function createPrismaArgumentRepo(prisma: PrismaClient): ArgumentRepository {
  return {
    async createArgument(data) {
      return prisma.argument.create({
        data: {
          sujetId: data.sujetId,
          authorUserId: data.authorUserId,
          orientation: data.orientation,
          text: data.text,
          detail: data.detail ?? null,
          linkedFromArgumentId: data.linkedFromArgumentId ?? null,
          estAnonyme: data.estAnonyme ?? false,
        },
      });
    },

    async setMasqueIfNotAlready(id, data) {
      const result = await prisma.argument.updateMany({
        where: { id, masqueAt: null },
        data: {
          masqueAt: data.now,
          masqueMotif: data.motif,
          masqueAutomatique: data.automatique,
          masqueByUserId: data.byUserId,
        },
      });
      const argument = await prisma.argument.findUnique({ where: { id } });
      if (!argument) throw new Error("not found");
      return { applied: result.count === 1, argument };
    },

    async retablirMasque(id) {
      return prisma.argument.update({
        where: { id },
        data: { masqueAt: null, masqueMotif: null, masqueAutomatique: false, masqueByUserId: null },
      });
    },

    async findArgumentById(id) {
      return prisma.argument.findUnique({ where: { id } });
    },

    async listArgumentsForSujet(sujetId) {
      return prisma.argument.findMany({ where: { sujetId }, orderBy: { createdAt: "asc" } });
    },

    async updateArgumentText(id, data) {
      return prisma.argument.update({ where: { id }, data: { text: data.text, detail: data.detail } });
    },

    async withdrawArgument(id, data) {
      return prisma.argument.update({
        where: { id },
        data: {
          withdrawnAt: data.withdrawnAt,
          withdrawnTextCleared: data.clearText,
          ...(data.clearText ? { text: null, detail: null } : {}),
        },
      });
    },

    async deleteArgument(id) {
      // Les réactions/réponses sont garanties absentes avant suppression (ArgumentService),
      // mais on les retire explicitement pour ne pas dépendre d'une cascade implicite.
      await prisma.argumentReaction.deleteMany({ where: { argumentId: id } });
      await prisma.argumentReply.deleteMany({ where: { argumentId: id } });
      await prisma.argument.delete({ where: { id } });
    },

    async withdrawOrDeleteArgument(id, withdrawnAt) {
      return prisma.$transaction(async (tx) => {
        // Recomptage final, à l'intérieur de la même transaction que l'écriture
        // qui suit : protège contre la course TOCTOU où une réaction ou une
        // réponse serait créée entre la décision initiale du service et cette
        // opération (sans ce recomptage, deleteArgument() perdrait silencieusement
        // cette contribution concurrente).
        const [dAccord, pasDAccord, replyCount] = await Promise.all([
          tx.argumentReaction.count({ where: { argumentId: id, type: "D_ACCORD" } }),
          tx.argumentReaction.count({ where: { argumentId: id, type: "PAS_D_ACCORD" } }),
          tx.argumentReply.count({ where: { argumentId: id } }),
        ]);
        const stillUnlocked = dAccord + pasDAccord === 0 && replyCount === 0;

        if (stillUnlocked) {
          await tx.argumentReaction.deleteMany({ where: { argumentId: id } });
          await tx.argumentReply.deleteMany({ where: { argumentId: id } });
          await tx.argument.delete({ where: { id } });
          return { deleted: true as const };
        }

        const argument = await tx.argument.update({
          where: { id },
          data: { withdrawnAt, withdrawnTextCleared: true, text: null, detail: null },
        });
        return { deleted: false as const, argument };
      });
    },

    async upsertReaction(data) {
      // R-640 (corrigé) : `camp` n'est renseigné qu'à la création de la
      // réaction, à partir de l'avis du réacteur à cet instant précis ; une
      // réaction déjà existante (changement D'accord <-> Pas d'accord) garde
      // son camp déjà figé, jamais recalculé ici.
      return prisma.argumentReaction.upsert({
        where: { argumentId_userId: { argumentId: data.argumentId, userId: data.userId } },
        create: { argumentId: data.argumentId, userId: data.userId, type: data.type, camp: data.camp },
        update: { type: data.type },
      });
    },

    async findReaction(argumentId, userId) {
      return prisma.argumentReaction.findUnique({ where: { argumentId_userId: { argumentId, userId } } });
    },

    async countReactions(argumentId) {
      const [dAccord, pasDAccord] = await Promise.all([
        prisma.argumentReaction.count({ where: { argumentId, type: "D_ACCORD" } }),
        prisma.argumentReaction.count({ where: { argumentId, type: "PAS_D_ACCORD" } }),
      ]);
      return { dAccord, pasDAccord };
    },

    async addReply(data) {
      return prisma.argumentReply.create({
        data: { argumentId: data.argumentId, authorUserId: data.authorUserId, text: data.text },
      });
    },

    async listReplies(argumentId) {
      return prisma.argumentReply.findMany({ where: { argumentId }, orderBy: { createdAt: "asc" } });
    },

    async countReplies(argumentId) {
      return prisma.argumentReply.count({ where: { argumentId } });
    },

    async listReactionsForArgument(argumentId) {
      return prisma.argumentReaction.findMany({ where: { argumentId } });
    },

    async listReactionsForArguments(argumentIds) {
      if (argumentIds.length === 0) return [];
      return prisma.argumentReaction.findMany({ where: { argumentId: { in: argumentIds } } });
    },
  };
}
