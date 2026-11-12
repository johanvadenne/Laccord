import { randomUUID } from "node:crypto";
import type { DataExportRepository, ExportRecord } from "../../src/domain/dataExportService";

interface Row extends ExportRecord {
  tokenHash: string | null;
  payload: string | null;
}

export class MemoryExportRepo implements DataExportRepository {
  rows: Row[] = [];

  async create(input: { userId: string; now: Date; expiresAt: Date; maxPerDay: number }) {
    const mine = this.rows.filter((r) => r.userId === input.userId);
    if (mine.some((r) => ["DEMANDEE", "EN_PREPARATION", "PRETE"].includes(r.status) && !(r.status === "PRETE" && r.expiresAt <= input.now))) return { created: false as const, reason: "ACTIVE" as const };
    if (mine.filter((r) => r.requestedAt.getTime() > input.now.getTime() - 86_400_000).length >= input.maxPerDay) return { created: false as const, reason: "DAILY_LIMIT" as const };
    const row: Row = { id: randomUUID(), userId: input.userId, status: "DEMANDEE", requestedAt: input.now, claimedAt: null, preparedAt: null, expiresAt: input.expiresAt, downloads: 0, attempts: 0, tokenHash: null, payload: null };
    this.rows.push(row);
    return { created: true as const, record: { ...row } };
  }
  async latestFor(userId: string) {
    const r = this.rows.filter((x) => x.userId === userId).sort((a, b) => b.requestedAt.getTime() - a.requestedAt.getTime())[0];
    return r ? { ...r } : null;
  }
  async claim(id: string, now: Date, retryMs: number) {
    const r = this.rows.find((x) => x.id === id);
    if (!r) return null;
    const stale = r.status === "EN_PREPARATION" && r.claimedAt !== null && now.getTime() - r.claimedAt.getTime() >= retryMs;
    if (r.status !== "DEMANDEE" && !stale) return null;
    r.status = "EN_PREPARATION";
    r.claimedAt = now;
    return { ...r };
  }
  async savePrepared(id: string, claimedAt: Date, tokenHash: string, payload: string, now: Date) {
    const r = this.rows.find((x) => x.id === id);
    if (!r || r.status !== "EN_PREPARATION" || r.claimedAt?.getTime() !== claimedAt.getTime()) return false;
    r.tokenHash = tokenHash;
    r.payload = payload;
    r.preparedAt = now;
    return true;
  }
  async complete(id: string, claimedAt: Date) {
    const r = this.rows.find((x) => x.id === id);
    if (!r || r.status !== "EN_PREPARATION" || r.claimedAt?.getTime() !== claimedAt.getTime()) return false;
    r.status = "PRETE";
    return true;
  }
  async release(id: string, claimedAt: Date, maxAttempts: number) {
    const r = this.rows.find((x) => x.id === id);
    if (!r || r.status !== "EN_PREPARATION" || r.claimedAt?.getTime() !== claimedAt.getTime()) return;
    r.attempts += 1;
    r.tokenHash = null;
    r.payload = null;
    r.status = r.attempts >= maxAttempts ? "ECHEC" : "DEMANDEE";
  }
  async download(tokenHash: string, now: Date, maxDownloads: number, count: boolean) {
    const r = this.rows.find((x) => x.tokenHash === tokenHash);
    if (!r || r.status !== "PRETE" || r.expiresAt <= now || (count && r.downloads >= maxDownloads) || r.payload === null || r.preparedAt === null) return null;
    if (count) r.downloads += 1;
    return { payload: r.payload, preparedAt: r.preparedAt };
  }
  async revoke(userId: string, id: string) {
    const r = this.rows.find((x) => x.id === id && x.userId === userId && ["DEMANDEE", "EN_PREPARATION", "PRETE"].includes(x.status));
    if (!r) return false;
    r.status = "REVOQUEE";
    r.tokenHash = null;
    r.payload = null;
    return true;
  }
  async listDue(now: Date, retryMs: number, limit: number) {
    return this.rows
      .filter((r) => r.status === "DEMANDEE" || (r.status === "EN_PREPARATION" && r.claimedAt !== null && now.getTime() - r.claimedAt.getTime() >= retryMs))
      .slice(0, limit)
      .map((r) => r.id);
  }
  async expireDue(now: Date, limit: number) {
    const due = this.rows.filter((r) => r.status === "PRETE" && r.expiresAt <= now).slice(0, limit);
    for (const r of due) {
      r.status = "EXPIREE";
      r.tokenHash = null;
      r.payload = null;
    }
    return due.length;
  }
  async purgeOld(before: Date, limit: number) {
    const old = this.rows.filter((r) => ["EXPIREE", "REVOQUEE", "ECHEC"].includes(r.status) && r.expiresAt < before).slice(0, limit);
    this.rows = this.rows.filter((r) => !old.includes(r));
    return old.length;
  }
}
