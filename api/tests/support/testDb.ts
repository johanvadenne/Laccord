/**
 * Base de donnees DEDIEE aux tests (tranche 14). Les suites d'integration ne tournent jamais sur `laccord_dev` : elles
 * partageaient la base avec l'API de dev et les evaluateurs (taches pg-boss residuelles, plafonds par domaine,
 * `max_connections`), d'ou des echecs intermittents.
 *
 * Regle : le nom de la base de test se termine par `_test`. `testDatabaseUrl` en derive une depuis DATABASE_URL (ou prend
 * LACCORD_TEST_DATABASE_URL), `assertTestDatabase` est le garde-fou applique par le globalSetup ET par chaque worker.
 */

export const TEST_DB_SUFFIX = "_test";

export function databaseName(url: string): string {
  const name = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
  if (name === "") throw new Error("L'URL de base de donnees ne contient pas de nom de base.");
  return name;
}

export function isTestDatabase(url: string): boolean {
  try {
    return databaseName(url).endsWith(TEST_DB_SUFFIX);
  } catch {
    return false;
  }
}

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

/** Hôte local ? Les tests détruisent et recréent leur base : jamais sur un serveur distant (production comprise). */
export function isLocalHost(url: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function assertTestDatabase(url: string | undefined, env: Record<string, string | undefined> = process.env): asserts url is string {
  if (url === undefined || url === "") throw new Error("DATABASE_URL absente : impossible de lancer les tests d'integration.");
  if (!isLocalHost(url) && env.LACCORD_TEST_ALLOW_REMOTE !== "1") {
    throw new Error(
      `Refus de lancer les tests contre l'hote "${safeHost(url)}" : les tests detruisent et recreent leur base, uniquement sur 127.0.0.1 / localhost / ::1. ` +
        "Pour un Postgres de CI distant, positionnez LACCORD_TEST_ALLOW_REMOTE=1 (et une base dont le nom finit par _test).",
    );
  }
  if (!isTestDatabase(url)) {
    throw new Error(
      `Refus de lancer les tests contre la base "${safeName(url)}" : son nom doit se terminer par "${TEST_DB_SUFFIX}" ` +
        `(les tests detruisent et recreent leur base). Utilisez laccord_test ou fixez LACCORD_TEST_DATABASE_URL.`,
    );
  }
}

function safeHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "(illisible)";
  }
}

function safeName(url: string): string {
  try {
    return databaseName(url);
  } catch {
    return "(illisible)";
  }
}

/** Ajoute `connection_limit` (pool borne par client de test) sauf si l'URL en fixe deja un. */
export function withConnectionLimit(url: string, limit = 4): string {
  if (/[?&]connection_limit=/.test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}connection_limit=${limit}`;
}

/**
 * URL de la base de test : LACCORD_TEST_DATABASE_URL si fixee, sinon la base de DATABASE_URL avec le suffixe `_test`
 * (`laccord_dev` -> `laccord_dev_test`, sauf `laccord_dev` -> `laccord_test` qui est le nom documente).
 */
export function testDatabaseUrl(env: Record<string, string | undefined>): string | undefined {
  const explicit = env.LACCORD_TEST_DATABASE_URL;
  if (explicit) return explicit;
  const base = env.DATABASE_URL;
  if (!base) return undefined;
  const url = new URL(base);
  const name = databaseName(base);
  if (name.endsWith(TEST_DB_SUFFIX)) return base;
  url.pathname = `/${name.replace(/_dev$/, "")}${TEST_DB_SUFFIX}`;
  return url.toString();
}

/** URL de la base d'administration (`postgres`) sur le meme serveur, sans parametres Prisma. */
export function adminUrl(url: string): string {
  const u = new URL(url);
  u.pathname = "/postgres";
  u.search = "";
  return u.toString();
}
