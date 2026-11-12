import { randomUUID } from "node:crypto";
import type { ModerationRepository } from "../../src/domain/repositories";
import type {
  ModerationJournalEntry,
  ModerationJournalType,
  Sanction,
  SanctionNiveau,
  Signalement,
  SignalementAction,
  SignalementContentType,
  SignalementMotif,
  SignalementStatut,
  SujetPseudonyme,
} from "../../src/domain/types";

export class MemoryModerationRepo implements ModerationRepository {
  pseudonymes: SujetPseudonyme[] = [];
  signalements: Signalement[] = [];
  /**
   * Partagé par injection avec `MemoryGroupRepo` dans les tests qui ont
   * besoin que `findMembership` voie les suspensions posées ici (voir
   * `MemoryGroupRepo` constructor).
   */
  sanctions: Sanction[];
  journal: ModerationJournalEntry[] = [];

  constructor(deps: { sanctions?: Sanction[] } = {}) {
    this.sanctions = deps.sanctions ?? [];
  }

  async findPseudonyme(sujetId: string, userId: string): Promise<SujetPseudonyme | null> {
    return this.pseudonymes.find((p) => p.sujetId === sujetId && p.userId === userId) ?? null;
  }

  async findOrCreatePseudonyme(sujetId: string, userId: string, now: Date): Promise<SujetPseudonyme> {
    const existing = await this.findPseudonyme(sujetId, userId);
    if (existing) return existing;
    const forSujet = this.pseudonymes.filter((p) => p.sujetId === sujetId);
    const nextNumero = forSujet.length === 0 ? 1 : Math.max(...forSujet.map((p) => p.numero)) + 1;
    const created: SujetPseudonyme = { id: randomUUID(), sujetId, userId, numero: nextNumero, createdAt: now };
    this.pseudonymes.push(created);
    return created;
  }

  async createSignalement(data: {
    contentType: SignalementContentType;
    contentId: string;
    groupId: string;
    reporterUserId: string;
    motif: SignalementMotif;
    commentaire: string | null;
    now: Date;
  }): Promise<Signalement> {
    const existing = this.signalements.find(
      (s) =>
        s.contentType === data.contentType && s.contentId === data.contentId && s.reporterUserId === data.reporterUserId,
    );
    if (existing) {
      throw new Error("UNIQUE_CONSTRAINT: (contentType, contentId, reporterUserId) already exists");
    }
    const created: Signalement = {
      id: randomUUID(),
      contentType: data.contentType,
      contentId: data.contentId,
      groupId: data.groupId,
      reporterUserId: data.reporterUserId,
      motif: data.motif,
      commentaire: data.commentaire,
      createdAt: data.now,
      statut: "EN_ATTENTE",
      traiteAt: null,
      traiteByUserId: null,
      actionPrise: null,
      identiteReveleeAt: null,
      identiteReveleeByUserId: null,
    };
    this.signalements.push(created);
    return created;
  }

  async countReportersForContent(contentType: SignalementContentType, contentId: string): Promise<number> {
    return this.signalements.filter((s) => s.contentType === contentType && s.contentId === contentId).length;
  }

  async findSignalementById(id: string): Promise<Signalement | null> {
    return this.signalements.find((s) => s.id === id) ?? null;
  }

  async listSignalementsForContent(contentType: SignalementContentType, contentId: string): Promise<Signalement[]> {
    return this.signalements.filter((s) => s.contentType === contentType && s.contentId === contentId);
  }

  async listSignalementsForGroup(groupId: string, statut?: SignalementStatut): Promise<Signalement[]> {
    return this.signalements.filter((s) => s.groupId === groupId && (!statut || s.statut === statut));
  }

  async markSignalementTraiteIfPending(
    id: string,
    data: { actionPrise: SignalementAction; traiteByUserId: string; now: Date },
  ): Promise<Signalement | null> {
    const signalement = this.signalements.find((s) => s.id === id);
    if (!signalement || signalement.statut !== "EN_ATTENTE") return null;
    signalement.statut = "TRAITE";
    signalement.actionPrise = data.actionPrise;
    signalement.traiteByUserId = data.traiteByUserId;
    signalement.traiteAt = data.now;
    return signalement;
  }

  async revealIdentiteIfNotAlready(id: string, byUserId: string, now: Date): Promise<Signalement | null> {
    const signalement = this.signalements.find((s) => s.id === id);
    if (!signalement) return null;
    if (signalement.identiteReveleeAt) return signalement;
    signalement.identiteReveleeAt = now;
    signalement.identiteReveleeByUserId = byUserId;
    return signalement;
  }

  async createSanction(data: {
    groupId: string;
    userId: string;
    niveau: SanctionNiveau;
    motif: string;
    dureeJours: number | null;
    sujetId: string | null;
    expireAt: Date | null;
    appliedByUserId: string;
    now: Date;
  }): Promise<Sanction> {
    const created: Sanction = {
      id: randomUUID(),
      groupId: data.groupId,
      userId: data.userId,
      niveau: data.niveau,
      motif: data.motif,
      dureeJours: data.dureeJours,
      sujetId: data.sujetId,
      expireAt: data.expireAt,
      appliedByUserId: data.appliedByUserId,
      createdAt: data.now,
      contestationCommentaire: null,
      contestationStatut: "AUCUNE",
      contestationAt: null,
      contestationExamineByUserId: null,
      contestationReponse: null,
    };
    this.sanctions.push(created);
    return created;
  }

  async findSanctionById(id: string): Promise<Sanction | null> {
    return this.sanctions.find((s) => s.id === id) ?? null;
  }

  async listSanctionsForGroup(groupId: string): Promise<Sanction[]> {
    return this.sanctions.filter((s) => s.groupId === groupId);
  }

  async listSanctionsForUser(userId: string, groupId: string): Promise<Sanction[]> {
    return this.sanctions.filter((s) => s.userId === userId && s.groupId === groupId);
  }

  async findActiveRestriction(userId: string, sujetId: string, now: Date): Promise<Sanction | null> {
    return (
      this.sanctions.find(
        (s) =>
          s.userId === userId &&
          s.sujetId === sujetId &&
          s.niveau === "RESTRICTION" &&
          s.expireAt !== null &&
          s.expireAt.getTime() > now.getTime(),
      ) ?? null
    );
  }

  async fileContestationIfNone(id: string, data: { commentaire: string; now: Date }): Promise<Sanction | null> {
    const sanction = this.sanctions.find((s) => s.id === id);
    if (!sanction || sanction.contestationStatut !== "AUCUNE") return null;
    sanction.contestationStatut = "EN_ATTENTE";
    sanction.contestationCommentaire = data.commentaire;
    sanction.contestationAt = data.now;
    return sanction;
  }

  async resolveContestationIfPending(
    id: string,
    data: {
      statut: "MAINTENUE" | "REDUITE" | "ANNULEE";
      reponse: string;
      examineByUserId: string;
      now: Date;
      nouvelleDureeJours?: number | null;
      nouvelExpireAt?: Date | null;
    },
  ): Promise<Sanction | null> {
    const sanction = this.sanctions.find((s) => s.id === id);
    if (!sanction || sanction.contestationStatut !== "EN_ATTENTE") return null;
    sanction.contestationStatut = data.statut;
    sanction.contestationReponse = data.reponse;
    sanction.contestationExamineByUserId = data.examineByUserId;
    if (data.statut === "REDUITE") {
      if (data.nouvelleDureeJours !== undefined) sanction.dureeJours = data.nouvelleDureeJours;
      if (data.nouvelExpireAt !== undefined) sanction.expireAt = data.nouvelExpireAt;
    } else if (data.statut === "ANNULEE") {
      sanction.expireAt = data.now;
    }
    return sanction;
  }

  async addJournalEntry(data: {
    groupId: string;
    type: ModerationJournalType;
    authorUserId: string;
    resumeJson: Record<string, unknown>;
    now: Date;
  }): Promise<ModerationJournalEntry> {
    const entry: ModerationJournalEntry = {
      id: randomUUID(),
      groupId: data.groupId,
      type: data.type,
      authorUserId: data.authorUserId,
      resumeJson: data.resumeJson,
      createdAt: data.now,
    };
    this.journal.push(entry);
    return entry;
  }

  async listJournalForGroup(groupId: string): Promise<ModerationJournalEntry[]> {
    return this.journal.filter((j) => j.groupId === groupId);
  }
}
