import type { Prisma, PrismaClient } from "@prisma/client";
import type { ModerationJournalEntry } from "../domain/types";
import type { ModerationRepository } from "../domain/repositories";

function isUniqueConstraintError(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && err.code === "P2002";
}

/**
 * `resumeJson` est toujours écrit comme un objet (jamais `null`/un tableau,
 * voir `moderationService.ts`) ; cette conversion est donc sûre et n'a rien
 * à voir avec un cast générique sur un code d'erreur HTTP (cf. revue
 * sécurité, point 4) — Prisma type simplement son côté lecture en
 * `Prisma.JsonValue` (union large) plutôt qu'en objet précis.
 */
function toResumeJson(value: Prisma.JsonValue): Record<string, unknown> {
  return value as Record<string, unknown>;
}

function toJournalEntry(row: {
  id: string;
  groupId: string;
  type: ModerationJournalEntry["type"];
  authorUserId: string;
  resumeJson: Prisma.JsonValue;
  createdAt: Date;
}): ModerationJournalEntry {
  return { ...row, resumeJson: toResumeJson(row.resumeJson) };
}

export function createPrismaModerationRepo(prisma: PrismaClient): ModerationRepository {
  return {
    async findPseudonyme(sujetId, userId) {
      return prisma.sujetPseudonyme.findUnique({ where: { sujetId_userId: { sujetId, userId } } });
    },

    async findOrCreatePseudonyme(sujetId, userId, now) {
      const existing = await prisma.sujetPseudonyme.findUnique({ where: { sujetId_userId: { sujetId, userId } } });
      if (existing) return existing;

      // R-120 : numéro incrémental par sujet, attribué au premier besoin.
      // Race-safe : si deux contributions anonymes concurrentes (utilisateurs
      // différents) du même sujet calculent le même "prochain numéro", la
      // contrainte d'unicité (sujetId, numero) fait échouer l'une des deux
      // créations ; on retente alors avec un numéro recalculé plutôt que de
      // renvoyer une erreur à l'appelant (même famille de garde que
      // `upsertInscriptionIfRoom`, tranche 4).
      for (let attempt = 0; attempt < 5; attempt++) {
        const count = await prisma.sujetPseudonyme.count({ where: { sujetId } });
        try {
          return await prisma.sujetPseudonyme.create({
            data: { sujetId, userId, numero: count + 1, createdAt: now },
          });
        } catch (err) {
          if (!isUniqueConstraintError(err)) throw err;
          const concurrent = await prisma.sujetPseudonyme.findUnique({ where: { sujetId_userId: { sujetId, userId } } });
          if (concurrent) return concurrent;
          // Collision sur (sujetId, numero) causée par un autre utilisateur : retente.
        }
      }
      throw new Error("findOrCreatePseudonyme: trop de tentatives concurrentes.");
    },

    async createSignalement(data) {
      try {
        return await prisma.signalement.create({
          data: {
            contentType: data.contentType,
            contentId: data.contentId,
            groupId: data.groupId,
            reporterUserId: data.reporterUserId,
            motif: data.motif,
            commentaire: data.commentaire,
            createdAt: data.now,
          },
        });
      } catch (err) {
        if (isUniqueConstraintError(err)) {
          throw new Error("UNIQUE_CONSTRAINT: (contentType, contentId, reporterUserId) already exists");
        }
        throw err;
      }
    },

    async countReportersForContent(contentType, contentId) {
      return prisma.signalement.count({ where: { contentType, contentId } });
    },

    async findSignalementById(id) {
      return prisma.signalement.findUnique({ where: { id } });
    },

    async listSignalementsForContent(contentType, contentId) {
      return prisma.signalement.findMany({ where: { contentType, contentId }, orderBy: { createdAt: "asc" } });
    },

    async listSignalementsForGroup(groupId, statut) {
      return prisma.signalement.findMany({
        where: { groupId, ...(statut ? { statut } : {}) },
        orderBy: { createdAt: "desc" },
      });
    },

    async markSignalementTraiteIfPending(id, data) {
      const result = await prisma.signalement.updateMany({
        where: { id, statut: "EN_ATTENTE" },
        data: { statut: "TRAITE", actionPrise: data.actionPrise, traiteByUserId: data.traiteByUserId, traiteAt: data.now },
      });
      if (result.count !== 1) return null;
      return prisma.signalement.findUnique({ where: { id } });
    },

    async revealIdentiteIfNotAlready(id, byUserId, now) {
      const result = await prisma.signalement.updateMany({
        where: { id, identiteReveleeAt: null },
        data: { identiteReveleeAt: now, identiteReveleeByUserId: byUserId },
      });
      if (result.count !== 1) {
        // Déjà révélé (ou introuvable) : renvoie l'état actuel de façon idempotente.
        return prisma.signalement.findUnique({ where: { id } });
      }
      return prisma.signalement.findUnique({ where: { id } });
    },

    async createSanction(data) {
      return prisma.sanction.create({
        data: {
          groupId: data.groupId,
          userId: data.userId,
          niveau: data.niveau,
          motif: data.motif,
          dureeJours: data.dureeJours,
          sujetId: data.sujetId,
          expireAt: data.expireAt,
          appliedByUserId: data.appliedByUserId,
          createdAt: data.now,
        },
      });
    },

    async findSanctionById(id) {
      return prisma.sanction.findUnique({ where: { id } });
    },

    async listSanctionsForGroup(groupId) {
      return prisma.sanction.findMany({ where: { groupId }, orderBy: { createdAt: "desc" } });
    },

    async listSanctionsForUser(userId, groupId) {
      return prisma.sanction.findMany({ where: { userId, groupId }, orderBy: { createdAt: "desc" } });
    },

    async findActiveRestriction(userId, sujetId, now) {
      return prisma.sanction.findFirst({
        where: { userId, sujetId, niveau: "RESTRICTION", expireAt: { gt: now } },
      });
    },

    async fileContestationIfNone(id, data) {
      const result = await prisma.sanction.updateMany({
        where: { id, contestationStatut: "AUCUNE" },
        data: { contestationStatut: "EN_ATTENTE", contestationCommentaire: data.commentaire, contestationAt: data.now },
      });
      if (result.count !== 1) return null;
      return prisma.sanction.findUnique({ where: { id } });
    },

    async resolveContestationIfPending(id, data) {
      const result = await prisma.sanction.updateMany({
        where: { id, contestationStatut: "EN_ATTENTE" },
        data: {
          contestationStatut: data.statut,
          contestationReponse: data.reponse,
          contestationExamineByUserId: data.examineByUserId,
          ...(data.statut === "REDUITE" && data.nouvelleDureeJours !== undefined ? { dureeJours: data.nouvelleDureeJours } : {}),
          ...(data.statut === "REDUITE" && data.nouvelExpireAt !== undefined ? { expireAt: data.nouvelExpireAt } : {}),
          ...(data.statut === "ANNULEE" ? { expireAt: data.now } : {}),
        },
      });
      if (result.count !== 1) return null;
      return prisma.sanction.findUnique({ where: { id } });
    },

    async addJournalEntry(data) {
      const created = await prisma.moderationJournalEntry.create({
        data: {
          groupId: data.groupId,
          type: data.type,
          authorUserId: data.authorUserId,
          resumeJson: data.resumeJson as Prisma.InputJsonValue,
          createdAt: data.now,
        },
      });
      return toJournalEntry(created);
    },

    async listJournalForGroup(groupId) {
      const rows = await prisma.moderationJournalEntry.findMany({ where: { groupId }, orderBy: { createdAt: "desc" } });
      return rows.map(toJournalEntry);
    },
  };
}
