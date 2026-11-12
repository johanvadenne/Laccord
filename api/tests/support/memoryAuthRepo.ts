import { randomUUID } from "node:crypto";
import type { AuthRepository } from "../../src/domain/repositories";
import type { AuthRequestRecord, User } from "../../src/domain/types";

/** Implémentation en mémoire d'AuthRepository, pour les tests unitaires (pas de base). */
export class MemoryAuthRepo implements AuthRepository {
  requests: AuthRequestRecord[] = [];
  users: User[] = [];

  async createAuthRequest(data: {
    email: string;
    codeHash: string;
    linkTokenHash: string;
    expiresAt: Date;
    invitationToken: string | null;
    now: Date;
  }): Promise<AuthRequestRecord> {
    // R-111/R-112 : une nouvelle demande invalide toute demande précédente non
    // consommée pour le même e-mail (code ET lien, interchangeables).
    for (const existing of this.requests) {
      if (existing.email === data.email && existing.consumedAt === null) {
        existing.consumedAt = data.now;
      }
    }
    const record: AuthRequestRecord = {
      id: randomUUID(),
      email: data.email,
      codeHash: data.codeHash,
      linkTokenHash: data.linkTokenHash,
      expiresAt: data.expiresAt,
      attempts: 0,
      consumedAt: null,
      invitationToken: data.invitationToken,
      createdAt: data.now,
    };
    this.requests.push(record);
    return record;
  }

  async findLatestAuthRequestByEmail(email: string): Promise<AuthRequestRecord | null> {
    const matches = this.requests
      .filter((r) => r.email === email)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return matches[0] ?? null;
  }

  async findAuthRequestByLinkTokenHash(linkTokenHash: string): Promise<AuthRequestRecord | null> {
    return this.requests.find((r) => r.linkTokenHash === linkTokenHash) ?? null;
  }

  async countAuthRequestsSince(email: string, since: Date): Promise<number> {
    return this.requests.filter(
      (r) => r.email === email && r.createdAt.getTime() >= since.getTime(),
    ).length;
  }

  /** Aucune attente entre la lecture et l'ecriture : atomique comme le verrou + UPDATE conditionnel du vrai depot. */
  async reserveAttempt(input: { authRequestId: string; email: string; since: Date; maxPerCode: number; maxPerEmail: number }): Promise<{ reserved: true; attempts: number } | { reserved: false }> {
    const spent = this.requests.filter((r) => r.email === input.email && r.createdAt >= input.since).reduce((n, r) => n + r.attempts, 0);
    if (spent >= input.maxPerEmail) return { reserved: false };
    const record = this.requests.find((r) => r.id === input.authRequestId);
    if (!record || record.consumedAt !== null || record.attempts >= input.maxPerCode) return { reserved: false };
    record.attempts += 1;
    return { reserved: true, attempts: record.attempts };
  }

  async markConsumed(authRequestId: string, consumedAt: Date): Promise<boolean> {
    const record = this.requests.find((r) => r.id === authRequestId);
    if (!record) throw new Error("not found");
    if (record.consumedAt !== null) return false;
    record.consumedAt = consumedAt;
    return true;
  }

  async findUserByEmail(email: string): Promise<User | null> {
    return this.users.find((u) => u.email === email) ?? null;
  }

  async createUser(data: { email: string; name?: string | null }): Promise<User> {
    const user: User = {
      id: randomUUID(),
      email: data.email,
      name: data.name ?? null,
      createdAt: new Date(),
      deletionRequestedAt: null,
      deletedAt: null,
    };
    this.users.push(user);
    return user;
  }

  async findUserById(id: string): Promise<User | null> {
    return this.users.find((u) => u.id === id) ?? null;
  }

  async findUsersByIds(ids: string[]): Promise<User[]> {
    return this.users.filter((u) => ids.includes(u.id));
  }

  async setUserName(userId: string, name: string): Promise<User> {
    const user = this.users.find((u) => u.id === userId);
    if (!user) throw new Error("not found");
    user.name = name;
    return user;
  }
}
