import { describe, expect, it } from "vitest";
import { ApiError, normalizeErrorBody, parseSetCookie } from "../src/lib/server/apiClient";

describe("parseSetCookie", () => {
  it("parses name, value, path and max-age from a typical Set-Cookie header", () => {
    const parsed = parseSetCookie(
      "laccord_session=abc123.signature; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax",
    );
    expect(parsed).toEqual({ name: "laccord_session", value: "abc123.signature", path: "/", maxAge: 2592000 });
  });

  it("defaults the path to / when absent", () => {
    const parsed = parseSetCookie("foo=bar");
    expect(parsed.path).toBe("/");
  });

  it("decodes a URL-encoded cookie value", () => {
    const parsed = parseSetCookie("laccord_session=abc%2Fdef; Path=/");
    expect(parsed.value).toBe("abc/def");
  });

  it("represents a cleared cookie (empty value, Max-Age=0) for logout", () => {
    const parsed = parseSetCookie("laccord_session=; Max-Age=0; Path=/");
    expect(parsed.value).toBe("");
    expect(parsed.maxAge).toBe(0);
  });
});

describe("ApiError : corps de validation Zod (400 d'un schema de route)", () => {
  it("expose le premier message de validation au lieu de « undefined »", () => {
    const zodBody = {
      success: false,
      error: { name: "ZodError", issues: [{ code: "custom", path: ["titre"], message: "Le titre contient un caractère non autorisé." }] },
    };
    const err = new ApiError(400, normalizeErrorBody(zodBody));
    expect(err.message).toBe("Le titre contient un caractère non autorisé.");
    expect(err.code).toBe("INVALID_INPUT");
  });

  it("laisse intact le corps d'erreur métier", () => {
    expect(normalizeErrorBody({ error: "FORBIDDEN", message: "Non." })).toEqual({ error: "FORBIDDEN", message: "Non." });
  });

  it("corps inconnu : message générique, jamais undefined", () => {
    expect(normalizeErrorBody(null).message).toMatch(/\S/);
    expect(normalizeErrorBody({ success: false, error: { issues: [] } }).message).toMatch(/\S/);
  });
});

describe("apiFetch : adresse et agent du visiteur (limites par IP, libelle d'appareil)", () => {
  it("transmet X-Forwarded-For (adresse du visiteur) et le User-Agent du navigateur, pas ceux du serveur web", async () => {
    const { vi } = await import("vitest");
    const { apiFetch } = await import("../src/lib/server/apiClient");
    const calls: Headers[] = [];
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      calls.push(new Headers((init as RequestInit).headers));
      return new Response("{}", { status: 200 });
    });
    const event = {
      request: new Request("http://localhost/x", { headers: { cookie: "laccord_session=abc", "user-agent": "Mozilla/5.0 Firefox/130.0" } }),
      cookies: { set: () => undefined, delete: () => undefined },
      getClientAddress: () => "198.51.100.23",
    };
    await apiFetch(event as never, "/auth/request-code", { method: "POST", body: "{}" });
    spy.mockRestore();
    expect(calls[0]!.get("x-forwarded-for")).toBe("198.51.100.23");
    expect(calls[0]!.get("user-agent")).toBe("Mozilla/5.0 Firefox/130.0");
    expect(calls[0]!.get("cookie")).toBe("laccord_session=abc");
  });
});
