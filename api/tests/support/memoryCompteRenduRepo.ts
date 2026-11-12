import { randomUUID } from "node:crypto";
import type { CompteRenduRepository } from "../../src/domain/repositories";
import type {
  CompteRendu,
  CompteRenduContenu,
  CompteRenduNote,
  CompteRenduResultatVote,
  CompteRenduRetrait,
  CompteRenduSignalement,
  CompteRenduStatut,
} from "../../src/domain/types";

export class MemoryCompteRenduRepo implements CompteRenduRepository {
  records: CompteRendu[] = [];
  notes: CompteRenduNote[] = [];
  retraits: CompteRenduRetrait[] = [];
  signalements: CompteRenduSignalement[] = [];

  async create(data: { sujetId: string; contenu: CompteRenduContenu; relectureDeadline: Date; now: Date }): Promise<CompteRendu> {
    const created: CompteRendu = {
      id: randomUUID(),
      sujetId: data.sujetId,
      statut: "EN_RELECTURE",
      contenuOrigine: data.contenu,
      contenuActuel: data.contenu,
      relectureDeadline: data.relectureDeadline,
      approuveAt: null,
      approuveByUserId: null,
      createdAt: data.now,
    };
    this.records.push(created);
    return created;
  }

  async findBySujetId(sujetId: string): Promise<CompteRendu | null> {
    return this.records.find((r) => r.sujetId === sujetId) ?? null;
  }

  async findById(id: string): Promise<CompteRendu | null> {
    return this.records.find((r) => r.id === id) ?? null;
  }

  async updateStatutIfCurrent(
    id: string,
    from: CompteRenduStatut[],
    to: CompteRenduStatut,
    extra?: { approuveAt?: Date; approuveByUserId?: string },
  ): Promise<CompteRendu | null> {
    const record = this.records.find((r) => r.id === id);
    if (!record || !from.includes(record.statut)) return null;
    record.statut = to;
    if (extra?.approuveAt !== undefined) record.approuveAt = extra.approuveAt;
    if (extra?.approuveByUserId !== undefined) record.approuveByUserId = extra.approuveByUserId;
    return record;
  }

  async addNote(data: {
    compteRenduId: string;
    type: CompteRenduNote["type"];
    text: string;
    authorUserId: string;
    now: Date;
  }): Promise<CompteRenduNote> {
    const note: CompteRenduNote = {
      id: randomUUID(),
      compteRenduId: data.compteRenduId,
      type: data.type,
      text: data.text,
      authorUserId: data.authorUserId,
      createdAt: data.now,
    };
    this.notes.push(note);
    return note;
  }

  async listNotes(compteRenduId: string): Promise<CompteRenduNote[]> {
    return this.notes.filter((n) => n.compteRenduId === compteRenduId);
  }

  async applyRetrait(data: {
    compteRenduId: string;
    sectionCle: string;
    ligneCle: string;
    retireByUserId: string;
    now: Date;
    newContenuActuel: CompteRenduContenu;
  }): Promise<{ applied: boolean; compteRendu: CompteRendu }> {
    const record = this.records.find((r) => r.id === data.compteRenduId);
    if (!record) throw new Error("CompteRendu introuvable (memory repo).");
    const already = this.retraits.some(
      (r) => r.compteRenduId === data.compteRenduId && r.sectionCle === data.sectionCle && r.ligneCle === data.ligneCle,
    );
    if (already) return { applied: false, compteRendu: record };
    this.retraits.push({
      id: randomUUID(),
      compteRenduId: data.compteRenduId,
      sectionCle: data.sectionCle,
      ligneCle: data.ligneCle,
      retireByUserId: data.retireByUserId,
      retireAt: data.now,
      createdAt: data.now,
    });
    record.contenuActuel = data.newContenuActuel;
    return { applied: true, compteRendu: record };
  }

  async listRetraits(compteRenduId: string): Promise<CompteRenduRetrait[]> {
    return this.retraits.filter((r) => r.compteRenduId === compteRenduId);
  }

  async addSignalement(data: {
    compteRenduId: string;
    sectionCle: string;
    authorUserId: string;
    motif: CompteRenduSignalement["motif"];
    commentaire: string;
    now: Date;
  }): Promise<CompteRenduSignalement> {
    const created: CompteRenduSignalement = {
      id: randomUUID(),
      compteRenduId: data.compteRenduId,
      sectionCle: data.sectionCle,
      authorUserId: data.authorUserId,
      motif: data.motif,
      commentaire: data.commentaire,
      reponseAdmin: null,
      reponseStatut: "EN_ATTENTE",
      repondByUserId: null,
      createdAt: data.now,
    };
    this.signalements.push(created);
    return created;
  }

  async findSignalementById(id: string): Promise<CompteRenduSignalement | null> {
    return this.signalements.find((s) => s.id === id) ?? null;
  }

  async listSignalements(compteRenduId: string): Promise<CompteRenduSignalement[]> {
    return this.signalements.filter((s) => s.compteRenduId === compteRenduId);
  }

  async respondToSignalementIfPending(
    id: string,
    data: { reponseAdmin: string; reponseStatut: "CORRIGE" | "NON_CORRIGE"; repondByUserId: string },
  ): Promise<CompteRenduSignalement | null> {
    const record = this.signalements.find((s) => s.id === id);
    if (!record || record.reponseStatut !== "EN_ATTENTE") return null;
    record.reponseAdmin = data.reponseAdmin;
    record.reponseStatut = data.reponseStatut;
    record.repondByUserId = data.repondByUserId;
    return record;
  }

  async setResultatVote(id: string, resultatVote: CompteRenduResultatVote): Promise<CompteRendu> {
    const record = this.records.find((r) => r.id === id);
    if (!record) throw new Error("CompteRendu introuvable (memory repo).");
    record.contenuOrigine = { ...record.contenuOrigine, resultatVote };
    record.contenuActuel = { ...record.contenuActuel, resultatVote };
    return record;
  }
}
