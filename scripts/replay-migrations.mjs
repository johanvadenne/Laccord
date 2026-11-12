#!/usr/bin/env node
// Rejoue TOUTES les migrations sur une base jetable vierge, verifie que le schema obtenu correspond a schema.prisma
// (prisma migrate diff vide), puis supprime la base. Usage : node scripts/replay-migrations.mjs (depuis la racine).
// La base d'administration est deduite de DATABASE_URL (variable d'environnement ou api/.env, lu par dotenv sans etre affiche).
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const apiDir = path.join(root, "api");
const require = createRequire(path.join(apiDir, "package.json"));
require("dotenv").config({ path: path.join(apiDir, ".env") });
const pg = require("pg");
const prismaCli = require.resolve("prisma/build/index.js");

const base = process.env.DATABASE_URL;
if (!base) {
  console.error("DATABASE_URL absente : impossible de rejouer les migrations.");
  process.exit(1);
}
const name = process.env.REPLAY_DB_NAME ?? "laccord_replay_x";
// Seul le prefixe jetable est accepte : jamais laccord, laccord_dev ni une base de test.
if (!/^laccord_replay_[a-z0-9_]+$/.test(name)) {
  console.error(`Nom de base de rejeu refuse : ${name} (prefixe laccord_replay_ obligatoire)`);
  process.exit(1);
}
const LOCAL = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
if (!LOCAL.has(new URL(base).hostname.toLowerCase()) && !process.argv.includes("--allow-remote")) {
  console.error(`Hote non local refuse (${new URL(base).hostname}) : relancer avec --allow-remote si c'est voulu (CI).`);
  process.exit(1);
}
console.log(`rejeu: serveur ${new URL(base).hostname}:${new URL(base).port || 5432}, base jetable ${name}`);
const admin = new URL(base);
admin.pathname = "/postgres";
admin.search = "";
const target = new URL(base);
target.pathname = `/${name}`;
target.search = "";

const client = new pg.Client({ connectionString: admin.toString() });
await client.connect();
let failed = false;
try {
  await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  await client.query(`CREATE DATABASE "${name}"`);
  const env = { ...process.env, DATABASE_URL: target.toString() };
  const schema = path.join(apiDir, "prisma", "schema.prisma");
  console.log(`rejeu: migrate deploy sur ${name}`);
  execFileSync(process.execPath, [prismaCli, "migrate", "deploy", "--schema", schema], { cwd: apiDir, env, stdio: "inherit" });
  console.log("rejeu: migrate diff (doit etre vide)");
  execFileSync(
    process.execPath,
    [prismaCli, "migrate", "diff", "--from-url", target.toString(), "--to-schema-datamodel", schema, "--exit-code"],
    { cwd: apiDir, env, stdio: "inherit" },
  );
  console.log("rejeu: OK");
} catch (e) {
  failed = true;
  console.error("rejeu: ECHEC", e instanceof Error ? e.message : e);
} finally {
  await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`).catch(() => {});
  await client.end();
}
process.exit(failed ? 1 : 0);
