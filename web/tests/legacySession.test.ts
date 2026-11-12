import { afterEach, describe, expect, it, vi } from "vitest";
import { cookieHeaderFor, apiFetch } from "../src/lib/server/apiClient";
import { convertLegacySessionOnce, hasLegacySessionCookie } from "../src/lib/server/legacySession";

const LEGACY = "laccord_session=11111111-1111-4111-8111-111111111111.c2lnbmF0dXJl";

function fakeEvent(cookie: string) {
  const sets: Array<[string, string]> = [];
  return {
    request: new Request("http://localhost/x", { headers: { cookie, "user-agent": "Mozilla/5.0 Firefox/130.0" } }),
    cookies: { set: (n: string, v: string) => sets.push([n, v]), delete: () => undefined },
    getClientAddress: () => "198.51.100.9",
    sets,
  };
}

afterEach(() => vi.restoreAllMocks());

describe("ancien cookie de session : conversion UNE fois en amont", () => {
  it("reconnait la forme <uuid>.<signature> et pas un jeton de session s1.", () => {
    expect(hasLegacySessionCookie(LEGACY)).toBe(true);
    expect(hasLegacySessionCookie("a=b; " + LEGACY)).toBe(true);
    expect(hasLegacySessionCookie("laccord_session=s1.abcdef.sig")).toBe(false);
    expect(hasLegacySessionCookie("laccord_session=%ZZ")).toBe(false);
    expect(hasLegacySessionCookie(null)).toBe(false);
    expect(hasLegacySessionCookie("autre=1")).toBe(false);
  });

  it("une conversion, puis tous les appels du meme rendu repartent avec le cookie renouvele (un seul appel avec l'ancien)", async () => {
    const seen: Array<string | null> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const cookie = new Headers((init as RequestInit).headers).get("cookie");
      seen.push(cookie);
      const headers = new Headers();
      if (cookie?.includes("11111111")) headers.append("set-cookie", "laccord_session=s1.nouveau.sig; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax");
      return new Response("{}", { status: 200, headers });
    });
    const event = fakeEvent(LEGACY);
    await convertLegacySessionOnce(event as never);
    // Rendu en parallele : layout + page + flux.
    await Promise.all([apiFetch(event as never, "/accueil"), apiFetch(event as never, "/me"), apiFetch(event as never, "/notifications/unread-count")]);
    expect(seen).toHaveLength(4);
    expect(seen.filter((c) => c?.includes("11111111"))).toHaveLength(1); // l'ancien cookie n'est presente qu'UNE fois
    expect(seen.slice(1).every((c) => c?.includes("s1.nouveau.sig".replace(/\./g, "%2E")) || c?.includes("s1.nouveau.sig"))).toBe(true);
    expect(event.sets.some(([n, v]) => n === "laccord_session" && v === "s1.nouveau.sig")).toBe(true); // relaye au navigateur
  });

  it("jeton de session normal : aucun appel supplementaire", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}"));
    await convertLegacySessionOnce(fakeEvent("laccord_session=s1.abc.sig") as never);
    expect(spy).not.toHaveBeenCalled();
  });

  it("API injoignable : ne bloque jamais le rendu", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("ECONNREFUSED"));
    await expect(convertLegacySessionOnce(fakeEvent(LEGACY) as never)).resolves.toBeUndefined();
  });

  it("cookieHeaderFor remplace uniquement le cookie de session et garde les autres", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}", { headers: { "set-cookie": "laccord_session=s1.neuf.sig; Path=/" } }));
    const event = fakeEvent("theme=sombre; " + LEGACY + "; autre=1");
    await apiFetch(event as never, "/x");
    const header = cookieHeaderFor(event.request) ?? "";
    expect(header).toContain("theme=sombre");
    expect(header).toContain("autre=1");
    expect(header).not.toContain("11111111");
    expect(decodeURIComponent(header)).toContain("laccord_session=s1.neuf.sig");
  });
});
