import { randomUUID } from "node:crypto";
import type { SujetRepository } from "../../src/domain/repositories";
import type { MemoryProjectRepo } from "./memoryProjectRepo";
import type {
  AnonymatMode,
  AvisValeur,
  Sujet,
  SujetAvis,
  SujetStatus,
  VoteInteret,
  VoteInteretValeur,
} from "../../src/domain/types";

export class MemorySujetRepo implements SujetRepository {
  sujets: Sujet[] = [];
  avis: SujetAvis[] = [];
  votesInteret: VoteInteret[] = [];
  follows: Array<{ sujetId: string; userId: string }> = [];
  activeMembersByGroup: Record<string, number> = {};
  private readonly projectRepo: MemoryProjectRepo | undefined;

  /**
   * Tranche 8 : `projectRepo` optionnel — quand il est fourni, `projectClosedAt`
   * de chaque sujet reflète à tout instant la clôture de son projet (comme la
   * jointure SQL de l'implémentation Prisma) ; sinon il reste `null`.
   */
  /** Cle d'idempotence des passerelles (sondage -> sujet). */
  bySourcePoll = new Map<string, string>();

  constructor(deps: { projectRepo?: MemoryProjectRepo } = {}) {
    this.projectRepo = deps.projectRepo;
  }

  private withClosure(sujet: Sujet): Sujet {
    const project = this.projectRepo?.projects.find((p) => p.id === sujet.projectId);
    sujet.projectClosedAt = project?.closedAt ?? null;
    return sujet;
  }

  async createSujet(data: {
    projectId: string;
    groupId: string;
    title: string;
    description: string;
    authorUserId: string;
    status: SujetStatus;
    sourcePollId?: string;
  }): Promise<Sujet> {
    if (data.sourcePollId) {
      const existingId = this.bySourcePoll.get(data.sourcePollId);
      const existing = existingId ? this.sujets.find((s) => s.id === existingId) : undefined;
      if (existing) return this.withClosure(existing);
    }
    const sujet: Sujet = {
      id: randomUUID(),
      projectId: data.projectId,
      groupId: data.groupId,
      title: data.title,
      description: data.description,
      authorUserId: data.authorUserId,
      status: data.status,
      voteInteretOuvertAt: null,
      voteInteretDeadlineAt: null,
      debatOuvertAt: null,
      debatDeadlineAt: null,
      refusMotif: null,
      relectureDeadline: null,
      voteFinalOuvertAt: null,
      voteFinalDeadline: null,
      voteFinalProlongeAt: null,
      anonymatMode: null,
      projectClosedAt: null,
      createdAt: new Date(),
    };
    this.sujets.push(sujet);
    if (data.sourcePollId) this.bySourcePoll.set(data.sourcePollId, sujet.id);
    return this.withClosure(sujet);
  }

  async updateSujetAnonymatModeIfStatusIn(
    sujetId: string,
    allowedStatuses: SujetStatus[],
    mode: AnonymatMode,
  ): Promise<Sujet | null> {
    const sujet = this.sujets.find((s) => s.id === sujetId);
    if (!sujet || !allowedStatuses.includes(sujet.status)) return null;
    sujet.anonymatMode = mode;
    return this.withClosure(sujet);
  }

  async findSujetById(id: string): Promise<Sujet | null> {
    const sujet = this.sujets.find((s) => s.id === id);
    return sujet ? this.withClosure(sujet) : null;
  }

  async listVoteFinalDue(now: Date, limit: number): Promise<Sujet[]> {
    return this.sujets
      .filter((s) => s.status === "VOTE_FINAL" && s.voteFinalDeadline !== null && s.voteFinalDeadline.getTime() <= now.getTime())
      .slice(0, limit)
      .map((s) => this.withClosure(s));
  }

  async listSujetsForProject(projectId: string): Promise<Sujet[]> {
    return this.sujets.filter((s) => s.projectId === projectId).map((s) => this.withClosure(s));
  }

  async updateSujetStatusIfCurrent(
    id: string,
    from: SujetStatus[],
    to: SujetStatus,
    extra?: Partial<
      Pick<
        Sujet,
        | "voteInteretOuvertAt"
        | "voteInteretDeadlineAt"
        | "debatOuvertAt"
        | "debatDeadlineAt"
        | "refusMotif"
        | "relectureDeadline"
        | "voteFinalOuvertAt"
        | "voteFinalDeadline"
        | "voteFinalProlongeAt"
      >
    >,
  ): Promise<Sujet | null> {
    const sujet = this.sujets.find((s) => s.id === id);
    if (!sujet || !from.includes(sujet.status)) return null;
    sujet.status = to;
    if (extra) Object.assign(sujet, extra);
    return this.withClosure(sujet);
  }

  async countSujetsByProjectAndStatus(groupId: string): Promise<Array<{ projectId: string; status: SujetStatus; count: number }>> {
    const counts = new Map<string, { projectId: string; status: SujetStatus; count: number }>();
    for (const s of this.sujets.filter((x) => x.groupId === groupId)) {
      const key = `${s.projectId}|${s.status}`;
      const entry = counts.get(key) ?? { projectId: s.projectId, status: s.status, count: 0 };
      entry.count += 1;
      counts.set(key, entry);
    }
    return [...counts.values()];
  }

  async countActiveMembers(groupId: string): Promise<number> {
    return this.activeMembersByGroup[groupId] ?? 0;
  }

  async upsertAvis(data: {
    sujetId: string;
    userId: string;
    valeur: AvisValeur;
    now: Date;
  }): Promise<SujetAvis> {
    const existing = this.avis.find((a) => a.sujetId === data.sujetId && a.userId === data.userId);
    if (existing) {
      existing.valeur = data.valeur;
      existing.updatedAt = data.now;
      return existing;
    }
    const created: SujetAvis = {
      id: randomUUID(),
      sujetId: data.sujetId,
      userId: data.userId,
      valeur: data.valeur,
      firstGivenAt: data.now,
      updatedAt: data.now,
    };
    this.avis.push(created);
    return created;
  }

  async findAvis(sujetId: string, userId: string): Promise<SujetAvis | null> {
    return this.avis.find((a) => a.sujetId === sujetId && a.userId === userId) ?? null;
  }

  async listAvisForSujet(sujetId: string): Promise<SujetAvis[]> {
    return this.avis.filter((a) => a.sujetId === sujetId);
  }

  async upsertVoteInteret(data: {
    sujetId: string;
    userId: string;
    valeur: VoteInteretValeur;
    now: Date;
  }): Promise<VoteInteret> {
    const existing = this.votesInteret.find(
      (v) => v.sujetId === data.sujetId && v.userId === data.userId,
    );
    if (existing) {
      existing.valeur = data.valeur;
      existing.updatedAt = data.now;
      return existing;
    }
    const created: VoteInteret = {
      id: randomUUID(),
      sujetId: data.sujetId,
      userId: data.userId,
      valeur: data.valeur,
      createdAt: data.now,
      updatedAt: data.now,
    };
    this.votesInteret.push(created);
    return created;
  }

  async findVoteInteret(sujetId: string, userId: string): Promise<VoteInteret | null> {
    return this.votesInteret.find((v) => v.sujetId === sujetId && v.userId === userId) ?? null;
  }

  async listVoteInteretForSujet(sujetId: string): Promise<VoteInteret[]> {
    return this.votesInteret.filter((v) => v.sujetId === sujetId);
  }

  async recordFollow(sujetId: string, userId: string): Promise<void> {
    const exists = this.follows.some((f) => f.sujetId === sujetId && f.userId === userId);
    if (!exists) this.follows.push({ sujetId, userId });
  }
}
