import { FORMER_MEMBER_NAME, type AccountDeletionRepository, type RetiredResponsibility } from "../../src/domain/accountDeletionService";
import type { MemoryAuthRepo } from "./memoryAuthRepo";
import type { MemoryGroupRepo } from "./memoryGroupRepo";

/** Double en memoire : memes regles d'etat que le depot Prisma (la vraie anonymisation est couverte par le test d'integration). */
export class MemoryDeletionRepo implements AccountDeletionRepository {
  responsibilities = new Map<string, RetiredResponsibility[]>();
  anonymized: string[] = [];
  /** Test : evenement qui survient juste avant l'anonymisation (ex. une annulation). */
  beforeAnonymize: (() => Promise<void> | void) | null = null;
  constructor(
    private readonly auth: MemoryAuthRepo,
    private readonly groups: MemoryGroupRepo,
  ) {}

  async requestIfNone(userId: string, now: Date) {
    const u = this.auth.users.find((x) => x.id === userId);
    if (!u || u.deletedAt) return { result: "GONE" as const };
    if (u.deletionRequestedAt) return { result: "ALREADY" as const, requestedAt: u.deletionRequestedAt };
    u.deletionRequestedAt = now;
    return { result: "REQUESTED" as const, requestedAt: now };
  }
  async cancel(userId: string) {
    const u = this.auth.users.find((x) => x.id === userId);
    if (!u || u.deletedAt || !u.deletionRequestedAt) return false;
    u.deletionRequestedAt = null;
    return true;
  }
  async lastAdminGroups(userId: string, now: Date) {
    const out: Array<{ id: string; name: string }> = [];
    for (const m of this.groups.memberships.filter((x) => x.userId === userId && x.role === "ADMINISTRATEUR" && (x.status === "ACTIF" || x.status === "SUSPENDU"))) {
      const others = this.groups.memberships.filter((x) => x.groupId === m.groupId && x.userId !== userId);
      const hasAdmin = others.some((x) => x.role === "ADMINISTRATEUR" && x.status === "ACTIF" && !this.groups.sanctions.some((s) => s.userId === x.userId && s.groupId === m.groupId && s.niveau === "SUSPENSION" && s.expireAt !== null && s.expireAt > now));
      const hasActive = others.some((x) => x.status === "ACTIF");
      if (!hasAdmin && hasActive) out.push({ id: m.groupId, name: this.groups.groups.find((g) => g.id === m.groupId)?.name ?? "?" });
    }
    return out;
  }
  async listDue(cutoff: Date, limit: number) {
    return this.auth.users.filter((u) => u.deletionRequestedAt && !u.deletedAt && u.deletionRequestedAt <= cutoff).slice(0, limit).map((u) => u.id);
  }
  async listResponsibilities(userId: string) {
    return this.responsibilities.get(userId) ?? [];
  }
  async memberGroupIds(userId: string) {
    return this.groups.memberships.filter((m) => m.userId === userId && (m.status === "ACTIF" || m.status === "SUSPENDU")).map((m) => m.groupId);
  }
  async anonymize(input: { userId: string; cutoff: Date; now: Date }) {
    await this.beforeAnonymize?.();
    const u = this.auth.users.find((x) => x.id === input.userId);
    if (!u || u.deletedAt || !u.deletionRequestedAt || u.deletionRequestedAt > input.cutoff) return false;
    u.deletedAt = input.now;
    u.name = FORMER_MEMBER_NAME;
    u.email = `supprime-${input.userId}@compte-supprime.invalid`;
    for (const m of this.groups.memberships.filter((x) => x.userId === input.userId)) {
      m.status = "PARTI";
      m.role = "MEMBRE";
      m.displayName = null;
    }
    this.anonymized.push(input.userId);
    return true;
  }
}
