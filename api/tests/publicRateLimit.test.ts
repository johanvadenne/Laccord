import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { createClientIpResolver, limiterKey } from "../src/middleware/clientIp";
import { createPublicRateLimiter, DEFAULT_PUBLIC_RATE_LIMITS, type PublicRateLimitConfig } from "../src/middleware/publicRateLimit";

const DOCKER = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "fc00::/7"];

describe("adresse du visiteur derriere les proxys", () => {
  const resolve = createClientIpResolver(DOCKER);

  it("pair non fiable : X-Forwarded-For est IGNORE (usurpation impossible depuis l'exterieur)", () => {
    expect(resolve("203.0.113.9", "198.51.100.1")).toBe("203.0.113.9");
    expect(resolve("203.0.113.9", "10.1.1.1, 198.51.100.1")).toBe("203.0.113.9");
    expect(resolve("127.0.0.1", "198.51.100.1")).toBe("127.0.0.1");
    expect(resolve("::1", "198.51.100.1")).toBe("::1");
    expect(resolve("2001:db8::1", "198.51.100.1")).toBe("2001:db8::1");
  });

  it("pair de confiance (reseau Docker) : l'adresse du visiteur est la premiere non fiable en partant de la droite", () => {
    expect(resolve("172.18.0.5", "198.51.100.7")).toBe("198.51.100.7");
    expect(resolve("172.18.0.5", "9.9.9.9, 198.51.100.7")).toBe("198.51.100.7");
    expect(resolve("172.18.0.5", "9.9.9.9, 198.51.100.7, 172.18.0.2")).toBe("198.51.100.7");
    expect(resolve("::ffff:172.18.0.5", "198.51.100.7")).toBe("198.51.100.7");
  });

  it("un visiteur qui forge des entrees a gauche n'est pas cru ; en-tete illisible : on garde l'adresse du proxy", () => {
    expect(resolve("172.18.0.5", "1.1.1.1, 2.2.2.2, 198.51.100.7")).toBe("198.51.100.7");
    expect(resolve("172.18.0.5", "pas-une-ip")).toBe("172.18.0.5");
    expect(resolve("172.18.0.5", "198.51.100.7, <script>")).toBe("172.18.0.5");
    expect(resolve("172.18.0.5", "")).toBe("172.18.0.5");
    expect(resolve("172.18.0.5", undefined)).toBe("172.18.0.5");
  });

  it("tous les relais de confiance : l'adresse du pair (jamais une entree de l'en-tete) ; pair absent ou invalide : « unknown »", () => {
    expect(resolve("172.18.0.5", "10.0.0.8, 172.18.0.2")).toBe("172.18.0.5");
    expect(resolve(undefined, "1.1.1.1")).toBe("unknown");
    expect(resolve("n'importe quoi", "1.1.1.1")).toBe("unknown");
  });

  it("une liste de reseaux de confiance vide ou invalide ne fait jamais confiance a l'en-tete", () => {
    const strict = createClientIpResolver(["", "pas/un/cidr", "999.1.1.1/8"]);
    expect(strict("10.0.0.5", "198.51.100.7")).toBe("10.0.0.5");
  });
});

function build(overrides: Partial<PublicRateLimitConfig> = {}) {
  let clock = 1_000_000;
  const config: PublicRateLimitConfig = { ...DEFAULT_PUBLIC_RATE_LIMITS, read: { perIp: 5, perToken: 3 }, write: { perIp: 2, perToken: 1 }, maxFailures: 3, ...overrides };
  const limiter = createPublicRateLimiter({
    resolveIp: createClientIpResolver(DOCKER),
    config,
    now: () => clock,
    // Le pair est fourni par l'en-tete de test x-test-peer (hors navigateur il n'y a pas de socket).
    peer: (c) => c.req.header("x-test-peer"),
  });
  const app = new Hono();
  app.use("/public/*", limiter);
  app.get("/public/ok", (c) => c.json({ ok: true }));
  app.post("/public/ok", (c) => c.json({ ok: true }));
  app.get("/public/inconnu", (c) => c.json({ error: "LINK_UNAVAILABLE" }, 404));
  return { app, limiter, tick: (ms: number) => (clock += ms) };
}

const get = (app: Hono, peer: string, headers: Record<string, string> = {}, path = "/public/ok", method = "GET") =>
  app.request(path, { method, headers: { "x-test-peer": peer, ...headers } });

describe("limitation de debit publique", () => {
  it("par IP : 429 avec Retry-After et no-store au-dela du plafond, puis la fenetre glisse", async () => {
    const { app, tick } = build();
    for (let i = 0; i < 5; i++) expect((await get(app, "203.0.113.1")).status).toBe(200);
    const blocked = await get(app, "203.0.113.1");
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(Number(blocked.headers.get("retry-after"))).toBeLessThanOrEqual(60);
    expect(blocked.headers.get("cache-control")).toBe("no-store");
    expect(await blocked.json()).toMatchObject({ error: "RATE_LIMITED" });
    // Une autre IP n'est pas touchee.
    expect((await get(app, "203.0.113.2")).status).toBe(200);
    tick(60_001);
    expect((await get(app, "203.0.113.1")).status).toBe(200);
  });

  it("l'usurpation de X-Forwarded-For depuis un pair non fiable ne contourne pas la limite", async () => {
    const { app } = build();
    for (let i = 0; i < 5; i++) expect((await get(app, "203.0.113.1", { "x-forwarded-for": `198.51.100.${i}` })).status).toBe(200);
    expect((await get(app, "203.0.113.1", { "x-forwarded-for": "198.51.100.99" })).status).toBe(429);
    expect((await get(app, "203.0.113.1", { "x-forwarded-for": "10.0.0.1" })).status).toBe(429);
  });

  it("derriere un proxy de confiance, chaque visiteur a son propre compteur (X-Forwarded-For credible)", async () => {
    const { app } = build();
    for (let i = 0; i < 5; i++) expect((await get(app, "172.18.0.5", { "x-forwarded-for": "198.51.100.1" })).status).toBe(200);
    expect((await get(app, "172.18.0.5", { "x-forwarded-for": "198.51.100.1" })).status).toBe(429);
    expect((await get(app, "172.18.0.5", { "x-forwarded-for": "198.51.100.2" })).status).toBe(200);
  });

  it("par jeton : un meme jeton depuis des IP differentes est limite, sans etre conserve en clair", async () => {
    const { app, limiter } = build();
    const token = "T".repeat(43);
    for (let i = 0; i < 3; i++) expect((await get(app, `203.0.113.${10 + i}`, { "x-access-token": token })).status).toBe(200);
    const blocked = await get(app, "203.0.113.50", { "x-access-token": token });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    // Un autre jeton passe.
    expect((await get(app, "203.0.113.50", { "x-access-token": "U".repeat(43) })).status).toBe(200);
    expect(limiter.size()).toBeGreaterThan(0);
  });

  it("les ecritures ont des plafonds plus bas que les lectures", async () => {
    const { app } = build();
    expect((await get(app, "203.0.113.1", {}, "/public/ok", "POST")).status).toBe(200);
    expect((await get(app, "203.0.113.1", {}, "/public/ok", "POST")).status).toBe(200);
    expect((await get(app, "203.0.113.1", {}, "/public/ok", "POST")).status).toBe(429);
    expect((await get(app, "203.0.113.1")).status).toBe(200);
  });

  it("les echecs repetes (jetons inconnus) bloquent l'IP, meme pour une route valide : anti-enumeration", async () => {
    const { app, tick } = build();
    for (let i = 0; i < 3; i++) expect((await get(app, "203.0.113.7", {}, "/public/inconnu")).status).toBe(404);
    const blocked = await get(app, "203.0.113.7", {}, "/public/ok");
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(60);
    expect((await get(app, "203.0.113.8", {}, "/public/ok")).status).toBe(200);
    tick(DEFAULT_PUBLIC_RATE_LIMITS.failureWindowMs + 1);
    expect((await get(app, "203.0.113.7", {}, "/public/ok")).status).toBe(200);
  });

  it("les compteurs sont bornes : varier les cles n'epuise pas la memoire", async () => {
    const { app, limiter } = build({ maxKeys: 50, read: { perIp: 5, perToken: 3 } });
    for (let i = 0; i < 500; i++) await get(app, `203.0.${Math.floor(i / 250)}.${i % 250}`, { "x-access-token": `jeton-${i}` });
    expect(limiter.size()).toBeLessThanOrEqual(150);
  });

  it("les requetes refusees ne prolongent pas le blocage", async () => {
    const { app, tick } = build();
    for (let i = 0; i < 5; i++) await get(app, "203.0.113.1");
    for (let i = 0; i < 20; i++) expect((await get(app, "203.0.113.1")).status).toBe(429);
    tick(60_001);
    expect((await get(app, "203.0.113.1")).status).toBe(200);
  });
});

describe("cle de limitation : IPv6 regroupe par /64 (LIMITEUR-1)", () => {
  it("toutes les adresses d'un meme /64 partagent une cle ; un autre /64 ou une IPv4 ont la leur", () => {
    expect(limiterKey("2001:db8:1:2:aaaa::1")).toBe(limiterKey("2001:db8:1:2:bbbb:cccc:dddd:eeee"));
    expect(limiterKey("2001:db8:1:2::1")).not.toBe(limiterKey("2001:db8:1:3::1"));
    expect(limiterKey("2001:DB8:1:2::1")).toBe(limiterKey("2001:db8:1:2:0:0:0:99"));
    expect(limiterKey("203.0.113.9")).toBe("203.0.113.9");
    expect(limiterKey("unknown")).toBe("unknown");
  });

  it("un client qui change d'adresse dans son /64 ne contourne pas la limite par IP", async () => {
    const { app } = build();
    for (let i = 0; i < 5; i++) expect((await get(app, `2001:db8:5:6::${i + 1}`)).status).toBe(200);
    expect((await get(app, "2001:db8:5:6:ffff::9")).status).toBe(429);
    expect((await get(app, "2001:db8:5:7::1")).status).toBe(200);
  });
});

describe("limiteur public : durcissements (LIMITEUR-1)", () => {
  it("IP introuvable : refus (400) au lieu de partager un seau avec tous les inconnus", async () => {
    const { app } = build();
    const res = await app.request("/public/ok");
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "UNKNOWN_CLIENT" });
  });

  it("seuls les LINK_UNAVAILABLE comptent comme echecs : un 404 ordinaire (route absente) ne bloque personne", async () => {
    const { app, tick } = build();
    app.get("/public/absent", (c) => c.json({ error: "NOT_FOUND" }, 404));
    for (let i = 0; i < 4; i++) expect((await get(app, "203.0.113.20", {}, "/public/absent")).status).toBe(404);
    tick(61_000);
    expect((await get(app, "203.0.113.20")).status).toBe(200);
  });

  it("seuil et fenetre d'echecs par defaut larges : ne bloque pas un reseau entier (NAT) apres quelques jetons perimes", () => {
    expect(DEFAULT_PUBLIC_RATE_LIMITS.maxFailures).toBeGreaterThanOrEqual(100);
    expect(DEFAULT_PUBLIC_RATE_LIMITS.failureWindowMs).toBeGreaterThanOrEqual(30 * 60_000);
  });

  it("un refus par le quota du jeton ne depense pas le quota de l'IP", async () => {
    const { app } = build({ read: { perIp: 5, perToken: 1 } });
    expect((await get(app, "203.0.113.30", { "x-access-token": "A".repeat(43) })).status).toBe(200);
    for (let i = 0; i < 20; i++) expect((await get(app, "203.0.113.30", { "x-access-token": "A".repeat(43) })).status).toBe(429);
    for (let i = 0; i < 4; i++) expect((await get(app, "203.0.113.30", { "x-access-token": `${i}`.repeat(43) })).status).toBe(200);
  });
});
