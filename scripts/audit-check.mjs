#!/usr/bin/env node
// Audit des dependances : echoue sur toute alerte high/critical NON consignee dans scripts/audit-exceptions.json.
// Usage : node scripts/audit-check.mjs <api|web>   (depuis la racine)
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workspace = process.argv[2];
if (!["api", "web"].includes(workspace)) {
  console.error("usage: node scripts/audit-check.mjs <api|web>");
  process.exit(2);
}
// Cle d'exception = (id, package) : un meme avis sur un AUTRE paquet n'est pas couvert. Une exception perimee (reviewBefore) echoue.
const exceptions = new Map(JSON.parse(readFileSync(path.join(root, "scripts", "audit-exceptions.json"), "utf8")).exceptions.map((e) => [`${e.id}|${e.package}`, e]));
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const run = spawnSync(npm, ["audit", "--json"], { cwd: path.join(root, workspace), encoding: "utf8", shell: process.platform === "win32" });
let report;
try {
  report = JSON.parse(run.stdout);
} catch {
  console.error("npm audit : sortie illisible (reseau indisponible ?)", (run.stderr ?? "").slice(0, 300));
  process.exit(2);
}
const found = new Map();
for (const [name, v] of Object.entries(report.vulnerabilities ?? {})) {
  for (const via of v.via) {
    if (typeof via !== "object" || !["high", "critical"].includes(via.severity)) continue;
    found.set(`${via.url.split("/").pop()}|${name}`, { id: via.url.split("/").pop(), package: name, severity: via.severity, title: via.title });
  }
}
let blocking = 0;
const today = new Date().toISOString().slice(0, 10);
for (const [key, info] of found) {
  const id = info.id;
  const exception = exceptions.get(key);
  if (exception && exception.reviewBefore && exception.reviewBefore < today) {
    blocking++;
    console.error(`EXCEPTION PERIMEE (revue avant ${exception.reviewBefore}) ${info.severity.padEnd(8)} ${id} (${info.package}) : revoir la justification`);
  } else if (exception) console.log(`exception consignee  ${info.severity.padEnd(8)} ${id} (${info.package}) revue avant ${exception.reviewBefore ?? "?"} : ${exception.reason.slice(0, 70)}...`);
  else {
    blocking++;
    console.error(`ALERTE NON CONSIGNEE ${info.severity.padEnd(8)} ${id} (${info.package}) : ${info.title}`);
  }
}
console.log(`${workspace} : ${found.size} alerte(s) high/critical, ${blocking} non consignee(s).`);
process.exit(blocking === 0 ? 0 : 1);
