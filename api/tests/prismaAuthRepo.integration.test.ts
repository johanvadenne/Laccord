import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { createPrismaAuthRepo } from "../src/repositories/prismaAuthRepo";

/**
 * Test d'intégration contre la base Postgres réelle (DATABASE_URL de l'environnement
 * de développement, cf. api/.env). Contrairement aux autres tests (MemoryAuthRepo),
 * celui-ci vérifie une vraie course entre deux transactions concurrentes au niveau
 * de la base — un scénario que l'implémentation en mémoire ne peut pas reproduire
 * fidèlement puisqu'elle n'a pas de verrou/contrainte unique concurrent réel.
 */
const prisma = new PrismaClient();
const repo = createPrismaAuthRepo(prisma);

afterAll(async () => {
  await prisma.$disconnect();
});

describe("prismaAuthRepo.createUser — course à la création (intégration DB réelle)", () => {
  it("resolves two concurrent createUser calls for the same e-mail to a single user, without throwing", async () => {
    const email = `concurrent-${randomUUID()}@example.org`;

    try {
      const [userA, userB] = await Promise.all([
        repo.createUser({ email }),
        repo.createUser({ email }),
      ]);

      expect(userA.id).toBe(userB.id);
      expect(userA.email).toBe(email);

      const all = await prisma.user.findMany({ where: { email } });
      expect(all).toHaveLength(1);
    } finally {
      await prisma.user.deleteMany({ where: { email } });
    }
  });
});
