/**
 * EXPLAIN des requetes les plus frequentes (tranche 14) : accueil, listes, agenda, notifications.
 *
 * Cree une base JETABLE (`laccord_explain_x`), y seme un volume realiste (SQL generate_series), execute les VRAIES requetes des
 * depots Prisma en capturant leur SQL (log `query`), puis rejoue chacune sous `EXPLAIN (ANALYZE, BUFFERS)` (lectures) ou
 * `EXPLAIN` (ecritures) et ecrit un resume Markdown. La base est supprimee a la fin. Jamais la base de dev.
 *
 * Usage (depuis api/) : npx tsx tools/explainHotQueries.ts > ../doc/explain-requetes.md
 */
import "dotenv/config";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import pg from "pg";
import { createPrismaAnnouncementRepo } from "../src/repositories/prismaAnnouncementRepo";
import { createPrismaEventRepo } from "../src/repositories/prismaEventRepo";
import { createPrismaHomeRepo } from "../src/repositories/prismaHomeRepo";
import { createPrismaNotificationRepo } from "../src/repositories/prismaNotificationRepo";
import { createPrismaPollRepo } from "../src/repositories/prismaPollRepo";
import { createPrismaProjectRepo } from "../src/repositories/prismaProjectRepo";
import { createPrismaSujetRepo } from "../src/repositories/prismaSujetRepo";
import { testCodec } from "../tests/support/envelopeCodec";

const NAME = "laccord_explain_x";
const base = new URL(process.env.DATABASE_URL ?? "");
const admin = new URL(base);
admin.pathname = "/postgres";
admin.search = "";
const target = new URL(base);
target.pathname = `/${NAME}`;
target.search = "";

const USERS = 300;
const GROUPS = 25;
const PER_GROUP_NOTIFS = 1000;

async function main(): Promise<void> {
  const a = new pg.Client({ connectionString: admin.toString() });
  await a.connect();
  await a.query(`DROP DATABASE IF EXISTS "${NAME}" WITH (FORCE)`);
  await a.query(`CREATE DATABASE "${NAME}"`);
  const prismaCli = createRequire(import.meta.url).resolve("prisma/build/index.js");
  execFileSync(process.execPath, [prismaCli, "migrate", "deploy"], { env: { ...process.env, DATABASE_URL: target.toString() }, stdio: "pipe" });

  const db = new pg.Client({ connectionString: target.toString() });
  await db.connect();
  try {
    await seed(db);
    await db.query("ANALYZE");
    const plans = await capture(db);
    console.log(render(plans));
  } finally {
    await db.end();
    await a.query(`DROP DATABASE IF EXISTS "${NAME}" WITH (FORCE)`);
    await a.end();
  }
}

async function seed(db: pg.Client): Promise<void> {
  await db.query(`INSERT INTO users (id, email, name) SELECT 'u'||g, 'u'||g||'@example.test', 'U'||g FROM generate_series(1,${USERS}) g`);
  await db.query(`INSERT INTO groups (id, name) SELECT 'g'||g, 'G'||g FROM generate_series(1,${GROUPS}) g`);
  // chaque personne est dans 5 groupes
  await db.query(
    `INSERT INTO memberships (id, "userId", "groupId") SELECT 'm'||u||'_'||k, 'u'||u, 'g'||(((u+k*3) % ${GROUPS})+1) FROM generate_series(1,${USERS}) u, generate_series(0,4) k ON CONFLICT DO NOTHING`,
  );
  await db.query(`INSERT INTO projects (id, "groupId", name, "createdByUserId") SELECT 'p'||g||'_'||k, 'g'||g, 'P', 'u1' FROM generate_series(1,${GROUPS}) g, generate_series(1,4) k`);
  await db.query(
    `INSERT INTO sujets (id, "projectId", "groupId", title, description, "authorUserId", status) SELECT 's'||g||'_'||k||'_'||j, 'p'||g||'_'||k, 'g'||g, 'S', 'D', 'u1', (ARRAY['VOTE_INTERET','DEBAT','VOTE_FINAL','VALIDE'])[1 + (j % 4)]::"SujetStatus"
     FROM generate_series(1,${GROUPS}) g, generate_series(1,4) k, generate_series(1,15) j`,
  );
  await db.query(
    `INSERT INTO announcements (id, "groupId", "createdByUserId", titre, texte, "publishAt") SELECT 'a'||g||'_'||k, 'g'||g, 'u1', 'T', 'X', now() - (k||' hours')::interval FROM generate_series(1,${GROUPS}) g, generate_series(1,80) k`,
  );
  await db.query(
    `INSERT INTO events (id, "groupId", "organizerUserId", "createdByUserId", titre, "startsAt", status) SELECT 'e'||g||'_'||k, 'g'||g, 'u1', 'u1', 'E', now() + ((k-40)||' days')::interval, 'PUBLIE' FROM generate_series(1,${GROUPS}) g, generate_series(1,120) k`,
  );
  await db.query(
    `INSERT INTO polls (id, "groupId", "createdByUserId", question, format, "endsAt", "createdAt", anonyme) SELECT 'q'||g||'_'||k, 'g'||g, 'u1', 'Q', 'CHOIX', now() + ((k-30)||' days')::interval, now() - ((90-k)||' days')::interval, false FROM generate_series(1,${GROUPS}) g, generate_series(1,60) k`,
  );
  await db.query(
    `INSERT INTO notifications (id, "userId", "groupId", type, titre, "lienUrl", "luAt", "createdAt")
     SELECT 'n'||u||'_'||k, 'u'||u, 'g'||(((u+(k%5)*3) % ${GROUPS})+1), 'RESULTATS_DISPONIBLES', 'T', '/x', CASE WHEN k % 4 = 0 THEN NULL ELSE now() END, now() - (k||' minutes')::interval
     FROM generate_series(1,${USERS}) u, generate_series(1,${Math.floor((GROUPS * PER_GROUP_NOTIFS) / USERS)}) k`,
  );
  // Reponses et participations : ~15 % des personnes/objets, pour que les anti-jointures aient du volume.
  await db.query(`INSERT INTO votes_interet (id, "sujetId", "userId", valeur) SELECT 'v'||u||'_'||s.id, s.id, 'u'||u, 'OUI' FROM generate_series(1,${USERS}) u JOIN sujets s ON (abs(hashtext(s.id||u)) % 7) = 0 ON CONFLICT DO NOTHING`);
  await db.query(`INSERT INTO event_responses (id, "eventId", "userId", reponse, "respondedAt") SELECT 'r'||u||'_'||e.id, e.id, 'u'||u, 'VIENT', now() FROM generate_series(1,${USERS}) u JOIN events e ON (abs(hashtext(e.id||u)) % 20) = 0 ON CONFLICT DO NOTHING`);
  await db.query(`INSERT INTO poll_participations (id, "pollId", "userId") SELECT 'pp'||u||'_'||q.id, q.id, 'u'||u FROM generate_series(1,${USERS}) u JOIN polls q ON q."endsAt" > now() AND (abs(hashtext(q.id||u)) % 15) = 0 ON CONFLICT DO NOTHING`);
  await db.query(`INSERT INTO announcement_read_confirmations (id, "announcementId", "userId", "confirmeLeAt") SELECT 'c'||u||'_'||a.id, a.id, 'u'||u, now() FROM generate_series(1,${USERS}) u JOIN announcements a ON (abs(hashtext(a.id||u)) % 25) = 0 ON CONFLICT DO NOTHING`);
  await db.query("INSERT INTO notifications (id, \"userId\", \"groupId\", type, titre, \"lienUrl\", \"createdAt\") VALUES ('nbig','u1','g1','RESULTATS_DISPONIBLES','T','/x',now()) ON CONFLICT DO NOTHING");
}

interface Captured {
  label: string;
  sql: string;
  params: string;
}

async function capture(db: pg.Client): Promise<Array<{ label: string; statements: Array<{ sql: string; plan: string; ms: number | null; seqScans: string[] }> }>> {
  const events: Captured[] = [];
  let current = "";
  const prisma = new PrismaClient({ datasources: { db: { url: target.toString() } }, log: [{ emit: "event", level: "query" }] });
  (prisma as unknown as { $on: (e: string, cb: (q: { query: string; params: string }) => void) => void }).$on("query", (q) => {
    events.push({ label: current, sql: q.query, params: q.params });
  });
  const now = new Date();
  const user = "u7";
  const group = "g8";
  const run = async (label: string, fn: () => Promise<unknown>) => {
    current = label;
    await fn();
  };
  const homeRepo = createPrismaHomeRepo(prisma);
  const notifRepo = createPrismaNotificationRepo(prisma);
  const eventRepo = createPrismaEventRepo(prisma);
  const pollRepo = createPrismaPollRepo(prisma, testCodec);
  const annRepo = createPrismaAnnouncementRepo(prisma);
  const sujetRepo = createPrismaSujetRepo(prisma);
  const projectRepo = createPrismaProjectRepo(prisma);
  const viewerM = { userId: user, isManager: false };
  await run("1. Accueil (loadHomeFacts)", () => homeRepo.loadHomeFacts(user, now));
  await run("2. Accueil d'un groupe (loadGroupActionFacts)", () => homeRepo.loadGroupActionFacts(user, group, now));
  await run("3. Notifications : liste de la personne", () => notifRepo.listForUser(user, undefined, { limit: 100, offset: 0 }));
  await run("4. Notifications : liste d'un groupe", () => notifRepo.listForUser(user, group, { limit: 100, offset: 0 }));
  await run("5. Notifications : compteur de non lues", () => notifRepo.countUnreadForUser(user));
  await run("6. Notifications : tout marquer lu (ecriture)", () => notifRepo.markAllReadForActiveMemberships(user, now));
  await run("7. Agenda : evenements a venir", () => eventRepo.list({ groupId: group, section: "A_VENIR", viewer: viewerM, now, limit: 20, offset: 0 } as never));
  await run("8. Agenda : evenements passes", () => eventRepo.list({ groupId: group, section: "PASSES", viewer: viewerM, now, limit: 20, offset: 0 } as never));
  await run("9. Agenda : prochain evenement du groupe", () => eventRepo.nextForGroup(group, now));
  await run("10. Sondages : liste en cours", () => pollRepo.list({ groupId: group, section: "EN_COURS", now, limit: 20, offset: 0 } as never));
  await run("11. Sondages : en cours d'un groupe", () => pollRepo.listCurrentForGroup(group, now, 20));
  await run("12. Annonces : liste", () => annRepo.list({ groupId: group, section: "EN_COURS", viewer: { userId: user, isAdministrator: false }, now, limit: 20, offset: 0 } as never));
  await run("13. Annonces : en cours d'un groupe", () => annRepo.listCurrentForGroup(group, now, 20));
  await run("14. Projets d'un groupe", () => projectRepo.listProjectsForGroup(group));
  await run("15. Sujets d'un projet", () => sujetRepo.listSujetsForProject("p8_1"));
  await prisma.$disconnect();

  const byLabel = new Map<string, Array<{ label: string; sql: string; params: string }>>();
  for (const e of events) {
    if (/^\s*(BEGIN|COMMIT|ROLLBACK)/i.test(e.sql)) continue;
    byLabel.set(e.label, [...(byLabel.get(e.label) ?? []), e]);
  }
  const out: Array<{ label: string; statements: Array<{ sql: string; plan: string; ms: number | null; seqScans: string[] }> }> = [];
  for (const [label, list] of byLabel) {
    const statements: Array<{ sql: string; plan: string; ms: number | null; seqScans: string[] }> = [];
    for (const e of list) {
      const write = /^\s*(UPDATE|INSERT|DELETE)/i.test(e.sql);
      const params = JSON.parse(e.params) as unknown[];
      try {
        await db.query("BEGIN");
        const r = await db.query(`EXPLAIN (${write ? "" : "ANALYZE, BUFFERS, "}COSTS) ${e.sql}`, params.map((p) => (p === null ? null : typeof p === "object" ? JSON.stringify(p) : String(p))));
        await db.query("ROLLBACK");
        const plan = r.rows.map((x: Record<string, string>) => x["QUERY PLAN"]).join("\n");
        const ms = Number(/Execution Time: ([\d.]+) ms/.exec(plan)?.[1] ?? "NaN");
        const seq = [...plan.matchAll(/Seq Scan on (\w+)/g)].map((m) => m[1]!);
        statements.push({ sql: e.sql, plan, ms: Number.isNaN(ms) ? null : ms, seqScans: seq });
      } catch (err: unknown) {
        await db.query("ROLLBACK").catch(() => undefined);
        statements.push({ sql: e.sql, plan: `(EXPLAIN impossible : ${err instanceof Error ? err.message : "erreur"})`, ms: null, seqScans: [] });
      }
    }
    out.push({ label, statements });
  }
  void randomUUID;
  return out;
}

function render(plans: Awaited<ReturnType<typeof capture>>): string {
  const lines: string[] = [];
  lines.push("# EXPLAIN des requetes les plus frequentes (tranche 14)");
  lines.push("");
  lines.push(`Genere par \`api/tools/explainHotQueries.ts\` sur une base jetable seme avec ${USERS} personnes, ${GROUPS} groupes (5 groupes par personne), ~${GROUPS * 80} annonces, ${GROUPS * 120} evenements, ${GROUPS * 60} sondages, ${GROUPS * 4 * 15} sujets et ~${GROUPS * PER_GROUP_NOTIFS} notifications. Postgres : \`ANALYZE\` execute avant les mesures. Les ecritures sont expliquees SANS \`ANALYZE\` (rien n'est modifie).`);
  lines.push("");
  lines.push("| Requete | Instructions | Temps total (ms) | Seq Scan |");
  lines.push("|---|---|---|---|");
  for (const p of plans) {
    const total = p.statements.reduce((s, x) => s + (x.ms ?? 0), 0);
    const seq = [...new Set(p.statements.flatMap((x) => x.seqScans))];
    lines.push(`| ${p.label} | ${p.statements.length} | ${total.toFixed(2)} | ${seq.length ? seq.join(", ") : "aucun"} |`);
  }
  lines.push("");
  for (const p of plans) {
    lines.push(`## ${p.label}`);
    p.statements.forEach((s, i) => {
      lines.push("");
      lines.push(`### Instruction ${i + 1}`);
      lines.push("```sql");
      lines.push(s.sql.length > 900 ? `${s.sql.slice(0, 900)} ...` : s.sql);
      lines.push("```");
      lines.push("```");
      lines.push(s.plan.split("\n").slice(0, 40).join("\n"));
      lines.push("```");
    });
    lines.push("");
  }
  return lines.join("\n");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
