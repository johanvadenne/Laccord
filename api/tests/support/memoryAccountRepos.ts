import { randomUUID } from "node:crypto";
import type { CreateEmailChangeResult, DeviceRecordOutcome, EmailChangeRecord, EmailChangeRepository, KnownDeviceRepository } from "../../src/domain/accountRepositories";
import type { MemoryAuthRepo } from "./memoryAuthRepo";

const HOUR = 3_600_000;

export class MemoryEmailChangeRepo implements EmailChangeRepository {
  rows: EmailChangeRecord[] = [];
  constructor(private readonly auth: MemoryAuthRepo) {}

  async create(input: { userId: string; newEmail: string; codeHash: string; expiresAt: Date; now: Date; gapMs: number; maxPerUserPerHour: number }): Promise<CreateEmailChangeResult> {
    const since = new Date(input.now.getTime() - HOUR);
    const mine = this.rows.filter((r) => r.userId === input.userId);
    const last = mine.map((r) => r.createdAt.getTime()).sort((a, b) => b - a)[0];
    if (last !== undefined && input.now.getTime() - last < input.gapMs) return { created: false, reason: "GAP" };
    if (mine.filter((r) => r.createdAt >= since).length >= input.maxPerUserPerHour) return { created: false, reason: "USER_RATE" };
    for (const r of mine) if (r.consumedAt === null) r.consumedAt = input.now;
    const row: EmailChangeRecord = { id: randomUUID(), userId: input.userId, newEmail: input.newEmail, codeHash: input.codeHash, attempts: 0, expiresAt: input.expiresAt, consumedAt: null, createdAt: input.now };
    this.rows.push(row);
    return { created: true, id: row.id };
  }

  async reserveAttempt(input: { userId: string; now: Date; maxAttempts: number }): Promise<EmailChangeRecord | null> {
    const row = this.rows
      .filter((r) => r.userId === input.userId && r.consumedAt === null && r.expiresAt > input.now)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
    if (!row || row.attempts >= input.maxAttempts) return null;
    row.attempts += 1;
    return { ...row };
  }

  async apply(input: { requestId: string; userId: string; now: Date }) {
    const row = this.rows.find((r) => r.id === input.requestId && r.userId === input.userId);
    if (!row || row.consumedAt !== null) return { ok: false as const, reason: "GONE" as const };
    const user = this.auth.users.find((u) => u.id === input.userId);
    if (!user) return { ok: false as const, reason: "GONE" as const };
    if (this.auth.users.some((u) => u.email === row.newEmail && u.id !== user.id)) return { ok: false as const, reason: "TAKEN" as const };
    row.consumedAt = input.now;
    for (const other of this.rows) if (other.userId === input.userId && other.consumedAt === null) other.consumedAt = input.now;
    const oldEmail = user.email;
    user.email = row.newEmail;
    return { ok: true as const, oldEmail, newEmail: row.newEmail };
  }

  async purgeExpired(before: Date, limit: number): Promise<number> {
    const keep = this.rows.filter((r) => r.expiresAt >= before);
    const removed = Math.min(this.rows.length - keep.length, limit);
    this.rows = this.rows.filter((r) => r.expiresAt >= before);
    return removed;
  }
}

export class MemoryKnownDeviceRepo implements KnownDeviceRepository {
  rows: Array<{ userId: string; fingerprintHash: string; label: string; firstSeenAt: Date; lastSeenAt: Date; alertSentAt: Date | null }> = [];

  async record(input: { userId: string; fingerprintHash: string; label: string; now: Date; maxAlertsPerDay: number }): Promise<DeviceRecordOutcome> {
    const mine = this.rows.filter((r) => r.userId === input.userId);
    const known = mine.find((r) => r.fingerprintHash === input.fingerprintHash);
    if (known) {
      known.lastSeenAt = input.now;
      return "KNOWN";
    }
    const first = mine.length === 0;
    const alertsToday = mine.filter((r) => r.alertSentAt !== null && r.alertSentAt.getTime() > input.now.getTime() - 24 * HOUR).length;
    const alert = !first && alertsToday < input.maxAlertsPerDay;
    this.rows.push({ userId: input.userId, fingerprintHash: input.fingerprintHash, label: input.label, firstSeenAt: input.now, lastSeenAt: input.now, alertSentAt: alert ? input.now : null });
    return first ? "FIRST" : alert ? "NEW_ALERT" : "NEW_SILENT";
  }
}
