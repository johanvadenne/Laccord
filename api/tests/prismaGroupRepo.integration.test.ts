import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { createPrismaGroupRepo } from "../src/repositories/prismaGroupRepo";

/**
 * Test d'intégration contre la base Postgres réelle : vérifie que
 * createGroupWithAdminMembership est réellement transactionnel (pas
 * seulement "deux appels l'un après l'autre"), ce qu'une implémentation en
 * mémoire ne peut pas démontrer puisqu'elle n'a pas de mécanisme de
 * rollback propre à une transaction de base de données.
 */
const prisma = new PrismaClient();
const repo = createPrismaGroupRepo(prisma);

afterAll(async () => {
  await prisma.$disconnect();
});

describe("prismaGroupRepo.createGroupWithAdminMembership — transaction (intégration DB réelle)", () => {
  it("creates exactly one group and one active administrator membership", async () => {
    const name = `Village-${randomUUID()}`;
    const user = await prisma.user.create({ data: { email: `${randomUUID()}@example.org` } });

    try {
      const { group, membership } = await repo.createGroupWithAdminMembership({
        name,
        adminUserId: user.id,
      });

      expect(group.name).toBe(name);
      expect(membership.role).toBe("ADMINISTRATEUR");
      expect(membership.status).toBe("ACTIF");
      expect(membership.groupId).toBe(group.id);

      const persistedGroup = await prisma.group.findUnique({ where: { id: group.id } });
      expect(persistedGroup).not.toBeNull();
    } finally {
      await prisma.membership.deleteMany({ where: { userId: user.id } });
      await prisma.group.deleteMany({ where: { name } });
      await prisma.user.delete({ where: { id: user.id } });
    }
  });

  it("rolls back the group creation when the membership write fails (no orphan group)", async () => {
    const name = `Village-rollback-${randomUUID()}`;
    const nonExistentUserId = randomUUID(); // violera la contrainte de clé étrangère Membership.userId

    await expect(
      repo.createGroupWithAdminMembership({ name, adminUserId: nonExistentUserId }),
    ).rejects.toBeTruthy();

    const orphan = await prisma.group.findFirst({ where: { name } });
    expect(orphan).toBeNull();
  });
});
