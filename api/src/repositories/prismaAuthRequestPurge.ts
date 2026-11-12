import type { PrismaClient } from "@prisma/client";

/**
 * Purge periodique des demandes de connexion expirees (tranche 15) : `auth_requests.email` est une donnee personnelle conservee sans raison
 * apres l'expiration (15 minutes). On garde 24 h de marge (compteurs de debit par adresse). Par lots, via l'index sur (email, createdAt) / expiresAt.
 */
export async function purgeExpiredAuthRequests(prisma: PrismaClient, now: Date, batch = 500): Promise<number> {
  const before = new Date(now.getTime() - 24 * 3_600_000);
  let total = 0;
  for (;;) {
    const n = await prisma.$executeRaw`
      DELETE FROM "auth_requests" WHERE "id" IN (
        SELECT "id" FROM "auth_requests" WHERE "expiresAt" < (${before}::timestamptz AT TIME ZONE 'UTC') LIMIT ${batch})`;
    total += n;
    if (n < batch) return total;
  }
}
