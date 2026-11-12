#!/usr/bin/env node
// Controle d'orphelins : pour CHAQUE colonne dont le nom finit par `UserId` (ou vaut `userId`), compte les lignes dont la valeur
// ne correspond a aucun utilisateur. Sert avant d'ajouter une cle etrangere et ensuite comme controle d'integrite.
// Usage : node scripts/check-orphans.mjs [--json]   (DATABASE_URL de l'environnement ou de api/.env, via dotenv)
// `--validate` : VALIDE les cles etrangeres vers users posees NOT VALID dont la colonne n'a aucun orphelin.
// Code de sortie : 0 = aucun orphelin, 1 = au moins un orphelin, 2 = erreur.
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "api", "package.json"));
require("dotenv").config({ path: path.join(root, "api", ".env") });
const pg = require("pg");

const url = process.env.DATABASE_URL;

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
const asJson = process.argv.includes("--json");
const validate = process.argv.includes("--validate");
const client = new pg.Client({ connectionString: url.replace(/\?.*$/, "") });
await client.connect();
try {
  const cols = await client.query(`
    SELECT c.table_name AS t, c.column_name AS col,
      EXISTS (SELECT 1 FROM pg_constraint k JOIN pg_class r ON r.oid = k.conrelid JOIN pg_attribute a ON a.attrelid = r.oid AND a.attnum = ANY (k.conkey)
              WHERE k.contype = 'f' AND r.relname = c.table_name AND a.attname = c.column_name) AS has_fk
    FROM information_schema.columns c
    JOIN information_schema.tables tb ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name AND tb.table_type = 'BASE TABLE'
    WHERE c.table_schema = 'public' AND c.column_name ILIKE '%userid' AND c.table_name <> 'users'
    ORDER BY 1, 2`);
  const report = [];
  let orphans = 0;
  for (const { t, col, has_fk } of cols.rows) {
    // Identifiants issus du catalogue (pas d'entree utilisateur), cites.
    const q = `SELECT count(*)::int AS n FROM "${t}" x WHERE x."${col}" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = x."${col}")`;
    const n = (await client.query(q)).rows[0].n;
    orphans += n;
    report.push({ table: t, column: col, hasForeignKey: has_fk, orphans: n });
  }
  if (asJson) console.log(JSON.stringify(report, null, 2));
  else {
    for (const r of report) console.log(`${r.orphans === 0 ? "ok     " : "ORPHAN "} ${r.hasForeignKey ? "FK   " : "noFK "} ${r.table}.${r.column}${r.orphans ? ` : ${r.orphans}` : ""}`);
    console.log(`\n${report.length} colonnes controlees, ${report.filter((r) => !r.hasForeignKey).length} sans cle etrangere, ${orphans} orphelin(s).`);
  }
  if (validate) {
    const pending = await client.query(`
      SELECT k.conname, r.relname AS t, a.attname AS col FROM pg_constraint k JOIN pg_class r ON r.oid = k.conrelid
      JOIN pg_attribute a ON a.attrelid = r.oid AND a.attnum = k.conkey[1]
      WHERE k.contype = 'f' AND NOT k.convalidated AND k.confrelid = 'users'::regclass`);
    for (const p of pending.rows) {
      const clean = report.find((r) => r.table === p.t && r.column === p.col)?.orphans === 0;
      if (!clean) console.log(`reste NOT VALID (orphelins) : ${p.conname}`);
      else {
        await client.query(`ALTER TABLE "${p.t}" VALIDATE CONSTRAINT "${p.conname}"`);
        console.log(`validee : ${p.conname}`);
      }
    }
  }
  process.exitCode = orphans === 0 ? 0 : 1;
} catch (e) {
  console.error("controle impossible :", e instanceof Error ? e.message : e);
  process.exitCode = 2;
} finally {
  await client.end();
}
