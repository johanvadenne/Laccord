import type { PrismaClient } from "@prisma/client";
import type { CompteRenduRepository } from "../domain/repositories";
import type { CompteRendu, CompteRenduContenu } from "../domain/types";

function toCompteRendu(row: { contenuOrigine: unknown; contenuActuel: unknown } & Omit<CompteRendu, "contenuOrigine" | "contenuActuel">): CompteRendu {
  return {
    ...row,
    contenuOrigine: row.contenuOrigine as unknown as CompteRenduContenu,
    contenuActuel: row.contenuActuel as unknown as CompteRenduContenu,
  };
}

export function createPrismaCompteRenduRepo(prisma: PrismaClient): CompteRenduRepository {
  return {
    async create(data) {
      const row = await prisma.compteRendu.create({
        data: {
          sujetId: data.sujetId,
          statut: "EN_RELECTURE",
          contenuOrigine: data.contenu as object,
          contenuActuel: data.contenu as object,
          relectureDeadline: data.relectureDeadline,
          createdAt: data.now,
        },
      });
      return toCompteRendu(row);
    },

    async findBySujetId(sujetId) {
      const row = await prisma.compteRendu.findUnique({ where: { sujetId } });
      return row ? toCompteRendu(row) : null;
    },

    async findById(id) {
      const row = await prisma.compteRendu.findUnique({ where: { id } });
      return row ? toCompteRendu(row) : null;
    },

    async updateStatutIfCurrent(id, from, to, extra) {
      const result = await prisma.compteRendu.updateMany({
        where: { id, statut: { in: from } },
        data: {
          statut: to,
          ...(extra?.approuveAt !== undefined ? { approuveAt: extra.approuveAt } : {}),
          ...(extra?.approuveByUserId !== undefined ? { approuveByUserId: extra.approuveByUserId } : {}),
        },
      });
      if (result.count !== 1) return null;
      const row = await prisma.compteRendu.findUnique({ where: { id } });
      return row ? toCompteRendu(row) : null;
    },

    async addNote(data) {
      return prisma.compteRenduNote.create({
        data: {
          compteRenduId: data.compteRenduId,
          type: data.type,
          text: data.text,
          authorUserId: data.authorUserId,
          createdAt: data.now,
        },
      });
    },

    async listNotes(compteRenduId) {
      return prisma.compteRenduNote.findMany({ where: { compteRenduId }, orderBy: { createdAt: "asc" } });
    },

    async applyRetrait(data) {
      try {
        const compteRendu = await prisma.$transaction(async (tx) => {
          await tx.compteRenduRetrait.create({
            data: {
              compteRenduId: data.compteRenduId,
              sectionCle: data.sectionCle,
              ligneCle: data.ligneCle,
              retireByUserId: data.retireByUserId,
              retireAt: data.now,
              createdAt: data.now,
            },
          });
          return tx.compteRendu.update({
            where: { id: data.compteRenduId },
            data: { contenuActuel: data.newContenuActuel as object },
          });
        });
        return { applied: true, compteRendu: toCompteRendu(compteRendu) };
      } catch (err) {
        // R-830/831 : contrainte d'unicité (compteRenduId, sectionCle, ligneCle) —
        // cette ligne a déjà été retirée, no-op idempotent plutôt qu'une erreur.
        const current = await prisma.compteRendu.findUnique({ where: { id: data.compteRenduId } });
        if (!current) throw err;
        return { applied: false, compteRendu: toCompteRendu(current) };
      }
    },

    async listRetraits(compteRenduId) {
      return prisma.compteRenduRetrait.findMany({ where: { compteRenduId }, orderBy: { createdAt: "asc" } });
    },

    async addSignalement(data) {
      return prisma.compteRenduSignalement.create({
        data: {
          compteRenduId: data.compteRenduId,
          sectionCle: data.sectionCle,
          authorUserId: data.authorUserId,
          motif: data.motif,
          commentaire: data.commentaire,
          createdAt: data.now,
        },
      });
    },

    async findSignalementById(id) {
      return prisma.compteRenduSignalement.findUnique({ where: { id } });
    },

    async listSignalements(compteRenduId) {
      return prisma.compteRenduSignalement.findMany({ where: { compteRenduId }, orderBy: { createdAt: "asc" } });
    },

    async respondToSignalementIfPending(id, data) {
      const result = await prisma.compteRenduSignalement.updateMany({
        where: { id, reponseStatut: "EN_ATTENTE" },
        data: { reponseAdmin: data.reponseAdmin, reponseStatut: data.reponseStatut, repondByUserId: data.repondByUserId },
      });
      if (result.count !== 1) return null;
      return prisma.compteRenduSignalement.findUnique({ where: { id } });
    },

    async setResultatVote(id, resultatVote) {
      // Lecture-puis-écriture du JSON `contenuOrigine`/`contenuActuel` dans une
      // transaction (comme `applyRetrait` ci-dessus), pour éviter un "lost
      // update" si une autre écriture concurrente du même compte rendu
      // s'intercalait entre la lecture et l'update.
      const row = await prisma.$transaction(async (tx) => {
        const current = await tx.compteRendu.findUnique({ where: { id } });
        if (!current) throw new Error("CompteRendu introuvable.");
        const contenuOrigine = { ...(current.contenuOrigine as unknown as CompteRenduContenu), resultatVote };
        const contenuActuel = { ...(current.contenuActuel as unknown as CompteRenduContenu), resultatVote };
        return tx.compteRendu.update({
          where: { id },
          data: { contenuOrigine: contenuOrigine as object, contenuActuel: contenuActuel as object },
        });
      });
      return toCompteRendu(row);
    },
  };
}
