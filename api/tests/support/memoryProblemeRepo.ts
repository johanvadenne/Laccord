import { randomUUID } from "node:crypto";
import type { ProblemeRepository } from "../../src/domain/repositories";
import type {
  Probleme,
  ProblemeAvis,
  ProblemeAvisValeur,
  ProblemeStatus,
  Solution,
  SolutionReply,
  SolutionSupport,
} from "../../src/domain/types";

export class MemoryProblemeRepo implements ProblemeRepository {
  problemes: Probleme[] = [];
  avisList: ProblemeAvis[] = [];
  solutions: Solution[] = [];
  supports: SolutionSupport[] = [];
  replies: SolutionReply[] = [];

  async createProbleme(data: {
    sujetId: string;
    authorUserId: string;
    title: string;
    detail?: string | null;
    now: Date;
  }): Promise<Probleme> {
    const probleme: Probleme = {
      id: randomUUID(),
      sujetId: data.sujetId,
      authorUserId: data.authorUserId,
      title: data.title,
      detail: data.detail ?? null,
      status: "OUVERT",
      retainedSolutionId: null,
      closedAt: null,
      closedByUserId: null,
      closureComment: null,
      estAnonyme: false,
      masqueAt: null,
      masqueMotif: null,
      masqueAutomatique: false,
      masqueByUserId: null,
      createdAt: data.now,
    };
    this.problemes.push(probleme);
    return probleme;
  }

  async findProblemeById(id: string): Promise<Probleme | null> {
    return this.problemes.find((p) => p.id === id) ?? null;
  }

  async listProblemesForSujet(sujetId: string): Promise<Probleme[]> {
    return this.problemes.filter((p) => p.sujetId === sujetId);
  }

  async updateProblemeStatusIfCurrent(
    id: string,
    from: ProblemeStatus[],
    to: ProblemeStatus,
    extra: {
      retainedSolutionId?: string | null;
      closedAt?: Date | null;
      closedByUserId?: string | null;
      closureComment?: string | null;
    },
  ): Promise<Probleme | null> {
    const probleme = this.problemes.find((p) => p.id === id);
    if (!probleme || !from.includes(probleme.status)) return null;
    probleme.status = to;
    if (extra.retainedSolutionId !== undefined) probleme.retainedSolutionId = extra.retainedSolutionId;
    if (extra.closedAt !== undefined) probleme.closedAt = extra.closedAt;
    if (extra.closedByUserId !== undefined) probleme.closedByUserId = extra.closedByUserId;
    if (extra.closureComment !== undefined) probleme.closureComment = extra.closureComment;
    return probleme;
  }

  async upsertAvis(data: {
    problemeId: string;
    userId: string;
    valeur: ProblemeAvisValeur;
    now: Date;
  }): Promise<ProblemeAvis> {
    const existing = this.avisList.find((a) => a.problemeId === data.problemeId && a.userId === data.userId);
    if (existing) {
      existing.valeur = data.valeur;
      existing.updatedAt = data.now;
      return existing;
    }
    const created: ProblemeAvis = {
      id: randomUUID(),
      problemeId: data.problemeId,
      userId: data.userId,
      valeur: data.valeur,
      firstGivenAt: data.now,
      updatedAt: data.now,
    };
    this.avisList.push(created);
    return created;
  }

  async findAvis(problemeId: string, userId: string): Promise<ProblemeAvis | null> {
    return this.avisList.find((a) => a.problemeId === problemeId && a.userId === userId) ?? null;
  }

  async listAvisForProbleme(problemeId: string): Promise<ProblemeAvis[]> {
    return this.avisList.filter((a) => a.problemeId === problemeId);
  }

  async createSolution(data: {
    problemeId: string;
    authorUserId: string;
    title: string;
    detail?: string | null;
    parentSolutionId?: string | null;
    now: Date;
  }): Promise<Solution> {
    const solution: Solution = {
      id: randomUUID(),
      problemeId: data.problemeId,
      authorUserId: data.authorUserId,
      title: data.title,
      detail: data.detail ?? null,
      parentSolutionId: data.parentSolutionId ?? null,
      createdAt: data.now,
    };
    this.solutions.push(solution);
    return solution;
  }

  async findSolutionById(id: string): Promise<Solution | null> {
    return this.solutions.find((s) => s.id === id) ?? null;
  }

  async listSolutionsForProbleme(problemeId: string): Promise<Solution[]> {
    return this.solutions.filter((s) => s.problemeId === problemeId);
  }

  async addSupport(data: { solutionId: string; userId: string; now: Date }): Promise<SolutionSupport> {
    const existing = this.supports.find((s) => s.solutionId === data.solutionId && s.userId === data.userId);
    if (existing) return existing;
    const created: SolutionSupport = {
      id: randomUUID(),
      solutionId: data.solutionId,
      userId: data.userId,
      createdAt: data.now,
    };
    this.supports.push(created);
    return created;
  }

  async findSupport(solutionId: string, userId: string): Promise<SolutionSupport | null> {
    return this.supports.find((s) => s.solutionId === solutionId && s.userId === userId) ?? null;
  }

  async countSupportBySolution(problemeId: string): Promise<Record<string, number>> {
    const solutionIds = this.solutions.filter((s) => s.problemeId === problemeId).map((s) => s.id);
    const tally: Record<string, number> = {};
    for (const id of solutionIds) {
      tally[id] = this.supports.filter((s) => s.solutionId === id).length;
    }
    return tally;
  }

  async addReply(data: { solutionId: string; authorUserId: string; text: string; now: Date }): Promise<SolutionReply> {
    const reply: SolutionReply = {
      id: randomUUID(),
      solutionId: data.solutionId,
      authorUserId: data.authorUserId,
      text: data.text,
      createdAt: data.now,
    };
    this.replies.push(reply);
    return reply;
  }

  async listReplies(solutionId: string): Promise<SolutionReply[]> {
    return this.replies.filter((r) => r.solutionId === solutionId);
  }

  async lastActivityAt(problemeId: string): Promise<Date> {
    const probleme = this.problemes.find((p) => p.id === problemeId);
    const timestamps: number[] = probleme ? [probleme.createdAt.getTime()] : [];
    for (const a of this.avisList.filter((a) => a.problemeId === problemeId)) timestamps.push(a.updatedAt.getTime());
    const solutionIds: string[] = [];
    for (const s of this.solutions.filter((s) => s.problemeId === problemeId)) {
      timestamps.push(s.createdAt.getTime());
      solutionIds.push(s.id);
    }
    for (const s of this.supports.filter((s) => solutionIds.includes(s.solutionId))) timestamps.push(s.createdAt.getTime());
    for (const r of this.replies.filter((r) => solutionIds.includes(r.solutionId))) timestamps.push(r.createdAt.getTime());
    return new Date(Math.max(...timestamps));
  }
}
