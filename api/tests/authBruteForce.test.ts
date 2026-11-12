import { describe, expect, it } from "vitest";
import { createAuthService } from "../src/domain/authService";
import { MAX_CODE_ATTEMPTS, MAX_EMAILS_PER_HOUR, MAX_FAILED_ATTEMPTS_PER_EMAIL } from "../src/domain/rateLimit";
import { createAuthRateLimiter } from "../src/middleware/authRateLimit";
import { createClientIpResolver } from "../src/middleware/clientIp";
import { buildAppHarness } from "./support/appHarness";
import { MemoryAuthRepo } from "./support/memoryAuthRepo";
import { MemoryMail } from "./support/memoryMail";

/**
 * FORCE BRUTE du code a 6 chiffres (tranche 14). On compte les comparaisons REELLEMENT evaluees (reponses INVALID_CODE ou succes) : le
 * code a 1 000 000 de valeurs, la defense consiste a borner le nombre d'essais, pas a esperer ne pas tomber dessus.
 */
const T0 = new Date("2026-10-26T10:00:00Z");
const guess = (i: number) => String(i).padStart(6, "0");

function build() {
  const repo = new MemoryAuthRepo();
  const mail = new MemoryMail();
  const service = createAuthService({ repo, mail, serverKey: "cle-force-brute", linkBaseUrl: "http://localhost/c" });
  return { repo, mail, service };
}

describe("force brute du code : essais evalues, tous les canaux", () => {
  it("1000 essais d'affilee sur une demande : au plus 5 sont evalues, les autres sont refuses sans comparaison", async () => {
    const { service, mail } = build();
    await service.requestCode({ email: "v@example.test", now: T0 });
    const real = mail.sent[0]!.code;
    let evaluated = 0;
    for (let i = 0; i < 1000; i++) {
      const r = await service.verifyCode({ email: "v@example.test", code: guess(i) === real ? guess(i + 1) : guess(i), now: T0 });
      expect(r.ok).toBe(false);
      if (!r.ok && r.error === "INVALID_CODE") evaluated++;
    }
    expect(evaluated).toBeLessThanOrEqual(MAX_CODE_ATTEMPTS);
    // Meme le BON code est refuse apres l'invalidation.
    const good = await service.verifyCode({ email: "v@example.test", code: real, now: T0 });
    expect(good.ok).toBe(false);
  });

  it("redemander un code ne remet pas les essais a zero : en 1000 essais avec renvois, au plus MAX_FAILED_ATTEMPTS_PER_EMAIL essais par heure", async () => {
    const { service, mail } = build();
    let evaluated = 0;
    let minute = 0;
    for (let i = 0; i < 1000; i++) {
      const now = new Date(T0.getTime() + minute * 60_000);
      const asked = await service.requestCode({ email: "v@example.test", now });
      if (asked.ok) {
        const real = mail.sent[mail.sent.length - 1]!.code;
        const r = await service.verifyCode({ email: "v@example.test", code: guess(i) === real ? guess(i + 1) : guess(i), now });
        if (!r.ok && r.error === "INVALID_CODE") evaluated++;
        else if (!r.ok && r.error === "TOO_MANY_ATTEMPTS" && evaluated > 0) {
          /* epuise */
        }
      }
      minute += 1; // une minute entre deux essais : le plus rapide que permette le delai de renvoi (60 s)
    }
    const hours = Math.ceil(minute / 60);
    expect(evaluated).toBeLessThanOrEqual(hours * MAX_FAILED_ATTEMPTS_PER_EMAIL);
    // 1000 essais en ~17 h : au plus ~170 comparaisons sur 1 000 000 de codes.
    expect(evaluated).toBeLessThan(200);
  });

  it("le budget d'echecs verrouille meme un bon code ; il se libere apres une heure", async () => {
    const { service, mail } = build();
    for (let r = 0; r < 2; r++) {
      const now = new Date(T0.getTime() + r * 61_000);
      await service.requestCode({ email: "w@example.test", now });
      for (let i = 0; i < MAX_CODE_ATTEMPTS; i++) await service.verifyCode({ email: "w@example.test", code: "000000" === mail.sent[mail.sent.length - 1]!.code ? "000001" : "000000", now });
    }
    const now = new Date(T0.getTime() + 150_000);
    await service.requestCode({ email: "w@example.test", now });
    const real = mail.sent[mail.sent.length - 1]!.code;
    const locked = await service.verifyCode({ email: "w@example.test", code: real, now });
    expect(locked.ok).toBe(false);
    if (!locked.ok) expect(locked.error).toBe("TOO_MANY_ATTEMPTS");
    const later = new Date(T0.getTime() + 3 * 3_600_000);
    await service.requestCode({ email: "w@example.test", now: later });
    const ok = await service.verifyCode({ email: "w@example.test", code: mail.sent[mail.sent.length - 1]!.code, now: later });
    expect(ok.ok).toBe(true);
  });

  it("plafond d'e-mails par adresse et par heure, et delai de renvoi", async () => {
    const { service } = build();
    let accepted = 0;
    for (let i = 0; i < 20; i++) {
      const r = await service.requestCode({ email: "x@example.test", now: new Date(T0.getTime() + i * 61_000) });
      if (r.ok) accepted++;
    }
    expect(accepted).toBe(MAX_EMAILS_PER_HOUR);
    expect((await service.requestCode({ email: "y@example.test", now: T0 })).ok).toBe(true);
    expect((await service.requestCode({ email: "y@example.test", now: new Date(T0.getTime() + 5_000) })).ok).toBe(false);
  });
});

describe("force brute : limites par IP (HTTP)", () => {
  const post = (app: ReturnType<typeof buildAppHarness>["app"], path: string, body: unknown, headers: Record<string, string> = {}) =>
    app.request(path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

  it("1000 essais de verify-code depuis la meme IP : au plus 30 atteignent le service, les autres sont des 429 avec Retry-After", async () => {
    const { app, authMail } = buildAppHarness();
    await post(app, "/auth/request-code", { email: "v@example.test" });
    const real = authMail.sent[0]!.code;
    let reached = 0;
    let limited = 0;
    for (let i = 0; i < 1000; i++) {
      const res = await post(app, "/auth/verify-code", { email: "v@example.test", code: guess(i) === real ? guess(i + 1) : guess(i) });
      if (res.status === 429) {
        limited++;
        expect(res.headers.get("retry-after")).toMatch(/^\d+$/);
      } else {
        expect(res.status).toBe(400);
        reached++;
      }
    }
    expect(reached).toBeLessThanOrEqual(30);
    expect(limited).toBeGreaterThanOrEqual(970);
  });

  it("un X-Forwarded-For forge n'echappe pas a la limite (le pair n'est pas un proxy de confiance)", async () => {
    const { app } = buildAppHarness();
    let reached = 0;
    for (let i = 0; i < 100; i++) {
      const res = await post(app, "/auth/verify-code", { email: "v@example.test", code: guess(i) }, { "x-forwarded-for": `198.51.100.${i % 250}` });
      if (res.status !== 429) reached++;
    }
    expect(reached).toBeLessThanOrEqual(30);
  });

  it("request-code limite par IP : 10 adresses differentes passent, les suivantes sont refusees (429)", async () => {
    const { app } = buildAppHarness();
    const statuses: number[] = [];
    for (let i = 0; i < 25; i++) statuses.push((await post(app, "/auth/request-code", { email: `cible${i}@example.test` })).status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(10);
    expect(statuses.filter((s) => s === 429)).toHaveLength(15);
  });

  it("une autre IP n'est pas impactee (les compteurs sont par adresse)", async () => {
    let peer = "203.0.113.1";
    const limiter = createAuthRateLimiter({ resolveIp: createClientIpResolver([]), peer: () => peer });
    const { app } = buildAppHarness({ authRateLimiter: limiter });
    for (let i = 0; i < 12; i++) await post(app, "/auth/request-code", { email: `a${i}@example.test` });
    expect((await post(app, "/auth/request-code", { email: "z@example.test" })).status).toBe(429);
    peer = "203.0.113.2";
    expect((await post(app, "/auth/request-code", { email: "z@example.test" })).status).toBe(200);
  });

  it("aucune enumeration : meme reponse pour une adresse connue et inconnue, meme statut d'echec de verification", async () => {
    const { app, repos } = buildAppHarness();
    await repos.authRepo.createUser({ email: "connu@example.test", name: "C" });
    const a = await post(app, "/auth/request-code", { email: "connu@example.test" });
    const b = await post(app, "/auth/request-code", { email: "inconnu@example.test" });
    expect(a.status).toBe(b.status);
    expect(await a.json()).toEqual(await b.json());
    const va = await post(app, "/auth/verify-code", { email: "connu@example.test", code: "000000" });
    const vb = await post(app, "/auth/verify-code", { email: "inconnu@example.test", code: "000000" });
    expect(va.status).toBe(vb.status);
    expect(((await va.json()) as { error: string }).error).toBe(((await vb.json()) as { error: string }).error);
  });
});
