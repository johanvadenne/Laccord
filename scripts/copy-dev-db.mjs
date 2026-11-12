#!/usr/bin/env node
// Copie l'etat ACTUEL de la base de dev dans une base jetable (CREATE DATABASE ... TEMPLATE), pour y essayer les
// migrations sur des donnees reelles sans jamais toucher a la base source. Usage :
//   node scripts/copy-dev-db.mjs create laccord_copy_x   -> cree la copie et affiche son URL
//   node scripts/copy-dev-db.mjs drop laccord_copy_x     -> la supprime
// Exige qu'aucune autre session ne soit connectee a la base source (limite de Postgres pour TEMPLATE) ; sinon, arreter
// SEULEMENT les processus lances par vous. Refuse tout nom qui ne commence pas par `laccord_copy_`.
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "api", "package.json"));
require("dotenv").config({ path: path.join(root, "api", ".env") });
const pg = require("pg");

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const targetUrl = process.env.DATABASE_URL;
if (!targetUrl) {
  console.error("DATABASE_URL absente (variable d'environnement ou api/.env) : rien a faire.");
  process.exit(2);
}
const targetHost = new URL(targetUrl).hostname;
console.log(`serveur : ${targetHost}:${new URL(targetUrl).port || 5432}`);
if (!LOCAL_HOSTS.has(targetHost.toLowerCase()) && !process.argv.includes("--allow-remote")) {
  console.error(`Hote non local refuse (${targetHost}) : relancer avec --allow-remote si c'est voulu.`);
  process.exit(2);
}

const [, , op, name] = process.argv;
if (!["create", "drop"].includes(op) || !name || !/^laccord_copy_[a-z0-9_]+$/.test(name)) {
  console.error("usage: node scripts/copy-dev-db.mjs create|drop laccord_copy_<suffixe>");
  process.exit(2);
}
const base = new URL(process.env.DATABASE_URL);
const source = decodeURIComponent(base.pathname.slice(1));
const admin = new URL(base);
admin.pathname = "/postgres";
admin.search = "";
const client = new pg.Client({ connectionString: admin.toString() });
await client.connect();
try {
  await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  if (op === "create") {
    await client.query(`CREATE DATABASE "${name}" TEMPLATE "${source}"`);
    const url = new URL(base);
    url.pathname = `/${name}`;
    url.search = "";
    console.log(url.toString());
  }
} finally {
  await client.end();
}
