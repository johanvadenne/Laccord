import { randomUUID } from "node:crypto";
import type { SessionRecord, SessionRepository } from "../../src/domain/sessionService";

/** Double en memoire des sessions : memes regles atomiques que le depot Prisma (aucune attente entre lecture et ecriture). */
export class MemorySessionRepo implements SessionRepository {
  sessions: SessionRecord[] = [];
  legacyUntil = new Map<string, Date>();
  knownUsers: Set<string> | null = null;
  graceStart: Date | null = null;

  async create(d: { userId: string; tokenHash: string; device: string; now: Date; expiresAt: Date }): Promise<SessionRecord> {
    const s: SessionRecord = { id: randomUUID(), userId: d.userId, tokenHash: d.tokenHash, previousTokenHash: null, olderTokenHash: null, rotatedAt: d.now, createdAt: d.now, lastSeenAt: d.now, expiresAt: d.expiresAt, revokedAt: null, origin: "LOGIN", device: d.device };
    this.sessions.push(s);
    return { ...s };
  }
  async countCreatedSince(userId: string, since: Date) { return this.sessions.filter((s) => s.userId === userId && s.createdAt >= since).length; }
  async convertLegacy(i: { userId: string; tokenHash: string; device: string; now: Date; graceEnd: Date; windowMs: number; expiresAt: Date; maxPerMinute: number }) {
    if (i.now >= i.graceEnd) return { kind: "REFUSED" as const };
    if (this.knownUsers && !this.knownUsers.has(i.userId)) return { kind: "REFUSED" as const };
    if (!this.legacyUntil.has(i.userId)) this.legacyUntil.set(i.userId, new Date(i.now.getTime() + i.windowMs));
    if (this.legacyUntil.get(i.userId)! <= i.now) return { kind: "REFUSED" as const };
    const existing = this.sessions.find((s) => s.userId === i.userId && s.origin === "LEGACY" && s.device === i.device && !s.revokedAt && s.createdAt.getTime() >= i.now.getTime() - i.windowMs);
    if (existing) return { kind: "EXISTING" as const, session: { ...existing } };
    if (this.sessions.filter((s) => s.userId === i.userId && s.createdAt.getTime() >= i.now.getTime() - 60_000).length >= i.maxPerMinute) return { kind: "REFUSED" as const };
    const s: SessionRecord = { id: randomUUID(), userId: i.userId, tokenHash: i.tokenHash, previousTokenHash: null, olderTokenHash: null, rotatedAt: i.now, createdAt: i.now, lastSeenAt: i.now, expiresAt: i.expiresAt, revokedAt: null, origin: "LEGACY", device: i.device };
    this.sessions.push(s);
    return { kind: "CREATED" as const, session: { ...s } };
  }
  async legacyGraceStart() { return this.graceStart; }
  async findById(id: string) { const s = this.sessions.find((x) => x.id === id); return s ? { ...s } : null; }
  async findByTokenHash(h: string) { const s = this.sessions.find((x) => x.tokenHash === h); return s ? { ...s } : null; }
  async findByPreviousTokenHash(h: string) { const s = this.sessions.find((x) => x.previousTokenHash === h || x.olderTokenHash === h); return s ? { ...s } : null; }
  async touch(id: string, now: Date, expiresAt: Date) { const s = this.sessions.find((x) => x.id === id && !x.revokedAt); if (s) { s.lastSeenAt = now; s.expiresAt = expiresAt; } }
  async rotate(id: string, expected: string, next: string, now: Date) {
    const s = this.sessions.find((x) => x.id === id && x.tokenHash === expected && !x.revokedAt);
    if (!s) return false;
    s.previousTokenHash = expected; s.olderTokenHash = null; s.tokenHash = next; s.rotatedAt = now;
    return true;
  }
  async rotateFromPrevious(id: string, usedPreviousHash: string, newTokenHash: string, now: Date) {
    const s = this.sessions.find((x) => x.id === id && (x.previousTokenHash === usedPreviousHash || x.olderTokenHash === usedPreviousHash) && !x.revokedAt);
    if (!s) return false;
    s.olderTokenHash = s.tokenHash; s.tokenHash = newTokenHash; s.rotatedAt = now;
    return true;
  }
  async replaceTokenHash(id: string, oldHash: string, newHash: string) {
    const s = this.sessions.find((x) => x.id === id && x.tokenHash === oldHash);
    if (!s) return false;
    s.tokenHash = newHash;
    return true;
  }
  async revoke(id: string, userId: string, now: Date) { const s = this.sessions.find((x) => x.id === id && x.userId === userId && !x.revokedAt); if (!s) return false; s.revokedAt = now; return true; }
  async revokeAll(userId: string, now: Date, exceptId?: string) {
    let n = 0;
    for (const s of this.sessions) if (s.userId === userId && !s.revokedAt && s.id !== exceptId) { s.revokedAt = now; n++; }
    return n;
  }
  async listActive(userId: string, now: Date) { return this.sessions.filter((s) => s.userId === userId && !s.revokedAt && s.expiresAt > now).map((s) => ({ ...s })); }
  async expireLegacyCookies(userId: string, now: Date) { this.legacyUntil.set(userId, now); }
  async deleteStale(before: Date, limit: number) {
    const doomed = this.sessions.filter((s) => s.expiresAt < before || (s.revokedAt && s.revokedAt < before)).slice(0, limit);
    this.sessions = this.sessions.filter((s) => !doomed.includes(s));
    return doomed.length;
  }
}
