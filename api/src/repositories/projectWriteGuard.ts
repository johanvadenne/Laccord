import type { Prisma } from "@prisma/client";
import { ProjectClosedError } from "../domain/repositories";

/**
 * Garde ATOMIQUE « projet non clos » pour les écritures de vote (vote d'intérêt,
 * vote de choix, vote final), SEC-5 / DB-M4.
 *
 * `isSujetReadOnly` lit `projectClosedAt` AVANT d'écrire : sans atomicité, une
 * clôture qui s'engage entre la lecture et l'écriture laisse passer le vote.
 * Ici la transaction d'écriture prend `SELECT ... FOR SHARE` sur la ligne du
 * projet ET relit son statut : la clôture (`UPDATE projects`) prend un verrou
 * exclusif de ligne, donc
 *  - clôture en cours -> le vote attend la fin de la clôture, relit `CLOS`
 *    (re-évaluation READ COMMITTED) et est refusé ;
 *  - vote en cours -> la clôture attend la fin du vote, qui est donc antérieur.
 *
 * Fenêtre RESTANTE (voir `permissions.ts`) : les autres écritures (arguments,
 * questions, problèmes, etc.) ne passent que par la garde non atomique.
 */
export async function assertProjectOpenForSujet(tx: Prisma.TransactionClient, sujetId: string): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT p."id" FROM "projects" p
    JOIN "sujets" s ON s."projectId" = p."id"
    WHERE s."id" = ${sujetId} AND p."status" = 'EN_COURS'
    FOR SHARE OF p`;
  if (rows.length === 0) throw new ProjectClosedError();
}

export async function assertProjectOpenForChoix(tx: Prisma.TransactionClient, choixId: string): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT p."id" FROM "projects" p
    JOIN "sujets" s ON s."projectId" = p."id"
    JOIN "choix" c ON c."sujetId" = s."id"
    WHERE c."id" = ${choixId} AND p."status" = 'EN_COURS'
    FOR SHARE OF p`;
  if (rows.length === 0) throw new ProjectClosedError();
}
