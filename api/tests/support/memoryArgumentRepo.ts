import { randomUUID } from "node:crypto";
import type { ArgumentRepository } from "../../src/domain/repositories";
import type {
  ArgumentContribution,
  ArgumentOrientation,
  ArgumentReaction,
  ArgumentReactionCamp,
  ArgumentReactionType,
  ArgumentReply,
} from "../../src/domain/types";

export class MemoryArgumentRepo implements ArgumentRepository {
  arguments: ArgumentContribution[] = [];
  reactions: ArgumentReaction[] = [];
  replies: ArgumentReply[] = [];

  async createArgument(data: {
    sujetId: string;
    authorUserId: string;
    orientation: ArgumentOrientation;
    text: string;
    detail?: string | null;
    linkedFromArgumentId?: string | null;
    estAnonyme?: boolean;
  }): Promise<ArgumentContribution> {
    const argument: ArgumentContribution = {
      id: randomUUID(),
      sujetId: data.sujetId,
      authorUserId: data.authorUserId,
      orientation: data.orientation,
      text: data.text,
      detail: data.detail ?? null,
      linkedFromArgumentId: data.linkedFromArgumentId ?? null,
      withdrawnAt: null,
      withdrawnTextCleared: false,
      estAnonyme: data.estAnonyme ?? false,
      masqueAt: null,
      masqueMotif: null,
      masqueAutomatique: false,
      masqueByUserId: null,
      createdAt: new Date(),
    };
    this.arguments.push(argument);
    return argument;
  }

  async setMasqueIfNotAlready(
    id: string,
    data: { motif: string | null; automatique: boolean; byUserId: string | null; now: Date },
  ): Promise<{ applied: boolean; argument: ArgumentContribution }> {
    const argument = this.arguments.find((a) => a.id === id);
    if (!argument) throw new Error("not found");
    if (argument.masqueAt) return { applied: false, argument };
    argument.masqueAt = data.now;
    argument.masqueMotif = data.motif;
    argument.masqueAutomatique = data.automatique;
    argument.masqueByUserId = data.byUserId;
    return { applied: true, argument };
  }

  async retablirMasque(id: string): Promise<ArgumentContribution> {
    const argument = this.arguments.find((a) => a.id === id);
    if (!argument) throw new Error("not found");
    argument.masqueAt = null;
    argument.masqueMotif = null;
    argument.masqueAutomatique = false;
    argument.masqueByUserId = null;
    return argument;
  }

  async findArgumentById(id: string): Promise<ArgumentContribution | null> {
    return this.arguments.find((a) => a.id === id) ?? null;
  }

  async listArgumentsForSujet(sujetId: string): Promise<ArgumentContribution[]> {
    return this.arguments.filter((a) => a.sujetId === sujetId);
  }

  async updateArgumentText(
    id: string,
    data: { text: string; detail: string | null },
  ): Promise<ArgumentContribution> {
    const argument = this.arguments.find((a) => a.id === id);
    if (!argument) throw new Error("not found");
    argument.text = data.text;
    argument.detail = data.detail;
    return argument;
  }

  async withdrawArgument(
    id: string,
    data: { withdrawnAt: Date; clearText: boolean },
  ): Promise<ArgumentContribution> {
    const argument = this.arguments.find((a) => a.id === id);
    if (!argument) throw new Error("not found");
    argument.withdrawnAt = data.withdrawnAt;
    argument.withdrawnTextCleared = data.clearText;
    if (data.clearText) {
      argument.text = null;
      argument.detail = null;
    }
    return argument;
  }

  async deleteArgument(id: string): Promise<void> {
    this.arguments = this.arguments.filter((a) => a.id !== id);
    this.reactions = this.reactions.filter((r) => r.argumentId !== id);
    this.replies = this.replies.filter((r) => r.argumentId !== id);
  }

  /**
   * Hook de test : exécuté juste avant le recomptage final (donc avant la
   * décision supprimer/retirer), pour simuler une course où une réaction ou
   * une réponse concurrente arriverait entre le moment où un appelant croit
   * l'argument non verrouillé et cet appel atomique de
   * withdrawOrDeleteArgument.
   */
  onBeforeFinalRecount: (() => Promise<void> | void) | null = null;

  async withdrawOrDeleteArgument(
    id: string,
    withdrawnAt: Date,
  ): Promise<{ deleted: true } | { deleted: false; argument: ArgumentContribution }> {
    if (this.onBeforeFinalRecount) {
      const hook = this.onBeforeFinalRecount;
      this.onBeforeFinalRecount = null;
      await hook();
    }

    const dAccord = this.reactions.filter((r) => r.argumentId === id && r.type === "D_ACCORD").length;
    const pasDAccord = this.reactions.filter((r) => r.argumentId === id && r.type === "PAS_D_ACCORD").length;
    const replyCount = this.replies.filter((r) => r.argumentId === id).length;
    const stillUnlocked = dAccord + pasDAccord === 0 && replyCount === 0;

    if (stillUnlocked) {
      await this.deleteArgument(id);
      return { deleted: true };
    }
    const argument = await this.withdrawArgument(id, { withdrawnAt, clearText: true });
    return { deleted: false, argument };
  }

  async upsertReaction(data: {
    argumentId: string;
    userId: string;
    type: ArgumentReactionType;
    camp: ArgumentReactionCamp | null;
  }): Promise<ArgumentReaction> {
    const existing = this.reactions.find(
      (r) => r.argumentId === data.argumentId && r.userId === data.userId,
    );
    if (existing) {
      // R-640 (corrigé) : le camp déjà figé à la création n'est jamais recalculé.
      existing.type = data.type;
      return existing;
    }
    const created: ArgumentReaction = {
      id: randomUUID(),
      argumentId: data.argumentId,
      userId: data.userId,
      type: data.type,
      camp: data.camp,
      createdAt: new Date(),
    };
    this.reactions.push(created);
    return created;
  }

  async findReaction(argumentId: string, userId: string): Promise<ArgumentReaction | null> {
    return this.reactions.find((r) => r.argumentId === argumentId && r.userId === userId) ?? null;
  }

  async countReactions(argumentId: string): Promise<{ dAccord: number; pasDAccord: number }> {
    const forArgument = this.reactions.filter((r) => r.argumentId === argumentId);
    return {
      dAccord: forArgument.filter((r) => r.type === "D_ACCORD").length,
      pasDAccord: forArgument.filter((r) => r.type === "PAS_D_ACCORD").length,
    };
  }

  async addReply(data: {
    argumentId: string;
    authorUserId: string;
    text: string;
  }): Promise<ArgumentReply> {
    const reply: ArgumentReply = {
      id: randomUUID(),
      argumentId: data.argumentId,
      authorUserId: data.authorUserId,
      text: data.text,
      createdAt: new Date(),
    };
    this.replies.push(reply);
    return reply;
  }

  async listReplies(argumentId: string): Promise<ArgumentReply[]> {
    return this.replies.filter((r) => r.argumentId === argumentId);
  }

  async countReplies(argumentId: string): Promise<number> {
    return this.replies.filter((r) => r.argumentId === argumentId).length;
  }

  async listReactionsForArgument(argumentId: string): Promise<ArgumentReaction[]> {
    return this.reactions.filter((r) => r.argumentId === argumentId);
  }

  async listReactionsForArguments(argumentIds: string[]): Promise<ArgumentReaction[]> {
    const ids = new Set(argumentIds);
    return this.reactions.filter((r) => ids.has(r.argumentId));
  }
}
