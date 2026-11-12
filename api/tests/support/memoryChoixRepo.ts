import { randomUUID } from "node:crypto";
import type { ChoixRepository } from "../../src/domain/repositories";
import type {
  Choix,
  ChoixAvantageInconvenient,
  ChoixAvantageInconvenientReaction,
  ChoixAvantageInconvenientType,
  ChoixAvisRapide,
  ChoixOption,
  ChoixReactionType,
  ChoixStatus,
  ChoixVote,
} from "../../src/domain/types";

export class MemoryChoixRepo implements ChoixRepository {
  choixList: Choix[] = [];
  options: ChoixOption[] = [];
  items: ChoixAvantageInconvenient[] = [];
  reactions: ChoixAvantageInconvenientReaction[] = [];
  avisRapideList: ChoixAvisRapide[] = [];
  votes: ChoixVote[] = [];

  async createChoix(data: {
    sujetId: string;
    authorUserId: string;
    title: string;
    detail?: string | null;
    options: string[];
    voteDebutAt: Date;
    now: Date;
  }): Promise<{ choix: Choix; options: ChoixOption[] }> {
    const choix: Choix = {
      id: randomUUID(),
      sujetId: data.sujetId,
      authorUserId: data.authorUserId,
      title: data.title,
      detail: data.detail ?? null,
      status: "DISCUSSION",
      voteDebutAt: data.voteDebutAt,
      voteDeadlineAt: null,
      retainedOptionId: null,
      closedAt: null,
      estAnonyme: false,
      masqueAt: null,
      masqueMotif: null,
      masqueAutomatique: false,
      masqueByUserId: null,
      createdAt: data.now,
    };
    this.choixList.push(choix);
    const options: ChoixOption[] = data.options.map((label, i) => ({
      id: randomUUID(),
      choixId: choix.id,
      label,
      ordre: i,
      createdAt: data.now,
    }));
    this.options.push(...options);
    return { choix, options };
  }

  async findChoixById(id: string): Promise<Choix | null> {
    return this.choixList.find((c) => c.id === id) ?? null;
  }

  async listChoixForSujet(sujetId: string): Promise<Choix[]> {
    return this.choixList.filter((c) => c.sujetId === sujetId);
  }

  async listOptions(choixId: string): Promise<ChoixOption[]> {
    return this.options.filter((o) => o.choixId === choixId).sort((a, b) => a.ordre - b.ordre);
  }

  async findOptionById(optionId: string): Promise<ChoixOption | null> {
    return this.options.find((o) => o.id === optionId) ?? null;
  }

  async countOptions(choixId: string): Promise<number> {
    return this.options.filter((o) => o.choixId === choixId).length;
  }

  async addOption(data: { choixId: string; label: string; ordre: number }): Promise<ChoixOption> {
    const option: ChoixOption = { id: randomUUID(), choixId: data.choixId, label: data.label, ordre: data.ordre, createdAt: new Date() };
    this.options.push(option);
    return option;
  }

  async updateChoixStatusIfCurrent(
    id: string,
    from: ChoixStatus[],
    to: ChoixStatus,
    extra: { voteDeadlineAt?: Date | null; retainedOptionId?: string | null; closedAt?: Date | null },
  ): Promise<Choix | null> {
    const choix = this.choixList.find((c) => c.id === id);
    if (!choix || !from.includes(choix.status)) return null;
    choix.status = to;
    if (extra.voteDeadlineAt !== undefined) choix.voteDeadlineAt = extra.voteDeadlineAt;
    if (extra.retainedOptionId !== undefined) choix.retainedOptionId = extra.retainedOptionId;
    if (extra.closedAt !== undefined) choix.closedAt = extra.closedAt;
    return choix;
  }

  async addAvantageInconvenient(data: {
    choixOptionId: string;
    authorUserId: string;
    type: ChoixAvantageInconvenientType;
    text: string;
    now: Date;
  }): Promise<ChoixAvantageInconvenient> {
    const item: ChoixAvantageInconvenient = {
      id: randomUUID(),
      choixOptionId: data.choixOptionId,
      authorUserId: data.authorUserId,
      type: data.type,
      text: data.text,
      createdAt: data.now,
    };
    this.items.push(item);
    return item;
  }

  async findAvantageInconvenientById(id: string): Promise<ChoixAvantageInconvenient | null> {
    return this.items.find((i) => i.id === id) ?? null;
  }

  async listAvantagesInconvenientsForChoix(choixId: string): Promise<ChoixAvantageInconvenient[]> {
    const optionIds = new Set(this.options.filter((o) => o.choixId === choixId).map((o) => o.id));
    return this.items.filter((i) => optionIds.has(i.choixOptionId));
  }

  async upsertReaction(data: { itemId: string; userId: string; type: ChoixReactionType }): Promise<ChoixAvantageInconvenientReaction> {
    const existing = this.reactions.find((r) => r.itemId === data.itemId && r.userId === data.userId);
    if (existing) {
      existing.type = data.type;
      return existing;
    }
    const created: ChoixAvantageInconvenientReaction = {
      id: randomUUID(),
      itemId: data.itemId,
      userId: data.userId,
      type: data.type,
      createdAt: new Date(),
    };
    this.reactions.push(created);
    return created;
  }

  async findReaction(itemId: string, userId: string): Promise<ChoixAvantageInconvenientReaction | null> {
    return this.reactions.find((r) => r.itemId === itemId && r.userId === userId) ?? null;
  }

  async countReactions(itemId: string): Promise<{ dAccord: number; pasDAccord: number }> {
    const forItem = this.reactions.filter((r) => r.itemId === itemId);
    return {
      dAccord: forItem.filter((r) => r.type === "D_ACCORD").length,
      pasDAccord: forItem.filter((r) => r.type === "PAS_D_ACCORD").length,
    };
  }

  async upsertAvisRapide(data: {
    choixId: string;
    userId: string;
    optionId: string | null;
    jeNeSaisPas: boolean;
    now: Date;
  }): Promise<ChoixAvisRapide> {
    const existing = this.avisRapideList.find((a) => a.choixId === data.choixId && a.userId === data.userId);
    if (existing) {
      existing.optionId = data.optionId;
      existing.jeNeSaisPas = data.jeNeSaisPas;
      existing.updatedAt = data.now;
      return existing;
    }
    const created: ChoixAvisRapide = {
      id: randomUUID(),
      choixId: data.choixId,
      userId: data.userId,
      optionId: data.optionId,
      jeNeSaisPas: data.jeNeSaisPas,
      firstGivenAt: data.now,
      updatedAt: data.now,
    };
    this.avisRapideList.push(created);
    return created;
  }

  async findAvisRapide(choixId: string, userId: string): Promise<ChoixAvisRapide | null> {
    return this.avisRapideList.find((a) => a.choixId === choixId && a.userId === userId) ?? null;
  }

  async listAvisRapideForChoix(choixId: string): Promise<ChoixAvisRapide[]> {
    return this.avisRapideList.filter((a) => a.choixId === choixId);
  }

  async upsertVote(data: {
    choixId: string;
    userId: string;
    optionIds: string[];
    lesDeuxConvient: boolean;
    aucuneConvient: boolean;
    now: Date;
  }): Promise<ChoixVote> {
    const existing = this.votes.find((v) => v.choixId === data.choixId && v.userId === data.userId);
    if (existing) {
      existing.optionIds = data.optionIds;
      existing.lesDeuxConvient = data.lesDeuxConvient;
      existing.aucuneConvient = data.aucuneConvient;
      existing.updatedAt = data.now;
      return existing;
    }
    const created: ChoixVote = {
      id: randomUUID(),
      choixId: data.choixId,
      userId: data.userId,
      optionIds: data.optionIds,
      lesDeuxConvient: data.lesDeuxConvient,
      aucuneConvient: data.aucuneConvient,
      createdAt: data.now,
      updatedAt: data.now,
    };
    this.votes.push(created);
    return created;
  }

  async findVote(choixId: string, userId: string): Promise<ChoixVote | null> {
    return this.votes.find((v) => v.choixId === choixId && v.userId === userId) ?? null;
  }

  async listVotesForChoix(choixId: string): Promise<ChoixVote[]> {
    return this.votes.filter((v) => v.choixId === choixId);
  }
}
