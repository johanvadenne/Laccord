import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** Garde-fous des scripts de maintenance : ils refusent AVANT toute connexion (hote distant, nom non jetable). */
const root = path.resolve(__dirname, "../..");
function run(script: string, args: string[], env: Record<string, string>) {
  const r = spawnSync(process.execPath, [path.join(root, "scripts", script), ...args], { env: { ...process.env, ...env }, encoding: "utf8", timeout: 20_000 });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}
const REMOTE = "postgresql://u@db.prod.example.com:5432/laccord";

describe("scripts de maintenance", () => {
  it("copy-dev-db et check-orphans refusent un hote non local sans --allow-remote, et affichent l'hote", () => {
    for (const [script, args] of [["copy-dev-db.mjs", ["create", "laccord_copy_x"]], ["check-orphans.mjs", []]] as const) {
      const r = run(script, [...args], { DATABASE_URL: REMOTE });
      expect(r.code, script).toBe(2);
      expect(r.out).toContain("db.prod.example.com");
      expect(r.out).toMatch(/Hote non local refuse/);
    }
  });
  it("replay-migrations n'accepte que le prefixe laccord_replay_ et refuse un hote distant", () => {
    for (const name of ["laccord", "laccord_dev", "laccord_test", "template1", "laccord_replay"]) {
      const r = run("replay-migrations.mjs", [], { DATABASE_URL: "postgresql://u@127.0.0.1:5433/x", REPLAY_DB_NAME: name });
      expect(r.code, name).toBe(1);
      expect(r.out).toMatch(/prefixe laccord_replay_ obligatoire/);
    }
    const remote = run("replay-migrations.mjs", [], { DATABASE_URL: REMOTE });
    expect(remote.code).toBe(1);
    expect(remote.out).toMatch(/Hote non local refuse/);
  });
  it("copy-dev-db : message clair si DATABASE_URL est absente, et nom de copie jetable obligatoire", () => {
    const none = run("copy-dev-db.mjs", ["create", "laccord_copy_x"], { DATABASE_URL: "" });
    expect(none.out).toMatch(/DATABASE_URL absente/);
    const bad = run("copy-dev-db.mjs", ["drop", "laccord_dev"], { DATABASE_URL: "postgresql://u@127.0.0.1:5433/laccord_dev" });
    expect(bad.code).toBe(2);
  });
  it("le fichier dangereux api/_db.mjs n'existe plus", () => {
    const r = spawnSync("git", ["ls-files", "api/_db.mjs"], { cwd: root, encoding: "utf8" });
    expect(r.stdout.trim()).toBe("");
  });
});

describe("droits d'execution versionnes", () => {
  it("les scripts executes directement sont en mode 100755 ; le hook et les .mjs sont en fins de ligne LF", () => {
    const r = spawnSync("git", ["ls-files", "-s", "--", "scripts", ".githooks"], { cwd: root, encoding: "utf8" });
    const modes = new Map(r.stdout.trim().split("\n").map((l) => [l.split("\t")[1]!, l.split(" ")[0]!] as const));
    for (const f of ["scripts/ci.sh", "scripts/backup.sh", "scripts/deploy.sh", "scripts/audit-check.mjs", "scripts/check-orphans.mjs", "scripts/copy-dev-db.mjs", "scripts/replay-migrations.mjs", ".githooks/pre-push"]) {
      expect(modes.get(f), f).toBe("100755");
    }
    const attrs = spawnSync("git", ["check-attr", "eol", "--", ".githooks/pre-push", "scripts/ci.sh", "scripts/check-orphans.mjs"], { cwd: root, encoding: "utf8" }).stdout;
    expect(attrs.match(/eol: lf/g)).toHaveLength(3);
  });
});
