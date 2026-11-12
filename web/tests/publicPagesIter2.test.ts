import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NEXT_COOKIE } from "../src/lib/server/nextRedirect";

/**
 * Pages publiques, iteration 2 : 5xx de l'API non deguises en 400 (WEB-1), traitement commun 404 / 429 / autre (publicErrors.ts),
 * jeton factice propre a chaque IP, cookie « laccord_next » pose seulement au clic (POST) et efface a la deconnexion (HEADERS-1),
 * Referrer-Policy global, confirmation avant « Supprimer mes donnees ».
 */
const getInvitation = vi.fn();
const eraseMyData = vi.fn();
const respond = vi.fn();
const getPublicLink = vi.fn();
const confirmOptOut = vi.fn();

vi.mock("$lib/server/publicApi", async () => {
  const actual = await vi.importActual<typeof import("../src/lib/server/publicApi")>("../src/lib/server/publicApi");
  return {
    ...actual,
    publicApi: {
      getInvitation: (...a: unknown[]) => getInvitation(...a),
      eraseMyData: (...a: unknown[]) => eraseMyData(...a),
      respond: (...a: unknown[]) => respond(...a),
      getPublicLink: (...a: unknown[]) => getPublicLink(...a),
      confirmOptOut: (...a: unknown[]) => confirmOptOut(...a),
    },
  };
});
vi.mock("$env/dynamic/private", () => ({ env: { NODE_ENV: "test" } }));
vi.mock("$lib/server/api", () => ({ api: { joinFromPublicLink: vi.fn() }, apiFetch: vi.fn() }));

const TOKEN = "a".repeat(43);

class FakeCookies {
  store = new Map<string, string>();
  get = (name: string) => this.store.get(name);
  set = (name: string, value: string) => void this.store.set(name, value);
  delete = (name: string) => void this.store.delete(name);
}

function event(over: Record<string, unknown> = {}) {
  return {
    params: { token: TOKEN },
    request: new Request("https://app.example.org/x", { method: "POST", body: new URLSearchParams({}) }),
    cookies: new FakeCookies(),
    setHeaders: vi.fn(),
    getClientAddress: () => "203.0.113.5",
    parent: async () => ({ user: null }),
    ...over,
  };
}

beforeEach(() => vi.clearAllMocks());

describe("WEB-1 : une panne de l'API n'est jamais affichee comme une erreur de saisie (400)", () => {
  it("les actions de la page d'invitation relancent les 5xx au lieu de les convertir en 400", async () => {
    const { PublicApiError } = await import("../src/lib/server/publicApi");
    const { actions } = await import("../src/routes/i/[token]/+page.server");
    respond.mockRejectedValue(new PublicApiError(500, { error: "INTERNAL", message: "boom" }, null));
    const form = new FormData();
    form.set("reponse", "VIENT");
    const ev = event({ request: new Request("https://app.example.org/x", { method: "POST", body: form }) });
    await expect(actions.repondre?.(ev as never)).rejects.toBeInstanceOf(PublicApiError);
    // Suppression : la CONFIRMATION (page /supprimer) relance aussi les 5xx.
    const confirm = await import("../src/routes/i/[token]/supprimer/+page.server");
    eraseMyData.mockRejectedValue(new PublicApiError(503, { error: "UNAVAILABLE", message: "down" }, null));
    await expect(confirm.actions.confirmer?.(ev as never)).rejects.toBeInstanceOf(PublicApiError);
    // Confirmation reussie : redirection vers la page « supprime ».
    eraseMyData.mockResolvedValue({ effacee: true });
    await expect(confirm.actions.confirmer?.(ev as never)).rejects.toMatchObject({ status: 303, location: `/i/${TOKEN}/supprime` });
    // La page de confirmation ne fait AUCUN appel a l'API au chargement (identique pour tout jeton, lien expire compris).
    getInvitation.mockClear();
    expect(await confirm.load?.(ev as never)).toEqual({ token: TOKEN });
    expect(getInvitation).not.toHaveBeenCalled();
  });

  it("une erreur 409 / 400 reste une erreur de saisie ; un 429 garde son Retry-After", async () => {
    const { PublicApiError } = await import("../src/lib/server/publicApi");
    const { actions } = await import("../src/routes/i/[token]/+page.server");
    const form = new FormData();
    form.set("reponse", "VIENT");
    const mk = () => event({ request: new Request("https://app.example.org/x", { method: "POST", body: form }) });
    respond.mockRejectedValueOnce(new PublicApiError(409, { error: "RESPONSES_CLOSED", message: "closes" }, null));
    expect(await actions.repondre?.(mk() as never)).toMatchObject({ status: 409 });
    respond.mockRejectedValueOnce(new PublicApiError(429, { error: "RATE_LIMITED", message: "trop" }, 42));
    const ev = mk();
    expect(await actions.repondre?.(ev as never)).toMatchObject({ status: 429 });
    expect(ev.setHeaders).toHaveBeenCalledWith({ "retry-after": "42" });
  });

  it("les actions d'organisation relancent aussi les 5xx", async () => {
    const { ApiError } = await import("../src/lib/server/apiClient");
    const api = await import("../src/lib/server/api");
    const { inviteAction } = await import("../src/lib/server/externalActions");
    const invite = vi.fn().mockRejectedValue(new ApiError(502, { error: "BAD_GATEWAY", message: "passerelle" }));
    (api.api as unknown as Record<string, unknown>).inviteExternal = invite;
    const form = new FormData();
    form.set("email", "a@example.test");
    const ev = { request: new Request("https://app.example.org/x", { method: "POST", body: form }), cookies: new FakeCookies() };
    await expect(inviteAction(ev as never, "EVENEMENT", "11111111-1111-4111-8111-111111111111")).rejects.toBeInstanceOf(ApiError);
  });
});

describe("publicErrors : traitement commun 404 / 429 / autre", () => {
  it("failPublic : 404 neutre, 429 avec Retry-After, 409/400 en erreur de saisie, 5xx relance", async () => {
    const { PublicApiError } = await import("../src/lib/server/publicApi");
    const { failPublic } = await import("../src/lib/server/publicErrors");
    const ev = { setHeaders: vi.fn() };
    expect(() => failPublic(ev, new PublicApiError(404, { error: "LINK_UNAVAILABLE", message: "x" }, null), "reponse")).toThrow();
    const limited = failPublic(ev, new PublicApiError(429, { error: "RATE_LIMITED", message: "x" }, 7), "reponse");
    expect(limited).toMatchObject({ status: 429, data: { scope: "reponse" } });
    expect(ev.setHeaders).toHaveBeenCalledWith({ "retry-after": "7" });
    expect(failPublic(ev, new PublicApiError(409, { error: "X", message: "clos" }, null), "reponse")).toMatchObject({ status: 409, data: { error: "clos" } });
    expect(failPublic(ev, new PublicApiError(400, { error: "X", message: "invalide" }, null), "donnees")).toMatchObject({ status: 400 });
    expect(() => failPublic(ev, new PublicApiError(500, { error: "X", message: "panne" }, null), "reponse")).toThrow(PublicApiError);
    expect(() => failPublic(ev, new Error("autre"), "reponse")).toThrow("autre");
  });
});

describe("jeton factice propre a chaque IP", () => {
  it("un jeton mal forme est remplace par une valeur qui depend de l'IP (pas de seau partage entre visiteurs)", async () => {
    const calls: Array<{ token: string | null }> = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      calls.push({ token: new Headers(init.headers).get("x-access-token") });
      return new Response(JSON.stringify({ error: "LINK_UNAVAILABLE", message: "x" }), { status: 404 });
    }));
    const { publicRequest } = await vi.importActual<typeof import("../src/lib/server/publicApi")>("../src/lib/server/publicApi");
    const a = { getClientAddress: () => "203.0.113.1" };
    const b = { getClientAddress: () => "203.0.113.2" };
    for (const ev of [a, b, a]) await publicRequest(ev, "/public/lien", { token: "pas/un jeton" }).catch(() => undefined);
    vi.unstubAllGlobals();
    expect(calls[0]?.token).toBe(calls[2]?.token);
    expect(calls[0]?.token).not.toBe(calls[1]?.token);
    expect(calls[0]?.token).toMatch(/^[A-Za-z0-9_-]{20,}$/);
    // Rien d'exploitable : ni l'adresse en clair, ni une valeur fixe connue.
    expect(calls[0]?.token).not.toContain("203");
    expect(calls[0]?.token).not.toBe("jeton-invalide");
    expect(createHash("sha256").update("203.0.113.1").digest("hex")).not.toContain(calls[0]?.token ?? "~");
  });
});

describe("HEADERS-1 : cookie « laccord_next » seulement au clic, efface a la deconnexion", () => {
  it("GET de la page de demande d'adhesion (ou survol / prechargement) : AUCUN cookie pose", async () => {
    const { load } = await import("../src/routes/p/[token]/rejoindre/+page.server");
    getPublicLink.mockResolvedValue({ groupe: "Village" });
    const ev = event({ request: new Request("https://app.example.org/p/x/rejoindre") });
    await load?.(ev as never);
    expect(ev.cookies.store.has(NEXT_COOKIE)).toBe(false);
  });

  it("le clic sur « Se connecter pour rejoindre » (POST) pose le cookie puis redirige vers la connexion", async () => {
    const { actions } = await import("../src/routes/p/[token]/rejoindre/+page.server");
    const ev = event();
    await expect(actions.connexion?.(ev as never)).rejects.toMatchObject({ status: 303, location: "/connexion" });
    expect(ev.cookies.store.get(NEXT_COOKIE)).toBe(`/p/${TOKEN}/rejoindre`);
  });

  it("la deconnexion efface le cookie de destination", async () => {
    const { POST } = await import("../src/routes/deconnexion/+server");
    const apiClient = await import("../src/lib/server/apiClient");
    const spy = vi.spyOn(apiClient, "apiFetch").mockResolvedValue(new Response(null, { status: 204 }) as never);
    const ev = event();
    ev.cookies.set(NEXT_COOKIE, `/p/${TOKEN}/rejoindre`);
    await expect(POST(ev as never)).rejects.toMatchObject({ status: 303 });
    expect(ev.cookies.store.has(NEXT_COOKIE)).toBe(false);
    spy.mockRestore();
  });
});

describe("HEADERS-1 : Referrer-Policy sur tout le site", () => {
  it("le hook pose same-origin partout (pages publiques comprises) et refuse Origin: null", async () => {
    const { handle } = await import("../src/hooks.server");
    const resolve = vi.fn(async () => new Response("ok"));
    for (const path of ["/groupes", `/i/${TOKEN}`, `/p/${TOKEN}`]) {
      const res = await handle({ event: { request: new Request(`https://app.example.org${path}`), url: new URL(`https://app.example.org${path}`) } as never, resolve: resolve as never });
      expect(res.headers.get("referrer-policy"), path).toBe("same-origin");
    }
    const nullOrigin = await handle({
      event: { request: new Request("https://app.example.org/i/x", { method: "POST", headers: { origin: "null", "sec-fetch-site": "same-origin" } }), url: new URL("https://app.example.org/i/x") } as never,
      resolve: resolve as never,
    });
    expect(nullOrigin.status).toBe(403);
  });
});
