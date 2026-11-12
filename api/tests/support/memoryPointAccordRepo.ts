import { randomUUID } from "node:crypto";
import type { PointAccordRepository } from "../../src/domain/repositories";
import type { PointAccord } from "../../src/domain/types";

export class MemoryPointAccordRepo implements PointAccordRepository {
  records: PointAccord[] = [];

  async findByArgumentId(argumentId: string): Promise<PointAccord | null> {
    return this.records.find((r) => r.argumentId === argumentId) ?? null;
  }

  async listByArgumentIds(argumentIds: string[]): Promise<PointAccord[]> {
    const ids = new Set(argumentIds);
    return this.records.filter((r) => ids.has(r.argumentId));
  }

  async findOrCreateEnCours(argumentId: string, now: Date): Promise<PointAccord> {
    const existing = this.records.find((r) => r.argumentId === argumentId);
    if (existing) return existing;
    const created: PointAccord = {
      id: randomUUID(),
      argumentId,
      statut: "EN_COURS",
      validatedAt: null,
      validatedByUserId: null,
      snapshotPourDAccord: null,
      snapshotPourPasDAccord: null,
      snapshotContreDAccord: null,
      snapshotContrePasDAccord: null,
      createdAt: now,
    };
    this.records.push(created);
    return created;
  }

  async validateIfCurrent(
    argumentId: string,
    validatedByUserId: string,
    now: Date,
    snapshot: {
      snapshotPourDAccord: number;
      snapshotPourPasDAccord: number;
      snapshotContreDAccord: number;
      snapshotContrePasDAccord: number;
    },
  ): Promise<PointAccord | null> {
    const record = this.records.find((r) => r.argumentId === argumentId);
    if (!record || record.statut !== "EN_COURS") return null;
    record.statut = "VALIDE";
    record.validatedAt = now;
    record.validatedByUserId = validatedByUserId;
    record.snapshotPourDAccord = snapshot.snapshotPourDAccord;
    record.snapshotPourPasDAccord = snapshot.snapshotPourPasDAccord;
    record.snapshotContreDAccord = snapshot.snapshotContreDAccord;
    record.snapshotContrePasDAccord = snapshot.snapshotContrePasDAccord;
    return record;
  }
}
