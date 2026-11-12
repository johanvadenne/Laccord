import { describe, expect, it, vi } from "vitest";
import { isSameOriginRequest } from "../src/lib/server/originGuard";

const ORIGIN = "https://app.example.org";
const req = (method: string, headers: Record<string, string> = {}) => ({ method, headers: new Headers(headers) });

describe("isSameOriginRequest", () => {
  it("laisse passer les méthodes sûres quelle que soit l'origine", () => {
    expect(isSameOriginRequest(req("GET", { origin: "https://evil.example" }), ORIGIN)).toBe(true);
    expect(isSameOriginRequest(req("HEAD"), ORIGIN)).toBe(true);
  });

  it("POST sans corps depuis une autre origine : refusé", () => {
    expect(isSameOriginRequest(req("POST", { origin: "https://evil.example" }), ORIGIN)).toBe(false);
    expect(isSameOriginRequest(req("POST", { origin: "null" }), ORIGIN)).toBe(false);
    expect(isSameOriginRequest(req("POST", { origin: "https://app.example.org.evil.example" }), ORIGIN)).toBe(false);
  });

  it("Origin: null est TOUJOURS refusé (les pages publiques envoient Referrer-Policy: same-origin, donc une vraie origine)", () => {
    expect(isSameOriginRequest(req("POST", { origin: "null", "sec-fetch-site": "same-origin" }), ORIGIN)).toBe(false);
    expect(isSameOriginRequest(req("POST", { origin: "null", "sec-fetch-site": "cross-site" }), ORIGIN)).toBe(false);
    expect(isSameOriginRequest(req("POST", { origin: "null", "sec-fetch-site": "same-site" }), ORIGIN)).toBe(false);
    expect(isSameOriginRequest(req("POST", { origin: "null", "sec-fetch-site": "none" }), ORIGIN)).toBe(false);
    expect(isSameOriginRequest(req("POST", { origin: "null" }), ORIGIN)).toBe(false);
  });

  it("POST de la même origine : accepté", () => {
    expect(isSameOriginRequest(req("POST", { origin: ORIGIN }), ORIGIN)).toBe(true);
  });

  it("PUT / PATCH / DELETE sont contrôlés aussi", () => {
    for (const method of ["PUT", "PATCH", "DELETE"]) {
      expect(isSameOriginRequest(req(method, { origin: "https://evil.example" }), ORIGIN)).toBe(false);
    }
  });

  it("sans Origin : refusé si le navigateur déclare une origine tierce, accepté sinon", () => {
    expect(isSameOriginRequest(req("POST", { "sec-fetch-site": "cross-site" }), ORIGIN)).toBe(false);
    expect(isSameOriginRequest(req("POST", { "sec-fetch-site": "same-site" }), ORIGIN)).toBe(false);
    expect(isSameOriginRequest(req("POST", { "sec-fetch-site": "same-origin" }), ORIGIN)).toBe(true);
    expect(isSameOriginRequest(req("POST"), ORIGIN)).toBe(true);
  });
});

describe("hook handle", () => {
  it("répond 403 à POST /groupes/x/lu venant d'une autre origine et ne résout pas la requête", async () => {
    const { handle } = await import("../src/hooks.server");
    const resolve = vi.fn(async () => new Response("ok"));
    const event = {
      request: new Request("https://app.example.org/groupes/g1/lu", { method: "POST", headers: { origin: "https://evil.example" } }),
      url: new URL("https://app.example.org/groupes/g1/lu"),
    };
    const res = await handle({ event: event as never, resolve: resolve as never });
    expect(res.status).toBe(403);
    expect(resolve).not.toHaveBeenCalled();
    const okEvent = {
      request: new Request("https://app.example.org/groupes/g1/lu", { method: "POST", headers: { origin: "https://app.example.org" } }),
      url: new URL("https://app.example.org/groupes/g1/lu"),
    };
    const ok = await handle({ event: okEvent as never, resolve: resolve as never });
    expect(ok.status).toBe(200);
  });
});
