import { describe, expect, it } from "vitest";
import { serializeSigned } from "hono/utils/cookie";
import { env } from "../src/env";
import {
  LEGACY_COOKIE_GRACE_END,
  MAX_ACTIVE_SESSIONS,
  SESSION_ROTATE_AFTER_MS,
  SESSION_ROTATION_GRACE_MS,
  SESSION_TTL_MS,
  deviceLabel,
  isLegacyCookieValue,
  isSessionToken,
} from "../src/domain/sessionService";
import { SESSION_COOKIE_NAME } from "../src/middleware/session";
import { buildAppHarness } from "./support/appHarness";

const UA = "Mozilla/5.0 (X11; Linux x86_64) Firefox/130.0";
const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

async function signed(value: string): Promise<string> {
  return (await serializeSigned(SESSION_COOKIE_NAME, value, env.sessionSecret)).split(";")[0] ?? "";
}

async function setup() {
  const h = buildAppHarness();
  return h;
}

const get = (app: ReturnType<typeof buildAppHarness>["app"], path: string, cookie?: string, init: RequestInit = {}) =>
  app.request(path, { ...init, headers: { ...(init.headers ?? {}), ...(cookie ? { cookie } : {}) } });

describe("libelle d'appareil (sans PII)", () => {
  it("navigateur + systeme, jamais l'agent brut", () => {
    expect(deviceLabel(UA)).toBe("Firefox sur Linux");
    expect(deviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36 Edg/120.0")).toBe("Edge sur Windows");
    expect(deviceLabel("Dart/3.5 (dart:io)")).toBe("Application mobile");
    expect(deviceLabel(null)).toBe("Appareil inconnu");
    expect(deviceLabel("x".repeat(5000)).length).toBeLessThanOrEqual(60);
    expect(deviceLabel(UA)).not.toMatch(/130|X11/);
  });
  it("formes de cookie reconnues", () => {
    expect(isLegacyCookieValue(USER)).toBe(true);
    expect(isSessionToken(USER)).toBe(false);
    expect(isSessionToken("s1." + "a".repeat(43))).toBe(true);
    expect(isSessionToken("s1.court")).toBe(false);
  });
});

describe("sessions revocables (HTTP)", () => {
  it("GET /auth/me avec une session valide ; sans cookie ou avec un jeton inconnu : 401", async () => {
    const { app, cookieFor, repos } = await setup();
    const user = await repos.authRepo.createUser({ email: "me@example.test", name: "Moi" });
    const cookie = await cookieFor(user.id);
    const ok = await get(app, "/auth/me", cookie);
    expect(ok.status).toBe(200);
    const me = (await ok.json()) as { id: string; email: string; session: { device: string } };
    expect(me).toMatchObject({ id: user.id, email: "me@example.test", session: { device: "Firefox sur Linux" } });
    expect(JSON.stringify(me)).not.toMatch(/s1./);
    expect((await get(app, "/auth/me")).status).toBe(401);
    expect((await get(app, "/auth/me", await signed("s1." + "A".repeat(43)))).status).toBe(401);
    expect((await get(app, "/auth/me", await signed("n-importe-quoi"))).status).toBe(401);
    expect((await get(app, "/auth/me", "laccord_session=pas-signe")).status).toBe(401);
  });

  it("la deconnexion REVOQUE : le meme cookie est refuse immediatement, avec un message clair", async () => {
    const { app, cookieFor } = await setup();
    const cookie = await cookieFor(USER);
    expect((await get(app, "/auth/sessions", cookie)).status).toBe(200);
    const out = await get(app, "/auth/logout", cookie, { method: "POST" });
    expect(out.status).toBe(200);
    const again = await get(app, "/auth/sessions", cookie);
    expect(again.status).toBe(401);
    expect(((await again.json()) as { message: string }).message).toMatch(/fermée/);
  });

  it("logout-all revoque TOUS les appareils de la personne, pas ceux des autres", async () => {
    const { app, cookieFor } = await setup();
    const a = await cookieFor(USER);
    const b = await cookieFor(USER);
    const other = await cookieFor(OTHER);
    expect((await get(app, "/auth/logout-all", a, { method: "POST" })).status).toBe(200);
    expect((await get(app, "/auth/sessions", a)).status).toBe(401);
    expect((await get(app, "/auth/sessions", b)).status).toBe(401);
    expect((await get(app, "/auth/sessions", other)).status).toBe(200);
  });

  it("liste des appareils : libelle, courant, dates ; jamais de jeton ni d'empreinte", async () => {
    const { app, cookieFor } = await setup();
    const a = await cookieFor(USER);
    const b = await cookieFor(USER);
    const res = await get(app, "/auth/sessions", a);
    const text = await res.text();
    const body = JSON.parse(text) as { sessions: Array<{ id: string; device: string; current: boolean }> };
    expect(body.sessions).toHaveLength(2);
    expect(body.sessions.filter((s) => s.current)).toHaveLength(1);
    expect(body.sessions[0]!.device).toBe("Firefox sur Linux");
    expect(text).not.toMatch(/s1\.|tokenHash|[0-9a-f]{64}/);
    expect(b).toContain(SESSION_COOKIE_NAME);
  });

  it("deconnecter UN appareil : seul son cookie est refuse ; celui d'une autre personne est introuvable (404)", async () => {
    const { app, cookieFor } = await setup();
    const a = await cookieFor(USER);
    const b = await cookieFor(USER);
    const other = await cookieFor(OTHER);
    const list = (await (await get(app, "/auth/sessions", a)).json()) as { sessions: Array<{ id: string; current: boolean }> };
    const target = list.sessions.find((s) => !s.current)!;
    const otherList = (await (await get(app, "/auth/sessions", other)).json()) as { sessions: Array<{ id: string }> };
    expect((await get(app, `/auth/sessions/${otherList.sessions[0]!.id}`, a, { method: "DELETE" })).status).toBe(404);
    expect((await get(app, `/auth/sessions/${target.id}`, a, { method: "DELETE" })).status).toBe(200);
    expect((await get(app, "/auth/sessions", b)).status).toBe(401);
    expect((await get(app, "/auth/sessions", a)).status).toBe(200);
    expect((await get(app, `/auth/sessions/${target.id}`, a, { method: "DELETE" })).status).toBe(404); // deja revoquee
  });

  it("rotation : apres 24 h un nouveau cookie est pose ; l'ancien reste valable 24 h puis est refuse", async () => {
    const { app, cookieFor, sessionRepo } = await setup();
    const cookie = await cookieFor(USER);
    sessionRepo.sessions[0]!.rotatedAt = new Date(Date.now() - SESSION_ROTATE_AFTER_MS - 1000);
    const first = await get(app, "/auth/sessions", cookie);
    expect(first.status).toBe(200);
    const setCookie = first.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    const fresh = setCookie.split(";")[0]!;
    expect(fresh).not.toBe(cookie);
    expect((await get(app, "/auth/sessions", fresh)).status).toBe(200);
    // ancien jeton, dans la grace : valable, SANS nouvelle rotation
    const during = await get(app, "/auth/sessions", cookie);
    expect(during.status).toBe(200);
    expect(during.headers.get("set-cookie")).toBeNull();
    // apres la grace : refuse
    sessionRepo.sessions[0]!.rotatedAt = new Date(Date.now() - SESSION_ROTATION_GRACE_MS - 1000);
    expect((await get(app, "/auth/sessions", cookie)).status).toBe(401); // au-dela de 24 h : refuse
    expect((await get(app, "/auth/sessions", fresh)).status).toBe(200);
  });

  it("rotation concurrente : une seule requete gagne, toutes restent authentifiees", async () => {
    const { app, cookieFor, sessionRepo } = await setup();
    const cookie = await cookieFor(USER);
    sessionRepo.sessions[0]!.rotatedAt = new Date(Date.now() - SESSION_ROTATE_AFTER_MS - 1000);
    const results = await Promise.all(Array.from({ length: 8 }, () => get(app, "/auth/sessions", cookie)));
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(results.filter((r) => r.headers.get("set-cookie")).length).toBe(1);
  });

  it("expiration glissante : utilisee, la session est prolongee ; inutilisee 30 jours, elle expire (message clair)", async () => {
    const { app, cookieFor, sessionRepo, sessionService } = await setup();
    const cookie = await cookieFor(USER);
    const s = sessionRepo.sessions[0]!;
    s.lastSeenAt = new Date(Date.now() - 3_600_000);
    const before = s.expiresAt.getTime();
    s.expiresAt = new Date(before - 5 * 86_400_000);
    expect((await get(app, "/auth/sessions", cookie)).status).toBe(200);
    expect(s.expiresAt.getTime()).toBeGreaterThan(before - 5 * 86_400_000 + 3_000_000);
    s.expiresAt = new Date(Date.now() - 1000);
    const late = await get(app, "/auth/sessions", cookie);
    expect(late.status).toBe(401);
    expect(((await late.json()) as { message: string }).message).toMatch(/expiré/);
    expect(await sessionService.purgeStale(new Date(Date.now() + 40 * 86_400_000))).toBe(1);
  });
});

describe("anciens cookies (identifiant d'utilisateur signe) : periode de grace", () => {
  it("acceptes UNE derniere fois pendant la grace, convertis en session (nouveau cookie pose)", async () => {
    const { app, sessionRepo } = await setup();
    const legacy = await signed(USER);
    const res = await get(app, "/auth/sessions", legacy, { headers: { "user-agent": UA } });
    expect(res.status).toBe(200);
    const fresh = (res.headers.get("set-cookie") ?? "").split(";")[0]!;
    expect(fresh).toContain(SESSION_COOKIE_NAME);
    expect(fresh).not.toBe(legacy);
    expect(sessionRepo.sessions).toHaveLength(1);
    expect((await get(app, "/auth/sessions", fresh)).status).toBe(200);
    expect(sessionRepo.sessions).toHaveLength(1);
  });

  it("8 requetes paralleles avec le MEME ancien cookie : une seule session creee, un seul nouveau cookie pose", async () => {
    const { app, sessionRepo } = await setup();
    const legacy = await signed(USER);
    const responses = await Promise.all(Array.from({ length: 8 }, () => get(app, "/auth/sessions", legacy, { headers: { "user-agent": UA } })));
    expect(responses.every((r) => r.status === 200)).toBe(true);
    expect(responses.filter((r) => r.headers.get("set-cookie")).length).toBe(1);
    expect(sessionRepo.sessions.filter((s) => s.origin === "LEGACY")).toHaveLength(1);
  });

  it("reponse de rotation perdue : l'ancien jeton reste valable 24 h et un NOUVEAU jeton est re-emis apres 10 minutes", async () => {
    const { app, cookieFor, sessionRepo } = await setup();
    const cookie = await cookieFor(USER);
    sessionRepo.sessions[0]!.rotatedAt = new Date(Date.now() - SESSION_ROTATE_AFTER_MS - 1000);
    const rotated = await get(app, "/auth/sessions", cookie);
    expect(rotated.headers.get("set-cookie")).toBeTruthy(); // ... la reponse est PERDUE : le client garde `cookie`
    sessionRepo.sessions[0]!.rotatedAt = new Date(Date.now() - 30 * 60_000);
    const retry = await get(app, "/auth/sessions", cookie);
    expect(retry.status).toBe(200); // pas deconnecte 10 minutes apres
    const reissued = (retry.headers.get("set-cookie") ?? "").split(";")[0]!;
    expect(reissued).toContain(SESSION_COOKIE_NAME);
    expect((await get(app, "/auth/sessions", reissued)).status).toBe(200);
    sessionRepo.sessions[0]!.rotatedAt = new Date(Date.now() - 25 * 3_600_000);
    expect((await get(app, "/auth/sessions", cookie)).status).toBe(401); // au-dela de 24 h
  });

  it("apres la grace : refuses avec un message clair, aucune session creee", async () => {
    const { sessionService, sessionRepo } = await setup();
    const r = await sessionService.authenticateLegacy({ userId: USER, userAgent: UA, now: new Date(LEGACY_COOKIE_GRACE_END.getTime() + 1000) });
    expect(r).toEqual({ ok: false, reason: "LEGACY_EXPIRED" });
    expect(sessionRepo.sessions).toHaveLength(0);
  });

  it("deconnecter partout ferme aussi les anciens cookies de la personne", async () => {
    const { app, cookieFor } = await setup();
    const legacy = await signed(USER);
    const a = await cookieFor(USER);
    await get(app, "/auth/logout-all", a, { method: "POST" });
    const res = await get(app, "/auth/sessions", legacy);
    expect(res.status).toBe(401);
    expect(((await res.json()) as { message: string }).message).toMatch(/renouvelée/);
  });

  it("utilisateur inconnu : refuse", async () => {
    const { sessionService, sessionRepo } = await setup();
    sessionRepo.knownUsers = new Set([OTHER]);
    expect(await sessionService.authenticateLegacy({ userId: USER, userAgent: UA, now: new Date() })).toEqual({ ok: false, reason: "LEGACY_EXPIRED" });
  });
});

describe("plafond de sessions", () => {
  it(`au-dela de ${MAX_ACTIVE_SESSIONS} appareils, les plus anciens sont deconnectes`, async () => {
    const { sessionService, sessionRepo } = await setup();
    const now = new Date();
    const first = await sessionService.create({ userId: USER, userAgent: UA, now: new Date(now.getTime() - 100_000) });
    // Espaces de plus d'une minute : la limite de creations par minute n'entre pas en jeu ici.
    for (let i = 0; i < MAX_ACTIVE_SESSIONS; i++) await sessionService.create({ userId: USER, userAgent: UA, now: new Date(now.getTime() + i * 61_000) });
    now.setTime(now.getTime() + MAX_ACTIVE_SESSIONS * 61_000);
    expect((await sessionRepo.listActive(USER, now)).length).toBe(MAX_ACTIVE_SESSIONS);
    expect(await sessionService.authenticate({ token: first.token, now })).toEqual({ ok: false, reason: "REVOKED" });
    expect(SESSION_TTL_MS).toBe(30 * 86_400_000);
  });
});

describe("un seul Set-Cookie de session par reponse", () => {
  it("connexion avec un cookie qui doit tourner : un seul Set-Cookie (celui de la nouvelle session)", async () => {
    const { app, cookieFor, sessionRepo, authMail } = await setup();
    const cookie = await cookieFor(USER);
    sessionRepo.sessions[0]!.rotatedAt = new Date(Date.now() - SESSION_ROTATE_AFTER_MS - 1000);
    await app.request("/auth/request-code", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "multi@example.test" }) });
    const code = authMail.sent[authMail.sent.length - 1]!.code;
    const res = await app.request("/auth/verify-code", { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ email: "multi@example.test", code }) });
    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie().filter((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`))).toHaveLength(1);
  });

  it("deconnexion avec un cookie qui doit tourner : seule la suppression est envoyee", async () => {
    const { app, cookieFor, sessionRepo } = await setup();
    const cookie = await cookieFor(USER);
    sessionRepo.sessions[0]!.rotatedAt = new Date(Date.now() - SESSION_ROTATE_AFTER_MS - 1000);
    const res = await app.request("/auth/logout", { method: "POST", headers: { cookie } });
    const sets = res.headers.getSetCookie().filter((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`));
    expect(sets).toHaveLength(1);
    expect(sets[0]).toMatch(/Max-Age=0|=;/);
  });
});

describe("migration d'empreinte : course perdue contre une autre requete", () => {
  it("l'ancienne empreinte disparait entre deux lectures (autre requete l'a migree) : la requete reste authentifiee", async () => {
    const { sessionService, sessionRepo } = await setup();
    const { token } = await sessionService.create({ userId: USER, userAgent: UA, now: new Date() });
    const row = sessionRepo.sessions[0]!;
    const current = row.tokenHash;
    // Simulation deterministe : 1re lecture (nouvelle empreinte) = rien ; 2e (ancienne) = rien car une autre requete vient de migrer ; 3e = la session.
    const real = sessionRepo.findByTokenHash.bind(sessionRepo);
    let calls = 0;
    sessionRepo.findByTokenHash = async (h: string) => {
      calls += 1;
      if (calls <= 2) return null;
      return real(h);
    };
    const result = await sessionService.authenticate({ token, now: new Date() });
    expect(result.ok).toBe(true);
    expect(row.tokenHash).toBe(current);
  });
});
