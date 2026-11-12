import { Prisma, type PrismaClient } from "@prisma/client";
import type { DataExportRepository, ExportRecord, ExportState } from "../domain/dataExportService";

type Row = { id: string; userId: string; status: string; requestedAt: Date; claimedAt: Date | null; preparedAt: Date | null; expiresAt: Date; downloads: number; attempts: number };
const toRecord = (r: Row): ExportRecord => ({ id: r.id, userId: r.userId, status: r.status as ExportState, requestedAt: r.requestedAt, claimedAt: r.claimedAt, preparedAt: r.preparedAt, expiresAt: r.expiresAt, downloads: r.downloads, attempts: r.attempts });
const ts = (d: Date) => Prisma.sql`(${d}::timestamptz AT TIME ZONE 'UTC')`;

export function createPrismaExportRepo(prisma: PrismaClient): DataExportRepository {
  return {
    async create({ userId, now, expiresAt, maxPerDay }) {
      return prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"data-export:" + userId}, 0))`;
        // Une demande PRETE dont l'echeance est passee n'est plus « active » : on la clot avant de compter.
        await tx.$executeRaw`UPDATE "data_exports" SET "status" = 'EXPIREE', "tokenHash" = NULL, "payload" = NULL WHERE "userId" = ${userId} AND "status" = 'PRETE' AND "expiresAt" <= ${ts(now)}`;
        const active = await tx.dataExport.count({ where: { userId, status: { in: ["DEMANDEE", "EN_PREPARATION", "PRETE"] } } });
        if (active > 0) return { created: false as const, reason: "ACTIVE" as const };
        const recent = await tx.dataExport.count({ where: { userId, requestedAt: { gt: new Date(now.getTime() - 86_400_000) } } });
        if (recent >= maxPerDay) return { created: false as const, reason: "DAILY_LIMIT" as const };
        const row = await tx.dataExport.create({ data: { userId, requestedAt: now, expiresAt } });
        return { created: true as const, record: toRecord(row) };
      });
    },

    async latestFor(userId) {
      const row = await prisma.dataExport.findFirst({ where: { userId }, orderBy: { requestedAt: "desc" } });
      return row ? toRecord(row) : null;
    },

    async claim(id, now, retryMs) {
      const stale = new Date(now.getTime() - retryMs);
      const rows = await prisma.$queryRaw<Row[]>`
        UPDATE "data_exports" SET "status" = 'EN_PREPARATION', "claimedAt" = ${ts(now)}
        WHERE "id" = ${id} AND ("status" = 'DEMANDEE' OR ("status" = 'EN_PREPARATION' AND "claimedAt" <= ${ts(stale)}))
        RETURNING "id", "userId", "status", "requestedAt", "claimedAt", "preparedAt", "expiresAt", "downloads", "attempts"`;
      return rows[0] ? toRecord(rows[0]) : null;
    },

    async savePrepared(id, claimedAt, tokenHash, payload, now) {
      const n = await prisma.$executeRaw`
        UPDATE "data_exports" SET "tokenHash" = ${tokenHash}, "payload" = ${payload}, "preparedAt" = ${ts(now)}
        WHERE "id" = ${id} AND "status" = 'EN_PREPARATION' AND "claimedAt" = ${ts(claimedAt)}`;
      return n === 1;
    },

    async complete(id, claimedAt) {
      const n = await prisma.$executeRaw`
        UPDATE "data_exports" SET "status" = 'PRETE' WHERE "id" = ${id} AND "status" = 'EN_PREPARATION' AND "claimedAt" = ${ts(claimedAt)}`;
      return n === 1;
    },

    async release(id, claimedAt, maxAttempts) {
      await prisma.$executeRaw`
        UPDATE "data_exports" SET "attempts" = "attempts" + 1, "tokenHash" = NULL, "payload" = NULL,
          "status" = CASE WHEN "attempts" + 1 >= ${maxAttempts} THEN 'ECHEC' ELSE 'DEMANDEE' END
        WHERE "id" = ${id} AND "status" = 'EN_PREPARATION' AND "claimedAt" = ${ts(claimedAt)}`;
    },

    async download(tokenHash, now, maxDownloads, count) {
      if (!count) {
        const rows = await prisma.$queryRaw<Array<{ payload: string; preparedAt: Date }>>`
          SELECT "payload", "preparedAt" FROM "data_exports"
          WHERE "tokenHash" = ${tokenHash} AND "status" = 'PRETE' AND "expiresAt" > ${ts(now)} AND "payload" IS NOT NULL AND "preparedAt" IS NOT NULL`;
        return rows[0] ?? null;
      }
      // Un seul UPDATE conditionnel : le compteur ne depasse jamais la limite, meme avec des telechargements simultanes.
      const rows = await prisma.$queryRaw<Array<{ payload: string; preparedAt: Date }>>`
        UPDATE "data_exports" SET "downloads" = "downloads" + 1
        WHERE "tokenHash" = ${tokenHash} AND "status" = 'PRETE' AND "expiresAt" > ${ts(now)} AND "downloads" < ${maxDownloads} AND "payload" IS NOT NULL AND "preparedAt" IS NOT NULL
        RETURNING "payload", "preparedAt"`;
      return rows[0] ?? null;
    },

    async revoke(userId, id) {
      const n = await prisma.$executeRaw`
        UPDATE "data_exports" SET "status" = 'REVOQUEE', "tokenHash" = NULL, "payload" = NULL
        WHERE "id" = ${id} AND "userId" = ${userId} AND "status" IN ('DEMANDEE', 'EN_PREPARATION', 'PRETE')`;
      return n === 1;
    },

    async listDue(now, retryMs, limit) {
      const stale = new Date(now.getTime() - retryMs);
      const rows = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "data_exports" WHERE "status" = 'DEMANDEE' OR ("status" = 'EN_PREPARATION' AND "claimedAt" <= ${ts(stale)})
        ORDER BY "requestedAt" LIMIT ${limit}`;
      return rows.map((r) => r.id);
    },

    async expireDue(now, limit) {
      return prisma.$executeRaw`
        UPDATE "data_exports" SET "status" = 'EXPIREE', "tokenHash" = NULL, "payload" = NULL
        WHERE "id" IN (SELECT "id" FROM "data_exports" WHERE "status" = 'PRETE' AND "expiresAt" <= ${ts(now)} LIMIT ${limit})`;
    },

    async purgeOld(before, limit) {
      return prisma.$executeRaw`
        DELETE FROM "data_exports" WHERE "id" IN (
          SELECT "id" FROM "data_exports" WHERE "status" IN ('EXPIREE', 'REVOQUEE', 'ECHEC') AND "expiresAt" < ${ts(before)} LIMIT ${limit})`;
    },
  };
}
