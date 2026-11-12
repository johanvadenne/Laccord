import { randomUUID } from "node:crypto";
import type { RealisationRepository } from "../../src/domain/repositories";
import type {
  Responsable,
  ResponsableStatut,
  Tache,
  TacheAide,
  TacheBenevolesCreneau,
  TacheBenevolesInscription,
  TacheLieu,
  TacheLieuNiveau,
  TacheNouvelle,
  TacheResponsable,
  TacheStatut,
  TacheType,
} from "../../src/domain/types";

export class MemoryRealisationRepo implements RealisationRepository {
  responsables: Responsable[] = [];
  taches: Tache[] = [];
  tacheResponsables: TacheResponsable[] = [];
  tacheAides: TacheAide[] = [];
  tacheLieux: TacheLieu[] = [];
  creneaux: TacheBenevolesCreneau[] = [];
  inscriptions: TacheBenevolesInscription[] = [];
  nouvelles: TacheNouvelle[] = [];

  async createResponsable(data: { sujetId: string; userId: string; proposedByUserId: string; now: Date }): Promise<Responsable> {
    const created: Responsable = {
      id: randomUUID(),
      sujetId: data.sujetId,
      userId: data.userId,
      statut: "PROPOSE",
      proposedByUserId: data.proposedByUserId,
      createdAt: data.now,
      respondedAt: null,
    };
    this.responsables.push(created);
    return created;
  }

  async findResponsable(sujetId: string, userId: string): Promise<Responsable | null> {
    return this.responsables.find((r) => r.sujetId === sujetId && r.userId === userId) ?? null;
  }

  async findResponsableById(id: string): Promise<Responsable | null> {
    return this.responsables.find((r) => r.id === id) ?? null;
  }

  async listResponsablesForSujet(sujetId: string): Promise<Responsable[]> {
    return this.responsables.filter((r) => r.sujetId === sujetId);
  }

  async updateResponsableStatusIfCurrent(id: string, from: ResponsableStatut[], to: ResponsableStatut, now: Date): Promise<Responsable | null> {
    const record = this.responsables.find((r) => r.id === id);
    if (!record || !from.includes(record.statut)) return null;
    record.statut = to;
    record.respondedAt = now;
    return record;
  }

  async createTache(data: {
    sujetId: string;
    titre: string;
    type: TacheType;
    description: string | null;
    echeance: Date | null;
    chercheDeLAide: boolean;
    createdByUserId: string;
    now: Date;
  }): Promise<Tache> {
    const created: Tache = {
      id: randomUUID(),
      sujetId: data.sujetId,
      titre: data.titre,
      type: data.type,
      description: data.description,
      statut: "A_FAIRE",
      echeance: data.echeance,
      chercheDeLAide: data.chercheDeLAide,
      createdByUserId: data.createdByUserId,
      createdAt: data.now,
    };
    this.taches.push(created);
    return created;
  }

  async findTacheById(id: string): Promise<Tache | null> {
    return this.taches.find((t) => t.id === id) ?? null;
  }

  async listTachesForSujet(sujetId: string): Promise<Tache[]> {
    return this.taches.filter((t) => t.sujetId === sujetId);
  }

  async updateTacheStatutIfCurrent(id: string, from: TacheStatut[], to: TacheStatut): Promise<Tache | null> {
    const record = this.taches.find((t) => t.id === id);
    if (!record || !from.includes(record.statut)) return null;
    record.statut = to;
    return record;
  }

  async createTacheResponsable(data: { tacheId: string; userId: string; estCoResponsable: boolean; now: Date }): Promise<TacheResponsable> {
    const created: TacheResponsable = {
      id: randomUUID(),
      tacheId: data.tacheId,
      userId: data.userId,
      estCoResponsable: data.estCoResponsable,
      createdAt: data.now,
    };
    this.tacheResponsables.push(created);
    return created;
  }

  async listResponsablesForTache(tacheId: string): Promise<TacheResponsable[]> {
    return this.tacheResponsables.filter((r) => r.tacheId === tacheId);
  }

  async createTacheAide(data: { tacheId: string; userId: string; now: Date }): Promise<TacheAide> {
    const created: TacheAide = {
      id: randomUUID(),
      tacheId: data.tacheId,
      userId: data.userId,
      statut: "PROPOSE",
      createdAt: data.now,
      respondedAt: null,
    };
    this.tacheAides.push(created);
    return created;
  }

  async findTacheAideById(id: string): Promise<TacheAide | null> {
    return this.tacheAides.find((a) => a.id === id) ?? null;
  }

  async listAideForTache(tacheId: string): Promise<TacheAide[]> {
    return this.tacheAides.filter((a) => a.tacheId === tacheId);
  }

  async respondToAideIfProposed(id: string, data: { statut: "ACCEPTE" | "DECLINE"; now: Date }): Promise<TacheAide | null> {
    const record = this.tacheAides.find((a) => a.id === id);
    if (!record || record.statut !== "PROPOSE") return null;
    record.statut = data.statut;
    record.respondedAt = data.now;
    if (data.statut === "ACCEPTE") {
      const alreadyResponsable = this.tacheResponsables.some((r) => r.tacheId === record.tacheId && r.userId === record.userId);
      if (!alreadyResponsable) {
        this.tacheResponsables.push({
          id: randomUUID(),
          tacheId: record.tacheId,
          userId: record.userId,
          estCoResponsable: true,
          createdAt: data.now,
        });
      }
    }
    return record;
  }

  async createTacheLieu(data: {
    tacheId: string;
    niveau: TacheLieuNiveau;
    lieuTexte: string;
    nomLieu: string | null;
    precisions: string | null;
  }): Promise<TacheLieu> {
    const created: TacheLieu = { id: randomUUID(), tacheId: data.tacheId, niveau: data.niveau, lieuTexte: data.lieuTexte, nomLieu: data.nomLieu, precisions: data.precisions };
    this.tacheLieux.push(created);
    return created;
  }

  async findTacheLieuByTacheId(tacheId: string): Promise<TacheLieu | null> {
    return this.tacheLieux.find((l) => l.tacheId === tacheId) ?? null;
  }

  async createCreneau(data: { tacheId: string; debut: Date; fin: Date; placesDisponibles: number }): Promise<TacheBenevolesCreneau> {
    const created: TacheBenevolesCreneau = { id: randomUUID(), tacheId: data.tacheId, debut: data.debut, fin: data.fin, placesDisponibles: data.placesDisponibles };
    this.creneaux.push(created);
    return created;
  }

  async findCreneauById(id: string): Promise<TacheBenevolesCreneau | null> {
    return this.creneaux.find((c) => c.id === id) ?? null;
  }

  async listCreneauxForTache(tacheId: string): Promise<TacheBenevolesCreneau[]> {
    return this.creneaux.filter((c) => c.tacheId === tacheId);
  }

  async listInscriptionsForCreneau(creneauId: string): Promise<TacheBenevolesInscription[]> {
    return this.inscriptions.filter((i) => i.creneauId === creneauId);
  }

  async upsertInscriptionIfRoom(data: { creneauId: string; userId: string; quantite: number; now: Date }): Promise<TacheBenevolesInscription | null> {
    const creneau = this.creneaux.find((c) => c.id === data.creneauId);
    if (!creneau) return null;
    const existing = this.inscriptions.filter((i) => i.creneauId === data.creneauId);
    const othersTotal = existing.filter((i) => i.userId !== data.userId).reduce((sum, i) => sum + i.quantite, 0);
    if (othersTotal + data.quantite > creneau.placesDisponibles) return null;
    const own = existing.find((i) => i.userId === data.userId);
    if (own) {
      own.quantite = data.quantite;
      return own;
    }
    const created: TacheBenevolesInscription = { id: randomUUID(), creneauId: data.creneauId, userId: data.userId, quantite: data.quantite, createdAt: data.now };
    this.inscriptions.push(created);
    return created;
  }

  async addNouvelle(data: { tacheId: string; authorUserId: string; texte: string; now: Date }): Promise<TacheNouvelle> {
    const created: TacheNouvelle = { id: randomUUID(), tacheId: data.tacheId, authorUserId: data.authorUserId, texte: data.texte, createdAt: data.now };
    this.nouvelles.push(created);
    return created;
  }

  async listNouvellesForTache(tacheId: string): Promise<TacheNouvelle[]> {
    return this.nouvelles.filter((n) => n.tacheId === tacheId);
  }
}
