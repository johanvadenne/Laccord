import type { Prisma, PrismaClient } from "@prisma/client";
import type { SujetRepository } from "../domain/repositories";
import { assertProjectOpenForSujet } from "./projectWriteGuard";
import type { Sujet } from "../domain/types";

/** Tranche 8 : toute lecture de sujet joint la date de clôture du projet (lecture seule, R-320). */
const withProjectClosure = { project: { select: { closedAt: true } } } satisfies Prisma.SujetInclude;

function toSujet(row: Prisma.SujetGetPayload<{ include: typeof withProjectClosure }>): Sujet {
  const { project, ...sujet } = row;
  return { ...sujet, projectClosedAt: project.closedAt };
}

export function createPrismaSujetRepo(prisma: PrismaClient): SujetRepository {
  async function findById(id: string): Promise<Sujet | null> {
    const row = await prisma.sujet.findUnique({ where: { id }, include: withProjectClosure });
    return row ? toSujet(row) : null;
  }

  return {
    async createSujet(data) {
      try {
        const row = await prisma.sujet.create({
          data: {
            projectId: data.projectId,
            groupId: data.groupId,
            title: data.title,
            description: data.description,
            authorUserId: data.authorUserId,
            status: data.status,
            sourcePollId: data.sourcePollId ?? null,
          },
          include: withProjectClosure,
        });
        return toSujet(row);
      } catch (err: unknown) {
        // Clé d'idempotence déjà prise (appel parallèle ou rejeu) : le sujet existant est renvoyé.
        if (data.sourcePollId && typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002") {
          const existing = await prisma.sujet.findUnique({ where: { sourcePollId: data.sourcePollId }, include: withProjectClosure });
          if (existing) return toSujet(existing);
        }
        throw err;
      }
    },

    async findSujetById(id) {
      return findById(id);
    },

    async listVoteFinalDue(now, limit) {
      const rows = await prisma.sujet.findMany({
        where: { status: "VOTE_FINAL", voteFinalDeadline: { lte: now } },
        orderBy: [{ voteFinalDeadline: "asc" }, { id: "asc" }],
        take: limit,
        include: withProjectClosure,
      });
      return rows.map(toSujet);
    },

    async listSujetsForProject(projectId) {
      const rows = await prisma.sujet.findMany({
        where: { projectId },
        orderBy: { createdAt: "desc" },
        include: withProjectClosure,
      });
      return rows.map(toSujet);
    },

    async updateSujetStatusIfCurrent(id, from, to, extra) {
      const result = await prisma.sujet.updateMany({
        where: { id, status: { in: from } },
        data: { status: to, ...extra },
      });
      if (result.count !== 1) return null;
      return findById(id);
    },

    async countSujetsByProjectAndStatus(groupId) {
      const rows = await prisma.sujet.groupBy({
        by: ["projectId", "status"],
        where: { groupId },
        _count: { _all: true },
      });
      return rows.map((r) => ({ projectId: r.projectId, status: r.status, count: r._count._all }));
    },

    async countActiveMembers(groupId) {
      return prisma.membership.count({ where: { groupId, status: "ACTIF" } });
    },

    async updateSujetAnonymatModeIfStatusIn(sujetId, allowedStatuses, mode) {
      const result = await prisma.sujet.updateMany({
        where: { id: sujetId, status: { in: allowedStatuses } },
        data: { anonymatMode: mode },
      });
      if (result.count !== 1) return null;
      return findById(sujetId);
    },

    async upsertAvis(data) {
      return prisma.sujetAvis.upsert({
        where: { sujetId_userId: { sujetId: data.sujetId, userId: data.userId } },
        create: {
          sujetId: data.sujetId,
          userId: data.userId,
          valeur: data.valeur,
          firstGivenAt: data.now,
          updatedAt: data.now,
        },
        update: { valeur: data.valeur, updatedAt: data.now },
      });
    },

    async findAvis(sujetId, userId) {
      return prisma.sujetAvis.findUnique({ where: { sujetId_userId: { sujetId, userId } } });
    },

    async listAvisForSujet(sujetId) {
      return prisma.sujetAvis.findMany({ where: { sujetId } });
    },

    async upsertVoteInteret(data) {
      // Garde atomique de clôture (SEC-5) : verrou partagé sur le projet dans la même transaction que l écriture.
      return prisma.$transaction(async (tx) => {
        await assertProjectOpenForSujet(tx, data.sujetId);
        return tx.voteInteret.upsert({
          where: { sujetId_userId: { sujetId: data.sujetId, userId: data.userId } },
          create: {
            sujetId: data.sujetId,
            userId: data.userId,
            valeur: data.valeur,
            createdAt: data.now,
            updatedAt: data.now,
          },
          update: { valeur: data.valeur, updatedAt: data.now },
        });
      });
    },

    async findVoteInteret(sujetId, userId) {
      return prisma.voteInteret.findUnique({ where: { sujetId_userId: { sujetId, userId } } });
    },

    async listVoteInteretForSujet(sujetId) {
      return prisma.voteInteret.findMany({ where: { sujetId } });
    },

    async recordFollow(sujetId, userId) {
      await prisma.sujetSuivi.upsert({
        where: { sujetId_userId: { sujetId, userId } },
        create: { sujetId, userId },
        update: {},
      });
    },
  };
}
