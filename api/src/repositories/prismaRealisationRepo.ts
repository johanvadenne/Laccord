import type { PrismaClient } from "@prisma/client";
import type { RealisationRepository } from "../domain/repositories";

export function createPrismaRealisationRepo(prisma: PrismaClient): RealisationRepository {
  return {
    async createResponsable(data) {
      return prisma.responsable.create({
        data: { sujetId: data.sujetId, userId: data.userId, proposedByUserId: data.proposedByUserId, createdAt: data.now },
      });
    },

    async findResponsable(sujetId, userId) {
      return prisma.responsable.findUnique({ where: { sujetId_userId: { sujetId, userId } } });
    },

    async findResponsableById(id) {
      return prisma.responsable.findUnique({ where: { id } });
    },

    async listResponsablesForSujet(sujetId) {
      return prisma.responsable.findMany({ where: { sujetId }, orderBy: { createdAt: "asc" } });
    },

    async updateResponsableStatusIfCurrent(id, from, to, now) {
      const result = await prisma.responsable.updateMany({ where: { id, statut: { in: from } }, data: { statut: to, respondedAt: now } });
      if (result.count !== 1) return null;
      return prisma.responsable.findUnique({ where: { id } });
    },

    async createTache(data) {
      return prisma.tache.create({
        data: {
          sujetId: data.sujetId,
          titre: data.titre,
          type: data.type,
          description: data.description,
          echeance: data.echeance,
          chercheDeLAide: data.chercheDeLAide,
          createdByUserId: data.createdByUserId,
          createdAt: data.now,
        },
      });
    },

    async findTacheById(id) {
      return prisma.tache.findUnique({ where: { id } });
    },

    async listTachesForSujet(sujetId) {
      return prisma.tache.findMany({ where: { sujetId }, orderBy: { createdAt: "asc" } });
    },

    async updateTacheStatutIfCurrent(id, from, to) {
      const result = await prisma.tache.updateMany({ where: { id, statut: { in: from } }, data: { statut: to } });
      if (result.count !== 1) return null;
      return prisma.tache.findUnique({ where: { id } });
    },

    async createTacheResponsable(data) {
      return prisma.tacheResponsable.create({
        data: { tacheId: data.tacheId, userId: data.userId, estCoResponsable: data.estCoResponsable, createdAt: data.now },
      });
    },

    async listResponsablesForTache(tacheId) {
      return prisma.tacheResponsable.findMany({ where: { tacheId } });
    },

    async createTacheAide(data) {
      return prisma.tacheAide.create({ data: { tacheId: data.tacheId, userId: data.userId, createdAt: data.now } });
    },

    async findTacheAideById(id) {
      return prisma.tacheAide.findUnique({ where: { id } });
    },

    async listAideForTache(tacheId) {
      return prisma.tacheAide.findMany({ where: { tacheId } });
    },

    async respondToAideIfProposed(id, data) {
      // R-102 : l'acceptation crée le `TacheResponsable` correspondant dans la
      // même transaction — pas de co-responsable orphelin si l'écriture
      // s'interrompait entre les deux.
      return prisma.$transaction(async (tx) => {
        const result = await tx.tacheAide.updateMany({ where: { id, statut: "PROPOSE" }, data: { statut: data.statut, respondedAt: data.now } });
        if (result.count !== 1) return null;
        const aide = await tx.tacheAide.findUnique({ where: { id } });
        if (!aide) return null;
        if (data.statut === "ACCEPTE") {
          await tx.tacheResponsable.upsert({
            where: { tacheId_userId: { tacheId: aide.tacheId, userId: aide.userId } },
            create: { tacheId: aide.tacheId, userId: aide.userId, estCoResponsable: true, createdAt: data.now },
            update: {},
          });
        }
        return aide;
      });
    },

    async createTacheLieu(data) {
      return prisma.tacheLieu.create({
        data: { tacheId: data.tacheId, niveau: data.niveau, lieuTexte: data.lieuTexte, nomLieu: data.nomLieu, precisions: data.precisions },
      });
    },

    async findTacheLieuByTacheId(tacheId) {
      return prisma.tacheLieu.findUnique({ where: { tacheId } });
    },

    async createCreneau(data) {
      return prisma.tacheBenevolesCreneau.create({
        data: { tacheId: data.tacheId, debut: data.debut, fin: data.fin, placesDisponibles: data.placesDisponibles },
      });
    },

    async findCreneauById(id) {
      return prisma.tacheBenevolesCreneau.findUnique({ where: { id } });
    },

    async listCreneauxForTache(tacheId) {
      return prisma.tacheBenevolesCreneau.findMany({ where: { tacheId }, orderBy: { debut: "asc" } });
    },

    async listInscriptionsForCreneau(creneauId) {
      return prisma.tacheBenevolesInscription.findMany({ where: { creneauId } });
    },

    async upsertInscriptionIfRoom(data) {
      // Verrou pessimiste réel : `SELECT ... FOR UPDATE` sur la ligne du
      // créneau avant de lire les inscriptions existantes. Sous Read
      // Committed (défaut Postgres), un simple lire-puis-écrire dans une
      // transaction NE suffit PAS à empêcher deux transactions concurrentes
      // de lire "0 place prise" en même temps et de sur-vendre le créneau —
      // reproduit de façon déterministe en revue base de données. Le
      // `FOR UPDATE` force toute seconde transaction concurrente sur le même
      // créneau à attendre que la première ait validé (ou annulé) avant de
      // lire à son tour, ce qui rend la vérification de capacité fiable.
      return prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string; placesDisponibles: number }>>`
          SELECT id, "placesDisponibles" FROM "tache_benevoles_creneaux" WHERE id = ${data.creneauId} FOR UPDATE
        `;
        const creneau = locked[0];
        if (!creneau) return null;
        const existing = await tx.tacheBenevolesInscription.findMany({ where: { creneauId: data.creneauId } });
        const othersTotal = existing.filter((i) => i.userId !== data.userId).reduce((sum, i) => sum + i.quantite, 0);
        if (othersTotal + data.quantite > creneau.placesDisponibles) return null;
        return tx.tacheBenevolesInscription.upsert({
          where: { creneauId_userId: { creneauId: data.creneauId, userId: data.userId } },
          create: { creneauId: data.creneauId, userId: data.userId, quantite: data.quantite, createdAt: data.now },
          update: { quantite: data.quantite },
        });
      });
    },

    async addNouvelle(data) {
      return prisma.tacheNouvelle.create({
        data: { tacheId: data.tacheId, authorUserId: data.authorUserId, texte: data.texte, createdAt: data.now },
      });
    },

    async listNouvellesForTache(tacheId) {
      return prisma.tacheNouvelle.findMany({ where: { tacheId }, orderBy: { createdAt: "asc" } });
    },
  };
}
