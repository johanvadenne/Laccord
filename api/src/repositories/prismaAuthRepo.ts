import type { PrismaClient } from "@prisma/client";
import type { AuthRepository } from "../domain/repositories";
import type { AuthRequestRecord, User } from "../domain/types";

export function createPrismaAuthRepo(prisma: PrismaClient): AuthRepository {
  return {
    async createAuthRequest(data) {
      // R-111/R-112 : une nouvelle demande invalide toute demande précédente non
      // consommée pour le même e-mail (code ET lien, puisqu'ils sont interchangeables).
      // La transaction garantit qu'aucune requête concurrente ne peut lire l'ancienne
      // demande comme "utilisable" entre les deux opérations.
      return prisma.$transaction(async (tx) => {
        await tx.authRequest.updateMany({
          where: { email: data.email, consumedAt: null },
          data: { consumedAt: data.now },
        });
        return tx.authRequest.create({
          data: {
            email: data.email,
            codeHash: data.codeHash,
            linkTokenHash: data.linkTokenHash,
            expiresAt: data.expiresAt,
            invitationToken: data.invitationToken,
            createdAt: data.now,
          },
        });
      });
    },

    async findLatestAuthRequestByEmail(email): Promise<AuthRequestRecord | null> {
      return prisma.authRequest.findFirst({
        where: { email },
        orderBy: { createdAt: "desc" },
      });
    },

    async findAuthRequestByLinkTokenHash(linkTokenHash): Promise<AuthRequestRecord | null> {
      return prisma.authRequest.findFirst({ where: { linkTokenHash } });
    },

    async countAuthRequestsSince(email, since) {
      return prisma.authRequest.count({
        where: { email, createdAt: { gte: since } },
      });
    },

    async reserveAttempt({ authRequestId, email, since, maxPerCode, maxPerEmail }) {
      return prisma.$transaction(async (tx) => {
        // Un seul réservataire à la fois PAR ADRESSE : la somme des essais et l'incrément sont lus et écrits sous le même verrou.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"auth-attempts:" + email}, 0))`;
        const spent = await tx.authRequest.aggregate({ where: { email, createdAt: { gte: since } }, _sum: { attempts: true } });
        if ((spent._sum.attempts ?? 0) >= maxPerEmail) return { reserved: false as const };
        const rows = await tx.$queryRaw<Array<{ attempts: number }>>`
          UPDATE "auth_requests" SET "attempts" = "attempts" + 1
          WHERE "id" = ${authRequestId} AND "consumedAt" IS NULL AND "attempts" < ${maxPerCode}
          RETURNING "attempts"`;
        const row = rows[0];
        return row ? { reserved: true as const, attempts: row.attempts } : { reserved: false as const };
      }, { maxWait: 15_000, timeout: 15_000 });
    },

    async markConsumed(authRequestId, consumedAt): Promise<boolean> {
      // Mise à jour conditionnelle et atomique : ne réussit que si la demande
      // n'avait pas déjà été consommée par une requête concurrente (évite la
      // double consommation d'un même code/lien, cf. revue sécurité).
      const result = await prisma.authRequest.updateMany({
        where: { id: authRequestId, consumedAt: null },
        data: { consumedAt },
      });
      return result.count === 1;
    },

    async findUserByEmail(email): Promise<User | null> {
      return prisma.user.findUnique({ where: { email } });
    },

    async createUser(data): Promise<User> {
      try {
        return await prisma.user.create({ data: { email: data.email, name: data.name ?? null } });
      } catch (err: unknown) {
        // P2002 : un utilisateur pour cet e-mail a été créé entre-temps par une
        // requête concurrente (deux connexions simultanées à la première visite).
        // On récupère l'utilisateur existant plutôt que de renvoyer une 500.
        if (typeof err === "object" && err !== null && "code" in err && err.code === "P2002") {
          const existing = await prisma.user.findUnique({ where: { email: data.email } });
          if (existing) return existing;
        }
        throw err;
      }
    },

    async findUserById(id): Promise<User | null> {
      return prisma.user.findUnique({ where: { id } });
    },

    async findUsersByIds(ids): Promise<User[]> {
      if (ids.length === 0) return [];
      return prisma.user.findMany({ where: { id: { in: ids } } });
    },

    async setUserName(userId, name): Promise<User> {
      return prisma.user.update({ where: { id: userId }, data: { name } });
    },
  };
}
