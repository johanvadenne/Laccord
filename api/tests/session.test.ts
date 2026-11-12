import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { getAuthedUserId } from "../src/middleware/session";
import type { AppEnv } from "../src/types";

describe("getAuthedUserId — garde-fou typé (remplace les casts `as string`)", () => {
  it("returns the userId when a session is present in the context", async () => {
    const app = new Hono<AppEnv>();
    app.use("*", async (c, next) => {
      c.set("userId", "user-123");
      await next();
    });
    app.get("/whoami", (c) => c.json({ userId: getAuthedUserId(c) }));

    const res = await app.request("/whoami");
    expect(await res.json()).toEqual({ userId: "user-123" });
  });

  it("throws an explicit error instead of silently returning null when requireAuth was forgotten", async () => {
    const app = new Hono<AppEnv>();
    app.use("*", async (c, next) => {
      c.set("userId", null);
      await next();
    });
    app.get("/whoami", (c) => c.json({ userId: getAuthedUserId(c) }));

    const res = await app.request("/whoami");
    // onError par defaut de Hono renvoie 500 quand le handler lance une erreur.
    expect(res.status).toBe(500);
  });
});
