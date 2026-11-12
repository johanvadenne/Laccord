import { describe, expect, it } from "vitest";
import { env } from "../src/env";
import { buildAppHarness } from "./support/appHarness";

describe("CORS — liste explicite d'origines autorisées (pas de reflet)", () => {
  it("allows the configured web origin", async () => {
    const { app } = buildAppHarness();
    const res = await app.request("/health", { headers: { Origin: env.webBaseUrl } });
    expect(res.headers.get("access-control-allow-origin")).toBe(env.webBaseUrl);
  });

  it("does not reflect an arbitrary, unknown origin", async () => {
    const { app } = buildAppHarness();
    const res = await app.request("/health", { headers: { Origin: "https://evil.example.org" } });
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});
