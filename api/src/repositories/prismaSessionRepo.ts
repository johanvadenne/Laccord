import type { PrismaClient } from "@prisma/client";
import type { SessionRecord, SessionRepository } from "../domain/sessionService";

/** Depot des sessions serveur (tranche 14). Seules des empreintes HMAC de jetons sont stockees. */
function asRecord(row: { id: string; userId: string; tokenHash: string; previousTokenHash: string | null; olderTokenHash: string | null; rotatedAt: Date; createdAt: Date; lastSeenAt: Date; expiresAt: Date; revokedAt: Date | null; origin: string; device: string }): SessionRecord {
  return { ...row, origin: row.origin === "LEGACY" ? "LEGACY" : "LOGIN" };
}

function nullable(row: Parameters<typeof asRecord>[0] | null): SessionRecord | null {
  return row ? asRecord(row) : null;
}

export function createPrismaSessionRepo(prisma: PrismaClient): SessionRepository {
  return {
    create: async ({ userId, tokenHash, device, now, expiresAt }) =>
      asRecord(await prisma.session.create({ data: { userId, tokenHash, device, createdAt: now, lastSeenAt: now, rotatedAt: now, expiresAt } })),

    findById: async (id) => nullable(await prisma.session.findUnique({ where: { id } })),
    findByTokenHash: async (tokenHash) => nullable(await prisma.session.findUnique({ where: { tokenHash } })),
    findByPreviousTokenHash: async (hash) => nullable(await prisma.session.findFirst({ where: { OR: [{ previousTokenHash: hash }, { olderTokenHash: hash }] } })),

    async touch(id, now, expiresAt) {
      await prisma.session.updateMany({ where: { id, revokedAt: null }, data: { lastSeenAt: now, expiresAt } });
    },

    async rotate(id, expectedTokenHash, newTokenHash, now) {
      const r = await prisma.session.updateMany({
        where: { id, tokenHash: expectedTokenHash, revokedAt: null },
        data: { previousTokenHash: expectedTokenHash, olderTokenHash: null, tokenHash: newTokenHash, rotatedAt: now },
      });
      return r.count === 1;
    },

    async revoke(id, userId, now) {
      const r = await prisma.session.updateMany({ where: { id, userId, revokedAt: null }, data: { revokedAt: now } });
      return r.count === 1;
    },

    async revokeAll(userId, now, exceptId) {
      const r = await prisma.session.updateMany({
        where: { userId, revokedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) },
        data: { revokedAt: now },
      });
      return r.count;
    },

    listActive: async (userId, now) => (await prisma.session.findMany({ where: { userId, revokedAt: null, expiresAt: { gt: now } } })).map(asRecord),

    countCreatedSince: (userId, since) => prisma.session.count({ where: { userId, createdAt: { gte: since } } }),

    async convertLegacy({ userId, tokenHash, device, now, graceEnd, windowMs, expiresAt, maxPerMinute }) {
      return prisma.$transaction(async (tx) => {
        // Une conversion à la fois PAR PERSONNE : les requêtes simultanées d'un même appareil convergent vers UNE session.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"session-legacy:" + userId}, 0))`;
        if (now.getTime() >= graceEnd.getTime()) return { kind: "REFUSED" as const };
        const user = await tx.user.findUnique({ where: { id: userId }, select: { legacyCookiesUntil: true } });
        if (!user) return { kind: "REFUSED" as const };
        let until = user.legacyCookiesUntil;
        if (until === null) {
          // Fenêtre ouverte à la PREMIÈRE conversion seulement : aucune écriture sur users aux requêtes suivantes.
          until = new Date(now.getTime() + windowMs);
          await tx.user.updateMany({ where: { id: userId, legacyCookiesUntil: null }, data: { legacyCookiesUntil: until } });
        }
        if (until.getTime() <= now.getTime()) return { kind: "REFUSED" as const };
        const existing = await tx.session.findFirst({
          where: { userId, origin: "LEGACY", device, revokedAt: null, createdAt: { gte: new Date(now.getTime() - windowMs) } },
          orderBy: { createdAt: "desc" },
        });
        if (existing) return { kind: "EXISTING" as const, session: asRecord(existing) };
        const recent = await tx.session.count({ where: { userId, createdAt: { gte: new Date(now.getTime() - 60_000) } } });
        if (recent >= maxPerMinute) return { kind: "REFUSED" as const };
        const created = await tx.session.create({ data: { userId, tokenHash, device, origin: "LEGACY", createdAt: now, lastSeenAt: now, rotatedAt: now, expiresAt } });
        return { kind: "CREATED" as const, session: asRecord(created) };
      });
    },

    async legacyGraceStart() {
      const row = await prisma.appSetting.findUnique({ where: { key: "legacy_cookie_grace_start" } });
      return row?.value ?? null;
    },

    async rotateFromPrevious(id, usedPreviousHash, newTokenHash, now) {
      // Le jeton COURANT devient « plus ancien » (toujours valable) ; le jeton présenté reste valable ; le nouveau devient le courant.
      const n = await prisma.$executeRaw`
        UPDATE "sessions" SET "olderTokenHash" = "tokenHash", "tokenHash" = ${newTokenHash}, "rotatedAt" = (${now}::timestamptz AT TIME ZONE 'UTC')
        WHERE "id" = ${id} AND "revokedAt" IS NULL AND ("previousTokenHash" = ${usedPreviousHash} OR "olderTokenHash" = ${usedPreviousHash})`;
      return n === 1;
    },

    async replaceTokenHash(id, oldHash, newHash) {
      const r = await prisma.session.updateMany({ where: { id, tokenHash: oldHash }, data: { tokenHash: newHash } });
      return r.count === 1;
    },

    async expireLegacyCookies(userId, now) {
      await prisma.user.updateMany({ where: { id: userId }, data: { legacyCookiesUntil: now } });
    },

    async deleteStale(before, limit) {
      // Par lots, via les index sur expiresAt / revokedAt.
      return prisma.$executeRaw`
        DELETE FROM "sessions" WHERE "id" IN (
          SELECT "id" FROM "sessions" WHERE "expiresAt" < (${before}::timestamptz AT TIME ZONE 'UTC') OR "revokedAt" < (${before}::timestamptz AT TIME ZONE 'UTC') ORDER BY "createdAt" LIMIT ${limit})`;
    },
  };
}
