import type { Prisma } from "@prisma/client";

/**
 * Verrou consultatif transactionnel PAR GROUPE qui sérialise toute écriture
 * pouvant retirer ou rétrograder un administrateur actif (départ, exclusion,
 * changement de statut). Il doit être pris au tout début de la transaction,
 * avant de relire le membership et de compter les administrateurs restants :
 * sans lui, deux transactions concurrentes verraient chacune « un autre
 * administrateur » et laisseraient le groupe sans administrateur.
 */
export async function lockGroupMembership(tx: Prisma.TransactionClient, groupId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`group-leave:${groupId}`}, 0))`;
}

/**
 * Vrai si le groupe a au moins un administrateur EFFECTIVEMENT actif autre que `exceptMembershipId` : statut Actif ET aucune
 * Sanction(SUSPENSION) non expirée à `now` (la suspension ne change pas `memberships.status`, voir `GroupRepository.findMembership`).
 * Notion unique pour le départ, l'exclusion, le changement de rôle, la suppression de compte et l'anonymisation. À appeler sous
 * `lockGroupMembership`. Utilise l'index (userId, niveau, expireAt) des sanctions.
 */
export async function hasOtherActiveAdmin(
  tx: Pick<Prisma.TransactionClient, "membership" | "sanction">,
  groupId: string,
  exceptMembershipId: string,
  now: Date,
): Promise<boolean> {
  const admins = await tx.membership.findMany({
    where: { groupId, role: "ADMINISTRATEUR", status: "ACTIF", id: { not: exceptMembershipId } },
    select: { userId: true },
  });
  if (admins.length === 0) return false;
  const suspended = await tx.sanction.findMany({
    where: { groupId, userId: { in: admins.map((a) => a.userId) }, niveau: "SUSPENSION", expireAt: { gt: now } },
    select: { userId: true },
  });
  const suspendedIds = new Set(suspended.map((s) => s.userId));
  return admins.some((a) => !suspendedIds.has(a.userId));
}
