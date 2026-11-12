import { afterEach, describe, expect, it, vi } from "vitest";

const ORIGINAL_ENV = { ...process.env };

/**
 * Charge src/env.ts avec un jeu de variables d'environnement donné. On utilise
 * une chaîne vide (plutôt que `delete`) pour simuler une variable "absente" :
 * la clé existe déjà dans process.env, donc le side-effect `dotenv/config` de
 * env.ts (qui ne remplace jamais une variable déjà présente) ne viendra pas la
 * repeupler depuis api/.env pendant le test.
 */
async function importEnvWith(overrides: Record<string, string>) {
  vi.resetModules();
  for (const [key, value] of Object.entries(overrides)) {
    process.env[key] = value;
  }
  return import("../src/env");
}

describe("env — secrets de production (pas de repli codé en dur)", () => {
  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("refuses to start when AUTH_SECRET is missing in production", async () => {
    await expect(
      importEnvWith({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://prod-host/laccord",
        AUTH_SECRET: "",
        SESSION_SECRET: "a-unique-production-secret",
      }),
    ).rejects.toThrow(/AUTH_SECRET/);
  });

  it("refuses to start when SESSION_SECRET equals the known dev fallback in production", async () => {
    await expect(
      importEnvWith({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://prod-host/laccord",
        AUTH_SECRET: "a-unique-production-secret",
        SESSION_SECRET: "dev-insecure-session-secret-change-me",
      }),
    ).rejects.toThrow(/SESSION_SECRET/);
  });

  it("refuses to start when AUTH_SECRET equals the known docker-compose dev value in production", async () => {
    await expect(
      importEnvWith({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://prod-host/laccord",
        AUTH_SECRET: "dev-only-auth-secret-do-not-use-in-prod",
        SESSION_SECRET: "a-unique-production-secret",
      }),
    ).rejects.toThrow(/AUTH_SECRET/);
  });

  it("starts normally in production with real, distinct secrets", async () => {
    const mod = await importEnvWith({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://prod-host/laccord",
      AUTH_SECRET: "a-unique-production-auth-secret",
      SESSION_SECRET: "a-unique-production-session-secret",
      POLL_BALLOT_KEY: "c".repeat(64),
      PUBLIC_TOKEN_KEY: "d".repeat(64),
      EMAIL_OPTOUT_KEY: "1".repeat(64),
      MAIL_DRIVER: "smtp",
    });
    expect(mod.env.authSecret).toBe("a-unique-production-auth-secret");
    expect(mod.env.sessionSecret).toBe("a-unique-production-session-secret");
  });

  const PROD = { NODE_ENV: "production", DATABASE_URL: "postgresql://prod-host/laccord", AUTH_SECRET: "a-unique-production-auth-secret", SESSION_SECRET: "a-unique-production-session-secret", PUBLIC_TOKEN_KEY: "e".repeat(64), EMAIL_OPTOUT_KEY: "2".repeat(64), MAIL_DRIVER: "smtp" };

  it("refuses to start in production without POLL_BALLOT_KEY (dedicated key of the anonymous polls)", async () => {
    await expect(importEnvWith({ ...PROD, POLL_BALLOT_KEY: "" })).rejects.toThrow(/POLL_BALLOT_KEY/);
  });

  it("refuses a too short or known-dev POLL_BALLOT_KEY in production, and one equal to AUTH_SECRET", async () => {
    await expect(importEnvWith({ ...PROD, POLL_BALLOT_KEY: "trop-courte" })).rejects.toThrow(/POLL_BALLOT_KEY.*32/);
    await expect(importEnvWith({ ...PROD, POLL_BALLOT_KEY: "dev-insecure-poll-ballot-key-change-me" })).rejects.toThrow(/POLL_BALLOT_KEY/);
    await expect(importEnvWith({ ...PROD, AUTH_SECRET: "x".repeat(40), POLL_BALLOT_KEY: "x".repeat(40) })).rejects.toThrow(/POLL_BALLOT_KEY.*AUTH_SECRET/);
  });

  it("accepts a 64-hex POLL_BALLOT_KEY and an optional previous key (rotation) in production", async () => {
    const mod = await importEnvWith({ ...PROD, POLL_BALLOT_KEY: "a".repeat(64), POLL_BALLOT_KEY_PREVIOUS: "b".repeat(64) });
    expect(mod.env.pollBallotKey).toBe("a".repeat(64));
    expect(mod.env.pollBallotKeyPrevious).toBe("b".repeat(64));
    await expect(importEnvWith({ ...PROD, POLL_BALLOT_KEY: "a".repeat(64), POLL_BALLOT_KEY_PREVIOUS: "court" })).rejects.toThrow(/POLL_BALLOT_KEY_PREVIOUS/);
  });

  it("requires a dedicated PUBLIC_TOKEN_KEY in production (length, dev values, distinct from the other keys)", async () => {
    const base = { ...PROD, POLL_BALLOT_KEY: "a".repeat(64) };
    await expect(importEnvWith({ ...base, PUBLIC_TOKEN_KEY: "" })).rejects.toThrow(/PUBLIC_TOKEN_KEY/);
    await expect(importEnvWith({ ...base, PUBLIC_TOKEN_KEY: "courte" })).rejects.toThrow(/PUBLIC_TOKEN_KEY.*32/);
    await expect(importEnvWith({ ...base, PUBLIC_TOKEN_KEY: "dev-insecure-public-token-key-change-me" })).rejects.toThrow(/PUBLIC_TOKEN_KEY/);
    await expect(importEnvWith({ ...base, PUBLIC_TOKEN_KEY: "a".repeat(64) })).rejects.toThrow(/PUBLIC_TOKEN_KEY.*autres cl/);
    await expect(importEnvWith({ ...base, AUTH_SECRET: "z".repeat(40), PUBLIC_TOKEN_KEY: "z".repeat(40) })).rejects.toThrow(/PUBLIC_TOKEN_KEY.*AUTH_SECRET/);
    const mod = await importEnvWith({ ...base, PUBLIC_TOKEN_KEY: "f".repeat(64), PUBLIC_TOKEN_KEY_PREVIOUS: "9".repeat(64) });
    expect(mod.env.publicTokenKey).toBe("f".repeat(64));
    expect(mod.env.publicTokenKeyPrevious).toBe("9".repeat(64));
  });

  it("requires a dedicated EMAIL_OPTOUT_KEY in production (never rotated: no PREVIOUS), distinct from every other key", async () => {
    const base = { ...PROD, POLL_BALLOT_KEY: "a".repeat(64) };
    await expect(importEnvWith({ ...base, EMAIL_OPTOUT_KEY: "" })).rejects.toThrow(/EMAIL_OPTOUT_KEY/);
    await expect(importEnvWith({ ...base, EMAIL_OPTOUT_KEY: "courte" })).rejects.toThrow(/EMAIL_OPTOUT_KEY.*32/);
    await expect(importEnvWith({ ...base, EMAIL_OPTOUT_KEY: "dev-insecure-email-optout-key-change-me" })).rejects.toThrow(/EMAIL_OPTOUT_KEY/);
    await expect(importEnvWith({ ...base, EMAIL_OPTOUT_KEY: "a".repeat(64) })).rejects.toThrow(/EMAIL_OPTOUT_KEY.*autres cl/);
    await expect(importEnvWith({ ...base, EMAIL_OPTOUT_KEY: "e".repeat(64) })).rejects.toThrow(/EMAIL_OPTOUT_KEY.*autres cl/);
    await expect(importEnvWith({ ...base, AUTH_SECRET: "z".repeat(40), EMAIL_OPTOUT_KEY: "z".repeat(40) })).rejects.toThrow(/EMAIL_OPTOUT_KEY.*AUTH_SECRET/);
    const mod = await importEnvWith({ ...base, EMAIL_OPTOUT_KEY: "7".repeat(64) });
    expect(mod.env.emailOptOutKey).toBe("7".repeat(64));
    expect("emailOptOutKeyPrevious" in mod.env).toBe(false);
  });

  it("refuses MAIL_DRIVER=console in production (the console driver prints tokens and codes)", async () => {
    await expect(importEnvWith({ ...PROD, POLL_BALLOT_KEY: "a".repeat(64), MAIL_DRIVER: "console" })).rejects.toThrow(/MAIL_DRIVER/);
    await expect(importEnvWith({ ...PROD, POLL_BALLOT_KEY: "a".repeat(64), MAIL_DRIVER: "" })).rejects.toThrow(/MAIL_DRIVER/);
    const ok = await importEnvWith({ ...PROD, POLL_BALLOT_KEY: "a".repeat(64), MAIL_DRIVER: "smtp" });
    expect(ok.env.mailDriver).toBe("smtp");
  });

  it("trusts no loopback proxy by default (code and docs agree); an explicit list is honoured", async () => {
    const dev = { NODE_ENV: "development", DATABASE_URL: "postgresql://localhost/laccord_dev" };
    const def = await importEnvWith({ ...dev, TRUSTED_PROXY_CIDRS: "" });
    expect(def.env.trustedProxyCidrs).toEqual(["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "fc00::/7"]);
    expect(def.env.trustedProxyCidrs.join(",")).not.toMatch(/127\.|::1\//);
    const explicit = await importEnvWith({ ...dev, TRUSTED_PROXY_CIDRS: "203.0.113.0/24, 2001:db8::/32" });
    expect(explicit.env.trustedProxyCidrs).toEqual(["203.0.113.0/24", "2001:db8::/32"]);
  });

  it("falls back to a dev key outside production only", async () => {
    const mod = await importEnvWith({ NODE_ENV: "development", DATABASE_URL: "postgresql://localhost/laccord_dev", AUTH_SECRET: "", SESSION_SECRET: "", POLL_BALLOT_KEY: "", POLL_BALLOT_KEY_PREVIOUS: "", PUBLIC_TOKEN_KEY: "", PUBLIC_TOKEN_KEY_PREVIOUS: "", EMAIL_OPTOUT_KEY: "" });
    expect(mod.env.pollBallotKey).toBe("dev-insecure-poll-ballot-key-change-me");
    expect(mod.env.pollBallotKeyPrevious).toBeUndefined();
    expect(mod.env.publicTokenKey).toBe("dev-insecure-public-token-key-change-me");
    expect(mod.env.emailOptOutKey).toBe("dev-insecure-email-optout-key-change-me");
  });

  it("falls back to the insecure dev defaults outside production (local dev experience preserved)", async () => {
    const mod = await importEnvWith({
      NODE_ENV: "development",
      DATABASE_URL: "postgresql://localhost/laccord_dev",
      AUTH_SECRET: "",
      SESSION_SECRET: "",
    });
    expect(mod.env.authSecret).toBe("dev-insecure-auth-secret-change-me");
    expect(mod.env.sessionSecret).toBe("dev-insecure-session-secret-change-me");
  });
});
