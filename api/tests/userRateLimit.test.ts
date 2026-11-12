import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { createUserRateLimiter } from "../src/middleware/userRateLimit";
import type { AppEnv } from "../src/types";

/** SEC-m3 : limite de debit par utilisateur (fenetre glissante en memoire), 429 + Retry-After. */
function build(options: { max: number; windowMs: number }) {
  let clock = 1_000_000;
  const limiter = createUserRateLimiter({ ...options, now: () => clock });
  const app = new Hono<AppEnv>();
  app.use("*", async (c, next) => {
    c.set("userId", c.req.header("x-user") ?? null);
    await next();
  });
  app.use("/w", limiter);
  app.post("/w", (c) => c.json({ ok: true }));
  const hit = (user: string | null) => app.request("/w", { method: "POST", headers: user ? { "x-user": user } : {} });
  return { hit, advance: (ms: number) => (clock += ms), limiter };
}

describe("limite de debit par utilisateur", () => {
  it("accepte `max` requetes par fenetre puis repond 429 avec Retry-After (secondes, arrondi au superieur)", async () => {
    const { hit, advance } = build({ max: 3, windowMs: 60_000 });
    for (let i = 0; i < 3; i += 1) {
      expect((await hit("u1")).status).toBe(200);
      advance(1000);
    }
    const blocked = await hit("u1");
    expect(blocked.status).toBe(429);
    const body = (await blocked.json()) as { error: string; message: string };
    expect(body.error).toBe("RATE_LIMITED");
    expect(body.message).toMatch(/trop/i);
    // la 1re requete (t0) sort de la fenetre a t0 + 60 s : il reste 60 - 3 = 57 s
    expect(blocked.headers.get("retry-after")).toBe("57");
  });

  it("fenetre GLISSANTE : une requete libere une place des qu'elle a plus de windowMs", async () => {
    const { hit, advance } = build({ max: 2, windowMs: 10_000 });
    expect((await hit("u1")).status).toBe(200);
    advance(6000);
    expect((await hit("u1")).status).toBe(200);
    expect((await hit("u1")).status).toBe(429);
    advance(4001); // la 1re a 10,001 s
    expect((await hit("u1")).status).toBe(200);
    expect((await hit("u1")).status).toBe(429);
  });

  it("par utilisateur : un autre utilisateur n'est pas affecte", async () => {
    const { hit } = build({ max: 1, windowMs: 60_000 });
    expect((await hit("u1")).status).toBe(200);
    expect((await hit("u1")).status).toBe(429);
    expect((await hit("u2")).status).toBe(200);
  });

  it("les requetes refusees ne prolongent pas le blocage (elles ne comptent pas)", async () => {
    const { hit, advance } = build({ max: 1, windowMs: 10_000 });
    expect((await hit("u1")).status).toBe(200);
    for (let i = 0; i < 20; i += 1) {
      advance(400);
      expect((await hit("u1")).status).toBe(429);
    }
    advance(2001);
    expect((await hit("u1")).status).toBe(200);
  });

  it("sans session, ne limite pas (requireAuth s'en charge) et n'accumule rien", async () => {
    const { hit, limiter } = build({ max: 1, windowMs: 60_000 });
    for (let i = 0; i < 5; i += 1) expect((await hit(null)).status).toBe(200);
    expect(limiter.size()).toBe(0);
  });

  it("n'accumule pas de memoire : les utilisateurs inactifs sont oublies", async () => {
    const { hit, advance, limiter } = build({ max: 5, windowMs: 1000 });
    for (let i = 0; i < 50; i += 1) await hit(`u${i}`);
    expect(limiter.size()).toBe(50);
    advance(5000);
    await hit("autre");
    expect(limiter.size()).toBeLessThanOrEqual(2);
  });
});
