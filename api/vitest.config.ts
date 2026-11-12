import "dotenv/config";
import { defineConfig } from "vitest/config";
import { testDatabaseUrl, withConnectionLimit } from "./tests/support/testDb";

/**
 * Tranche 14 : les tests tournent sur une base DEDIEE (`laccord_test`, voir tests/globalSetup.ts), jamais sur la base de
 * dev. DATABASE_URL du process est REMPLACEE par l'URL de la base de test avant le demarrage des workers.
 *
 * Chaque test d'integration ouvre un PrismaClient : le pool de chacun est borne a 8 connexions (sinon 2 x coeurs + 1 par
 * fichier depasse `max_connections`). Le serveur de dev a sa propre base : il ne partage plus ni les taches pg-boss ni les
 * plafonds avec les tests.
 */
const testUrl = testDatabaseUrl(process.env);
if (testUrl) process.env.DATABASE_URL = testUrl; // vu par le globalSetup (meme process)

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    globalSetup: testUrl ? ["./tests/globalSetup.ts"] : [],
    // Concurrence bornée (tranche 14) : au plus 4 fichiers de test en parallèle (défaut = nombre de coeurs, 16 ici) et 4 connexions par client
    // Prisma de test, pour que le pic de connexions sur laccord_test reste < 40 et que la suite passe même quand une API de dev déjà utilisée en
    // tient 28 sur un Postgres à max_connections=100.
    pool: "forks",
    poolOptions: { forks: { maxForks: 4, minForks: 1 } },
    setupFiles: ["./tests/support/assertTestDb.ts"],
    env: testUrl ? { DATABASE_URL: withConnectionLimit(testUrl) } : {},
  },
});
