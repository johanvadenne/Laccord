import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { SESSION_ROTATE_AFTER_MS, createSessionService, LEGACY_COOKIE_GRACE_END, LEGACY_COOKIE_WINDOW_MS } from "../src/domain/sessionService";
import { createPrismaSessionRepo } from "../src/repositories/prismaSessionRepo";

/** Sessions sur Postgres reel (tranche 14) : empreintes seules, revocation, rotation concurrente, anciens cookies. */
const prisma = new PrismaClient();
const repo = createPrismaSessionRepo(prisma);
const service = createSessionService({ repo, serverKey: "cle-de-test-sessions-0000000000000001" });

afterAll(async () => {
  await prisma.$disconnect();
});

async function user() {
  return (await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, name: "S" } })).id;
}
const UA = "Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36";

describe("sessions (Postgres reel)", () => {
  it("AUCUN jeton en clair : seule une empreinte HMAC hexadecimale est stockee, et le jeton n'apparait dans aucune table", async () => {
    const userId = await user();
    const { token } = await service.create({ userId, userAgent: UA, now: new Date() });
    const row = await prisma.session.findFirstOrThrow({ where: { userId } });
    expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.tokenHash).not.toContain(token.slice(3));
    expect(row.device).toBe("Chrome sur Windows");
    const needle = token.slice(3, 25);
    const tables = await prisma.$queryRawUnsafe<Array<{ table_name: string }>>(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`);
    for (const { table_name } of tables) {
      const r = await prisma.$queryRawUnsafe<Array<{ n: number }>>(`SELECT count(*)::int AS n FROM "${table_name}" t WHERE t::text LIKE $1`, `%${needle}%`);
      expect(r[0]!.n, table_name).toBe(0);
    }
    await expect(prisma.$executeRawUnsafe(`UPDATE sessions SET "tokenHash" = 'en-clair' WHERE id = '${row.id}'`)).rejects.toThrow(/token_hash_format|check/i);
  });

  it("revocation immediate : le jeton est refuse a la requete suivante ; logout-all revoque tout", async () => {
    const userId = await user();
    const now = new Date();
    const a = await service.create({ userId, userAgent: UA, now });
    const b = await service.create({ userId, userAgent: UA, now });
    expect((await service.authenticate({ token: a.token, now })).ok).toBe(true);
    expect(await service.revoke({ sessionId: a.session.id, userId, now })).toBe(true);
    expect(await service.authenticate({ token: a.token, now })).toEqual({ ok: false, reason: "REVOKED" });
    expect(await service.revokeAll({ userId, now })).toBe(1);
    expect(await service.authenticate({ token: b.token, now })).toEqual({ ok: false, reason: "REVOKED" });
  });

  it("revocation PENDANT des requetes : chaque requete reussit ou est refusee proprement, et apres la revocation tout est refuse", async () => {
    const userId = await user();
    const now = new Date();
    const s = await service.create({ userId, userAgent: UA, now });
    const [results] = await Promise.all([
      Promise.all(Array.from({ length: 30 }, () => service.authenticate({ token: s.token, now }))),
      service.revoke({ sessionId: s.session.id, userId, now }),
    ]);
    expect(results.every((r) => r.ok || r.reason === "REVOKED")).toBe(true);
    expect((await service.authenticate({ token: s.token, now })).ok).toBe(false);
  });

  it("une personne ne peut pas revoquer la session d'une autre", async () => {
    const [a, b] = [await user(), await user()];
    const s = await service.create({ userId: a, userAgent: UA, now: new Date() });
    expect(await service.revoke({ sessionId: s.session.id, userId: b, now: new Date() })).toBe(false);
    expect((await service.authenticate({ token: s.token, now: new Date() })).ok).toBe(true);
  });

  it("rotation concurrente (50 requetes) : un seul gagnant, aucune requete refusee, ancien jeton valable pendant la grace seulement", async () => {
    const userId = await user();
    const t0 = new Date();
    const s = await service.create({ userId, userAgent: UA, now: t0 });
    const later = new Date(t0.getTime() + SESSION_ROTATE_AFTER_MS + 1000);
    const results = await Promise.all(Array.from({ length: 50 }, () => service.authenticate({ token: s.token, now: later })));
    expect(results.every((r) => r.ok)).toBe(true);
    const winners = results.flatMap((r) => (r.ok && r.value.newToken ? [r.value.newToken] : []));
    expect(winners).toHaveLength(1);
    expect((await service.authenticate({ token: winners[0]!, now: later })).ok).toBe(true);
    expect((await service.authenticate({ token: s.token, now: new Date(later.getTime() + 60_000) })).ok).toBe(true);
    // Reponse de rotation perdue : l'ancien jeton reste valable 24 h (un nouveau jeton est re-emis apres 10 min), puis est refuse.
    expect((await service.authenticate({ token: s.token, now: new Date(later.getTime() + 11 * 60_000) })).ok).toBe(true);
    expect((await service.authenticate({ token: s.token, now: new Date(later.getTime() + 25 * 3_600_000) })).ok).toBe(false);
  });

  it("lastSeenAt n'est ecrit qu'au plus toutes les 10 minutes (mise a jour bornee)", async () => {
    const userId = await user();
    const t0 = new Date();
    const s = await service.create({ userId, userAgent: UA, now: t0 });
    await service.authenticate({ token: s.token, now: new Date(t0.getTime() + 60_000) });
    expect((await prisma.session.findUniqueOrThrow({ where: { id: s.session.id } })).lastSeenAt.getTime()).toBe(t0.getTime());
    const t2 = new Date(t0.getTime() + 11 * 60_000);
    await service.authenticate({ token: s.token, now: t2 });
    expect((await prisma.session.findUniqueOrThrow({ where: { id: s.session.id } })).lastSeenAt.getTime()).toBe(t2.getTime());
  });

  it("anciens cookies : conversion unique par fenetre, atomique sous 20 requetes simultanees, refus apres 'deconnecter partout'", async () => {
    const userId = await user();
    const now = new Date("2026-10-26T10:00:00Z");
    const results = await Promise.all(Array.from({ length: 20 }, () => service.authenticateLegacy({ userId, userAgent: UA, now })));
    expect(results.every((r) => r.ok)).toBe(true);
    // Conversion IDEMPOTENTE : 20 requetes simultanees du MEME appareil = UNE seule session, un seul nouveau cookie.
    expect(await prisma.session.count({ where: { userId } })).toBe(1);
    expect(results.filter((r) => r.ok && r.value.newToken !== null)).toHaveLength(1);
    expect(new Set(results.map((r) => (r.ok ? r.value.sessionId : ""))).size).toBe(1);
    expect((await prisma.session.findFirstOrThrow({ where: { userId } })).origin).toBe("LEGACY");
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).legacyCookiesUntil?.getTime()).toBe(now.getTime() + LEGACY_COOKIE_WINDOW_MS);
    // 25 h apres la premiere conversion : plus accepte
    expect((await service.authenticateLegacy({ userId, userAgent: UA, now: new Date(now.getTime() + 25 * 3_600_000) })).ok).toBe(false);
    const other = await user();
    expect((await service.authenticateLegacy({ userId: other, userAgent: UA, now })).ok).toBe(true);
    await service.revokeAll({ userId: other, now });
    expect((await service.authenticateLegacy({ userId: other, userAgent: UA, now })).ok).toBe(false);
    expect((await service.authenticateLegacy({ userId: randomUUID(), userAgent: UA, now })).ok).toBe(false);
  });

  it("les sessions disparaissent avec l'utilisateur (cascade) et le menage retire les anciennes", async () => {
    const userId = await user();
    const now = new Date();
    const s = await service.create({ userId, userAgent: UA, now });
    await service.revoke({ sessionId: s.session.id, userId, now: new Date(now.getTime() - 40 * 86_400_000) });
    expect(await service.purgeStale(now)).toBeGreaterThanOrEqual(1);
    await service.create({ userId, userAgent: UA, now });
    await prisma.user.delete({ where: { id: userId } });
    expect(await prisma.session.count({ where: { userId } })).toBe(0);
  });
});

describe("anciens cookies : conversion idempotente et bornee (evaluation 001, majeur 5)", () => {
  const NOW = new Date("2026-10-26T10:00:00Z");

  it("8 requetes paralleles puis 38 de plus : une seule session, aucune eviction de la session d'un autre appareil", async () => {
    const userId = await user();
    const other = await service.create({ userId, userAgent: "Mozilla/5.0 (X11; Linux x86_64) Firefox/130.0", now: new Date(NOW.getTime() - 3_600_000) });
    const burst = await Promise.all(Array.from({ length: 8 }, () => service.authenticateLegacy({ userId, userAgent: UA, now: NOW })));
    expect(burst.every((r) => r.ok)).toBe(true);
    const more = await Promise.all(Array.from({ length: 38 }, () => service.authenticateLegacy({ userId, userAgent: UA, now: NOW })));
    expect(more.every((r) => r.ok && r.value.newToken === null)).toBe(true);
    expect(await prisma.session.count({ where: { userId, origin: "LEGACY" } })).toBe(1);
    expect(await prisma.session.count({ where: { userId } })).toBe(2);
    expect((await service.authenticate({ token: other.token, now: NOW })).ok).toBe(true); // l'autre appareil n'est pas evince
  });

  it("deux appareils differents convertissent chacun leur session (une par appareil)", async () => {
    const userId = await user();
    await service.authenticateLegacy({ userId, userAgent: UA, now: NOW });
    await service.authenticateLegacy({ userId, userAgent: "Mozilla/5.0 (X11; Linux x86_64) Firefox/130.0", now: NOW });
    expect(await prisma.session.count({ where: { userId, origin: "LEGACY" } })).toBe(2);
  });

  it("limite de creations de sessions par personne et par minute : au-dela, refus (connexion comme conversion)", async () => {
    const userId = await user();
    for (let i = 0; i < 10; i++) await service.create({ userId, userAgent: UA, now: NOW });
    await expect(service.create({ userId, userAgent: UA, now: NOW })).rejects.toThrow(/SESSION_RATE_LIMITED/);
    expect((await service.authenticateLegacy({ userId, userAgent: "Autre appareil Linux Firefox/1", now: NOW })).ok).toBe(false);
    // Une minute plus tard, c'est de nouveau possible.
    await expect(service.create({ userId, userAgent: UA, now: new Date(NOW.getTime() + 61_000) })).resolves.toBeDefined();
  });

  it("la session issue d'un ancien cookie dure 7 jours, SANS prolongation (non glissante)", async () => {
    const userId = await user();
    const r = await service.authenticateLegacy({ userId, userAgent: UA, now: NOW });
    expect(r.ok).toBe(true);
    const row = await prisma.session.findFirstOrThrow({ where: { userId } });
    expect(row.expiresAt.getTime() - NOW.getTime()).toBe(7 * 86_400_000);
    // Utilisee 3 jours plus tard (apres l'intervalle de mise a jour) : expiresAt ne bouge pas.
    const token = r.ok && r.value.newToken ? r.value.newToken : "";
    const later = new Date(NOW.getTime() + 3 * 86_400_000);
    expect((await service.authenticate({ token, now: later })).ok).toBe(true);
    const after = await prisma.session.findUniqueOrThrow({ where: { id: row.id } });
    expect(after.expiresAt.getTime()).toBe(row.expiresAt.getTime());
    expect(after.lastSeenAt.getTime()).toBe(later.getTime());
  });

  it("la grace demarre au DEPLOIEMENT (reglage pose par la migration) et finit 7 jours apres au plus tard", async () => {
    const setting = await prisma.appSetting.findUniqueOrThrow({ where: { key: "legacy_cookie_grace_start" } });
    expect(Math.abs(setting.value.getTime() - Date.now())).toBeLessThan(30 * 86_400_000);
    const userId = await user();
    const afterGrace = new Date(setting.value.getTime() + 8 * 86_400_000);
    expect((await service.authenticateLegacy({ userId, userAgent: UA, now: afterGrace })).ok).toBe(false);
    // La fin de grace est le plus petit de LEGACY_COOKIE_GRACE_END (date fixe) et debut + 7 jours : l'instant « dans la grace » ne doit
    // pas dependre de la date du jour. Une fois la date fixe depassee par le debut du reglage, il n'y a plus d'instant « dans la grace » a tester.
    const hardEnd = LEGACY_COOKIE_GRACE_END.getTime();
    const insideGrace = Math.min(setting.value.getTime() + 6 * 86_400_000, hardEnd - 1000);
    if (insideGrace > setting.value.getTime()) {
      expect((await service.authenticateLegacy({ userId, userAgent: UA, now: new Date(insideGrace) })).ok).toBe(true);
    }
  });

  it("aucune ecriture sur users aux conversions suivantes (la fenetre est posee une seule fois)", async () => {
    const userId = await user();
    await service.authenticateLegacy({ userId, userAgent: UA, now: NOW });
    const before = (await prisma.$queryRawUnsafe<Array<{ x: string }>>(`SELECT xmin::text AS x FROM users WHERE id = '${userId}'`))[0]!.x;
    await Promise.all(Array.from({ length: 10 }, () => service.authenticateLegacy({ userId, userAgent: UA, now: NOW })));
    const after = (await prisma.$queryRawUnsafe<Array<{ x: string }>>(`SELECT xmin::text AS x FROM users WHERE id = '${userId}'`))[0]!.x;
    expect(after).toBe(before);
  });

  it("session creee avec l'ancienne empreinte (sans prefixe de domaine) : reconnue puis migree", async () => {
    const userId = await user();
    const { token, session } = await service.create({ userId, userAgent: UA, now: NOW });
    const { hashSecret } = await import("../src/lib/crypto");
    await prisma.session.update({ where: { id: session.id }, data: { tokenHash: hashSecret(token, "cle-de-test-sessions-0000000000000001") } });
    expect((await service.authenticate({ token, now: NOW })).ok).toBe(true);
    expect((await prisma.session.findUniqueOrThrow({ where: { id: session.id } })).tokenHash).not.toBe(hashSecret(token, "cle-de-test-sessions-0000000000000001"));
    expect((await service.authenticate({ token, now: NOW })).ok).toBe(true);
  });

  it("purge par lots : supprime les sessions anciennes sans toucher aux actives", async () => {
    const userId = await user();
    const live = await service.create({ userId, userAgent: UA, now: new Date() });
    for (let i = 0; i < 3; i++) {
      const old = await service.create({ userId, userAgent: UA, now: new Date(Date.now() - (60 + i) * 86_400_000 + i * 120_000) });
      await service.revoke({ sessionId: old.session.id, userId, now: new Date(Date.now() - 50 * 86_400_000) });
    }
    expect(await service.purgeStale(new Date())).toBeGreaterThanOrEqual(3);
    expect((await service.authenticate({ token: live.token, now: new Date() })).ok).toBe(true);
  });
});

describe("jetons : migration d'empreinte atomique et re-emission sans invalider l'autre onglet (evaluation 002)", () => {
  const NOWX = new Date("2026-10-26T10:00:00Z");

  it("120 requetes paralleles sur une session a l'ancienne empreinte : AUCUN 401 transitoire, une seule migration", async () => {
    const userId = await user();
    const { token, session } = await service.create({ userId, userAgent: UA, now: NOWX });
    const { hashSecret } = await import("../src/lib/crypto");
    await prisma.session.update({ where: { id: session.id }, data: { tokenHash: hashSecret(token, "cle-de-test-sessions-0000000000000001") } });
    const results = await Promise.all(Array.from({ length: 120 }, () => service.authenticate({ token, now: NOWX })));
    expect(results.filter((r) => !r.ok)).toHaveLength(0);
    expect((await prisma.session.findUniqueOrThrow({ where: { id: session.id } })).tokenHash).not.toBe(hashSecret(token, "cle-de-test-sessions-0000000000000001"));
  });

  it("deux onglets : la re-emission a partir de l'ancien jeton NE deconnecte PAS l'onglet qui a recu le jeton courant", async () => {
    const userId = await user();
    const first = await service.create({ userId, userAgent: UA, now: NOWX }); // jeton T0 (onglet A, reponse de rotation perdue)
    const t1 = new Date(NOWX.getTime() + 25 * 3_600_000 - 12 * 3_600_000); // > 24 h ? non : on tourne au bon moment ci-dessous
    void t1;
    const rotateAt = new Date(NOWX.getTime() + 25 * 3_600_000);
    const rotated = await service.authenticate({ token: first.token, now: rotateAt }); // rotation -> T1, l'onglet B le recoit
    const tokenB = rotated.ok && rotated.value.newToken ? rotated.value.newToken : "";
    expect(tokenB).not.toBe("");
    // L'onglet A (qui a manque T1) presente T0 plus de 10 min apres : il recoit T2.
    const reissueAt = new Date(rotateAt.getTime() + 30 * 60_000);
    const reissued = await service.authenticate({ token: first.token, now: reissueAt });
    const tokenA = reissued.ok && reissued.value.newToken ? reissued.value.newToken : "";
    expect(tokenA).not.toBe("");
    // Les TROIS jetons restent valables : T1 (onglet B), T2 (onglet A) et T0 (requetes en vol).
    for (const t of [first.token, tokenB, tokenA]) expect((await service.authenticate({ token: t, now: reissueAt })).ok, t.slice(0, 6)).toBe(true);
    // Au-dela de 24 h sans nouvelle rotation, les anciens jetons s'eteignent, le courant reste.
    const later = new Date(reissueAt.getTime() + 23 * 3_600_000);
    expect((await service.authenticate({ token: tokenA, now: later })).ok).toBe(true);
  });
});
