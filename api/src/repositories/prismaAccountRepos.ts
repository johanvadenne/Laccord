import { Prisma, type PrismaClient } from "@prisma/client";
import type { CreateEmailChangeResult, DeviceRecordOutcome, EmailChangeRecord, EmailChangeRepository, KnownDeviceRepository } from "../domain/accountRepositories";

const HOUR = 3_600_000;

/** Verrou consultatif de transaction sur une cle texte (serialise les operations de plafond, comme les sessions). */
async function lock(tx: Prisma.TransactionClient, key: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}

export function createPrismaEmailChangeRepo(prisma: PrismaClient): EmailChangeRepository {
  return {
    async create(input): Promise<CreateEmailChangeResult> {
      return prisma.$transaction(async (tx) => {
        await lock(tx, `email-change-user:${input.userId}`);
        const since = new Date(input.now.getTime() - HOUR);
        const mine = await tx.emailChangeRequest.count({ where: { userId: input.userId, createdAt: { gte: since } } });
        const last = await tx.emailChangeRequest.findFirst({ where: { userId: input.userId }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
        if (last && input.now.getTime() - last.createdAt.getTime() < input.gapMs) return { created: false, reason: "GAP" };
        if (mine >= input.maxPerUserPerHour) return { created: false, reason: "USER_RATE" };
        await tx.emailChangeRequest.updateMany({ where: { userId: input.userId, consumedAt: null }, data: { consumedAt: input.now } });
        const row = await tx.emailChangeRequest.create({ data: { userId: input.userId, newEmail: input.newEmail, codeHash: input.codeHash, expiresAt: input.expiresAt, createdAt: input.now } });
        return { created: true, id: row.id };
      });
    },

    async reserveAttempt({ userId, now, maxAttempts }): Promise<EmailChangeRecord | null> {
      // Un seul UPDATE conditionnel : l'essai est reserve atomiquement, des essais simultanes ne depassent jamais le budget.
      const rows = await prisma.$queryRaw<EmailChangeRecord[]>`
        UPDATE "email_change_requests" SET "attempts" = "attempts" + 1
        WHERE "id" = (
          SELECT "id" FROM "email_change_requests"
          WHERE "userId" = ${userId} AND "consumedAt" IS NULL AND "expiresAt" > (${now}::timestamptz AT TIME ZONE 'UTC')
          ORDER BY "createdAt" DESC, "id" DESC LIMIT 1 FOR UPDATE)
          AND "attempts" < ${maxAttempts} AND "consumedAt" IS NULL
        RETURNING "id", "userId", "newEmail", "codeHash", "attempts", "expiresAt", "consumedAt", "createdAt"`;
      return rows[0] ?? null;
    },

    async apply({ requestId, userId, now }) {
      try {
        return await prisma.$transaction(async (tx) => {
          await lock(tx, `email-change-user:${userId}`);
          const consumed = await tx.emailChangeRequest.updateMany({ where: { id: requestId, userId, consumedAt: null }, data: { consumedAt: now } });
          if (consumed.count !== 1) return { ok: false as const, reason: "GONE" as const };
          const request = await tx.emailChangeRequest.findUniqueOrThrow({ where: { id: requestId } });
          const before = await tx.user.findUnique({ where: { id: userId }, select: { email: true, deletedAt: true } });
          if (!before || before.deletedAt !== null) return { ok: false as const, reason: "GONE" as const };
          // La contrainte d'unicite tranche une course avec une autre inscription : P2002 -> annulation de toute la transaction.
          await tx.user.update({ where: { id: userId }, data: { email: request.newEmail } });
          // Les autres demandes sont CONSERVEES (consommees) : l'anonymisation en a besoin pour retrouver toutes les adresses saisies ; la purge periodique les efface.
          await tx.emailChangeRequest.updateMany({ where: { userId, id: { not: requestId }, consumedAt: null }, data: { consumedAt: now } });
          // L'ANCIENNE adresse ne doit laisser aucune trace : on la purge DES LA BASCULE (et on n'en conserve aucune liste), sinon une suppression
          // ulterieure du compte ne saurait plus la retrouver. Correspondance EXACTE sur l'adresse normalisee, jamais une sous-chaine.
          const old = before.email.trim().toLowerCase();
          await tx.$executeRaw`DELETE FROM "auth_requests" WHERE "email" = ${old}`;
          const hasBoss = (await tx.$queryRaw<Array<{ exists: boolean }>>`SELECT to_regclass('pgboss.job') IS NOT NULL AS "exists"`)[0]?.exists === true;
          if (hasBoss) {
            await tx.$executeRaw`DELETE FROM pgboss.job WHERE lower(data->>'to') = ${old}`;
            await tx.$executeRaw`DELETE FROM pgboss.archive WHERE lower(data->>'to') = ${old}`;
          }
          return { ok: true as const, oldEmail: before.email, newEmail: request.newEmail };
        });
      } catch (err: unknown) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return { ok: false, reason: "TAKEN" };
        throw err;
      }
    },

    async purgeExpired(before, limit) {
      return prisma.$executeRaw`
        DELETE FROM "email_change_requests" WHERE "id" IN (
          SELECT "id" FROM "email_change_requests" WHERE "expiresAt" < (${before}::timestamptz AT TIME ZONE 'UTC') LIMIT ${limit})`;
    },
  };
}

export function createPrismaKnownDeviceRepo(prisma: PrismaClient): KnownDeviceRepository {
  return {
    async record({ userId, fingerprintHash, label, now, maxAlertsPerDay }): Promise<DeviceRecordOutcome> {
      return prisma.$transaction(async (tx) => {
        await lock(tx, `known-device:${userId}`);
        const existing = await tx.knownDevice.findUnique({ where: { userId_fingerprintHash: { userId, fingerprintHash } } });
        if (existing) {
          await tx.knownDevice.update({ where: { id: existing.id }, data: { lastSeenAt: now } });
          return "KNOWN";
        }
        const others = await tx.knownDevice.count({ where: { userId } });
        const first = others === 0;
        let alert = false;
        if (!first) {
          const sentToday = await tx.knownDevice.count({ where: { userId, alertSentAt: { gt: new Date(now.getTime() - 24 * HOUR) } } });
          alert = sentToday < maxAlertsPerDay;
        }
        await tx.knownDevice.create({ data: { userId, fingerprintHash, label, firstSeenAt: now, lastSeenAt: now, alertSentAt: alert ? now : null } });
        return first ? "FIRST" : alert ? "NEW_ALERT" : "NEW_SILENT";
      });
    },
  };
}
