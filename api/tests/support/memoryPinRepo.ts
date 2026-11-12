import { randomUUID } from "node:crypto";
import type { PinMoveOutcome, PinRepository } from "../../src/domain/repositories";
import type { GroupPin } from "../../src/domain/types";
import type { MemoryGroupRepo } from "./memoryGroupRepo";

/** Double en mémoire de PinRepository : mêmes invariants que l'implémentation Prisma (positions denses 0..n-1 par utilisateur). */
export class MemoryPinRepo implements PinRepository {
  pins: GroupPin[] = [];

  /** Sans dépôt de groupes, aucune vérification d'appartenance (compatibilité des tests purement positionnels). */
  constructor(private readonly groupRepo?: MemoryGroupRepo) {}

  private isMember(userId: string, groupId: string): boolean {
    if (!this.groupRepo) return true;
    return this.groupRepo.memberships.some(
      (m) => m.userId === userId && m.groupId === groupId && (m.status === "ACTIF" || m.status === "SUSPENDU"),
    );
  }

  private forUser(userId: string): GroupPin[] {
    return this.pins.filter((p) => p.userId === userId).sort((a, b) => a.position - b.position);
  }

  private renumber(userId: string): void {
    this.forUser(userId).forEach((p, index) => {
      p.position = index;
    });
  }

  async listForUser(userId: string): Promise<GroupPin[]> {
    return this.forUser(userId).map((p) => ({ ...p }));
  }

  async pinToTop(userId: string, groupId: string, now: Date): Promise<GroupPin | null> {
    if (!this.isMember(userId, groupId)) return null;
    const existing = this.pins.find((p) => p.userId === userId && p.groupId === groupId);
    if (existing) return { ...existing };
    for (const p of this.forUser(userId)) p.position += 1;
    const pin: GroupPin = { id: randomUUID(), userId, groupId, position: 0, createdAt: now };
    this.pins.push(pin);
    return { ...pin };
  }

  async unpin(userId: string, groupId: string): Promise<boolean> {
    const index = this.pins.findIndex((p) => p.userId === userId && p.groupId === groupId);
    if (index < 0) return false;
    this.pins.splice(index, 1);
    this.renumber(userId);
    return true;
  }

  async move(userId: string, groupId: string, direction: "UP" | "DOWN"): Promise<PinMoveOutcome> {
    const ordered = this.forUser(userId);
    const index = ordered.findIndex((p) => p.groupId === groupId);
    if (index < 0) return "NOT_PINNED";
    const target = direction === "UP" ? index - 1 : index + 1;
    if (target < 0 || target >= ordered.length) return "AT_BOUNDARY";
    [ordered[index], ordered[target]] = [ordered[target]!, ordered[index]!];
    ordered.forEach((p, position) => {
      p.position = position;
    });
    return "MOVED";
  }

  async pruneOrphans(userId: string): Promise<number> {
    const before = this.pins.length;
    this.pins = this.pins.filter((p) => p.userId !== userId || this.isMember(userId, p.groupId));
    this.renumber(userId);
    return before - this.pins.length;
  }
}
