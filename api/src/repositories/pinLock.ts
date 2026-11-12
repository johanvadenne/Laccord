import type { Prisma } from "@prisma/client";

/**
 * Verrou consultatif transactionnel par utilisateur pour TOUTE écriture sur ses
 * épingles (positions denses 0..n-1). Partagé entre le dépôt d'épingles et les
 * écritures d'appartenance (départ, exclusion) qui retirent l'épingle du groupe
 * quitté. Ordre de prise des verrous (jamais inversé, pour éviter les
 * interblocages) : verrou du groupe (`groupMembershipLock`) puis verrou des
 * épingles ; le dépôt d'épingles ne prend jamais de verrou de groupe.
 */
export async function lockUserPins(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`group-pins:${userId}`}, 0))`;
}

/** Réécrit les positions de l'utilisateur en suite dense 0..n-1 (selon l'ordre actuel). À appeler sous `lockUserPins`. */
export async function renumberPins(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  const pins = await tx.groupPin.findMany({ where: { userId }, orderBy: { position: "asc" } });
  for (const [index, pin] of pins.entries()) {
    if (pin.position !== index) await tx.groupPin.update({ where: { id: pin.id }, data: { position: index } });
  }
}

/** Retire l'épingle d'un groupe quitté / exclu (sous le verrou des épingles) et recompacte. */
export async function removePinForGroup(tx: Prisma.TransactionClient, userId: string, groupId: string): Promise<void> {
  await lockUserPins(tx, userId);
  const result = await tx.groupPin.deleteMany({ where: { userId, groupId } });
  if (result.count > 0) await renumberPins(tx, userId);
}
