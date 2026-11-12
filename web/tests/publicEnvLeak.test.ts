import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import config from "../svelte.config.js";

/**
 * PUBLIC-PREFIX : SvelteKit expose au NAVIGATEUR toute variable d'environnement dont le nom commence par `kit.env.publicPrefix`
 * ($env/static/public, $env/dynamic/public). Le préfixe par défaut est « PUBLIC_ » : la variable serveur PUBLIC_TOKEN_KEY (clé de hachage
 * des jetons de l'API) y correspond. Le préfixe est donc changé pour une valeur qui ne correspond à AUCUN secret, et ces tests échouent
 * si une variable PUBLIC_*, *KEY* ou *SECRET* devient visible du navigateur.
 */
const ROOT = resolve(__dirname, "..");
const CANARY = {
  PUBLIC_TOKEN_KEY: "canari-public-token-key-0f3a9c71d2",
  PUBLIC_AUTRE: "canari-public-autre-5b8e7a10c4",
  POLL_BALLOT_KEY: "canari-poll-ballot-key-91d4e2a7b6",
  EMAIL_OPTOUT_KEY: "canari-email-optout-key-3c6f1e8d92",
  AUTH_SECRET: "canari-auth-secret-7a2d9b4e61",
};

function run(args: string[], extraEnv: Record<string, string> = {}) {
  const result = spawnSync("npx", args, { cwd: ROOT, env: { ...process.env, ...CANARY, ...extraEnv }, encoding: "utf8", shell: true });
  return { status: result.status, out: `${result.stdout}\n${result.stderr}` };
}

function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

describe("variables d'environnement exposees au navigateur", () => {
  it("le prefixe public n'est ni « PUBLIC_ » ni un prefixe d'une variable secrete", () => {
    const prefix = (config as { kit?: { env?: { publicPrefix?: string } } }).kit?.env?.publicPrefix;
    expect(prefix).toBeTypeOf("string");
    expect(prefix).not.toBe("");
    expect(prefix).not.toBe("PUBLIC_");
    for (const name of [...Object.keys(CANARY), "PUBLIC_TOKEN_KEY_PREVIOUS", "POLL_BALLOT_KEY_PREVIOUS", "SESSION_SECRET", "DATABASE_URL", "SMTP_PASSWORD"]) {
      expect(name.startsWith(prefix as string), name).toBe(false);
    }
  });

  it("aucune variable PUBLIC_ / KEY / SECRET n'apparait dans les modules $env/*/public generes", () => {
    const sync = run(["svelte-kit", "sync"]);
    expect(sync.status).toBe(0);
    const ambient = readFileSync(join(ROOT, ".svelte-kit", "ambient.d.ts"), "utf8");
    const publicModules = ambient
      .split(/declare module /)
      .filter((part) => /^['"]\$env\/(static|dynamic)\/public['"]/.test(part))
      .join("\n");
    expect(publicModules.length).toBeGreaterThan(0);
    for (const name of Object.keys(CANARY)) expect(publicModules, name).not.toContain(name);
    expect(publicModules).not.toMatch(/\b[A-Z0-9_]*(KEY|SECRET|PASSWORD|TOKEN)[A-Z0-9_]*\b/);
  });

  it(
    "build de test avec ces variables posees : aucune valeur secrete dans les fichiers produits (HTML, JS, serveur)",
    { timeout: 300_000 },
    () => {
      const buildDir = mkdtempSync(join(tmpdir(), "laccord-leak-build-"));
      const build = run(["vite", "build"], { LACCORD_BUILD_DIR: buildDir });
      expect(build.status, build.out.slice(-800)).toBe(0);
      const files = [...filesUnder(buildDir), ...filesUnder(join(ROOT, ".svelte-kit", "output"))].filter((f) => /\.(html|js|mjs|json|css|txt)$/.test(f));
      expect(files.length).toBeGreaterThan(10);
      for (const file of files) {
        const text = readFileSync(file, "utf8");
        for (const [name, value] of Object.entries(CANARY)) expect(text.includes(value), `${name} dans ${file}`).toBe(false);
      }
    },
  );

  afterAll(() => {
    for (const dir of readdirSync(tmpdir()).filter((d) => d.startsWith("laccord-leak-build-"))) rmSync(join(tmpdir(), dir), { recursive: true, force: true });
    // Remet les fichiers generes dans leur etat normal (sans les variables de test).
    spawnSync("npx", ["svelte-kit", "sync"], { cwd: ROOT, encoding: "utf8", shell: true });
  });
});
