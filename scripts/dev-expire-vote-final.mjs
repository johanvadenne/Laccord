#!/usr/bin/env node
// Outil de TEST : avance l'échéance du vote final d'un sujet dans une base JETABLE (copie de laccord_dev créée par
// scripts/copy-dev-db.mjs), pour qu'un test d'intégration puisse lire un résultat RÉVÉLÉ sans attendre plusieurs jours.
//   DATABASE_URL=<url d'une copie> node scripts/dev-expire-vote-final.mjs <sujetId>
// Garde-fous : refuse tout hôte non local et toute base dont le nom ne commence pas par `laccord_copy_` (donc jamais
// laccord_dev, ni laccord_test, ni la production). Ne lit jamais api/.env.
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "api", "package.json"));
const pg = require("pg");

const url = process.env.DATABASE_URL;
const sujetId = process.argv[2];
if (!url || !sujetId || !/^[A-Za-z0-9_-]{1,64}$/.test(sujetId)) {
  console.error("usage: DATABASE_URL=<copie jetable> node scripts/dev-expire-vote-final.mjs <sujetId>");
  process.exit(2);
}
const parsed = new URL(url);
const database = decodeURIComponent(parsed.pathname.slice(1));
if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(parsed.hostname.toLowerCase()) || !/^laccord_copy_[a-z0-9_]+$/.test(database)) {
  console.error(`Refusé : base « ${database} » sur ${parsed.hostname} (seule une copie locale laccord_copy_* est admise).`);
  process.exit(2);
}
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const r = await client.query(
    `UPDATE "sujets" SET "voteFinalDeadline" = now() - interval '1 hour' WHERE "id" = $1 AND "status" = 'VOTE_FINAL'`,
    [sujetId],
  );
  console.log(`echeance avancee : ${r.rowCount} sujet`);
  if (r.rowCount !== 1) process.exitCode = 1;
} finally {
  await client.end();
}
