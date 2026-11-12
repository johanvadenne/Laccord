import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { adminUrl, assertTestDatabase, databaseName } from "./support/testDb";

/**
 * Cree (de zero) et migre la base de test avant toute suite. La base est detruite puis recreee a chaque lancement :
 * schema vierge, pg-boss sans tache residuelle, aucune donnee de dev. Le garde-fou refuse toute base dont le nom ne se
 * termine pas par `_test` (DROP DATABASE ... FORCE n'est jamais emis sur une autre base).
 */
export default async function setup(): Promise<void> {
  const url = process.env.DATABASE_URL;
  assertTestDatabase(url);
  const name = databaseName(url);
  if (!/^[a-z0-9_]+$/i.test(name)) throw new Error(`Nom de base de test invalide : ${name}`);

  const admin = new pg.Client({ connectionString: adminUrl(url) });
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await admin.query(`CREATE DATABASE "${name}"`);
  } finally {
    await admin.end();
  }

  const here = path.dirname(fileURLToPath(import.meta.url));
  const apiDir = path.resolve(here, "..");
  const prismaCli = createRequire(import.meta.url).resolve("prisma/build/index.js");
  execFileSync(process.execPath, [prismaCli, "migrate", "deploy", "--schema", path.join(apiDir, "prisma", "schema.prisma")], {
    cwd: apiDir,
    env: { ...process.env, DATABASE_URL: url },
    stdio: "pipe",
  });
}
