import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createAuthService } from "../src/domain/authService";
import { MAX_CODE_ATTEMPTS, MAX_FAILED_ATTEMPTS_PER_EMAIL } from "../src/domain/rateLimit";
import * as crypto from "../src/lib/crypto";
import { createPrismaAuthRepo } from "../src/repositories/prismaAuthRepo";
import { MemoryMail } from "./support/memoryMail";

/** Force brute en PARALLELE sur Postgres reel (evaluation 001, bloquant 2) : l'essai est RESERVE atomiquement avant d'etre compare. */
const prisma = new PrismaClient();
afterAll(async () => {
  await prisma.$disconnect();
});

const T0 = new Date();
function build() {
  const mail = new MemoryMail();
  const service = createAuthService({ repo: createPrismaAuthRepo(prisma), mail, serverKey: "cle-force-brute-parallele", linkBaseUrl: "http://localhost/c" });
  return { mail, service };
}

describe("budget d'essais atomique (Postgres reel)", () => {
  it("30 essais PARALLELES dont le bon code : au plus 5 comparaisons reelles, le bon code n'est jamais accepte au-dela du budget", async () => {
    const { mail, service } = build();
    const email = `${randomUUID()}@example.test`;
    await service.requestCode({ email, now: T0 });
    const real = mail.sent[0]!.code;
    const wrong = (i: number) => (String(i).padStart(6, "0") === real ? "999999" : String(i).padStart(6, "0"));
    // Le bon code est place EN DERNIER : 29 mauvais essais le precedent. Il ne doit pas passer.
    const spy = vi.spyOn(crypto, "secretMatches");
    const results = await Promise.all([...Array.from({ length: 29 }, (_, i) => service.verifyCode({ email, code: wrong(i), now: T0 })), service.verifyCode({ email, code: real, now: T0 })]);
    const compared = spy.mock.calls.length;
    spy.mockRestore();
    expect(compared).toBeLessThanOrEqual(MAX_CODE_ATTEMPTS);
    const row = await prisma.authRequest.findFirstOrThrow({ where: { email } });
    expect(row.attempts).toBeLessThanOrEqual(MAX_CODE_ATTEMPTS);
    const accepted = results.filter((r) => r.ok).length;
    // Si le bon code figure parmi les 5 essais reserves il peut passer UNE fois ; jamais plus.
    expect(accepted).toBeLessThanOrEqual(1);
    expect(results.filter((r) => !r.ok && r.error === "TOO_MANY_ATTEMPTS").length).toBeGreaterThanOrEqual(25 - (accepted ? 1 : 0));
  });

  it("1500 essais paralleles (50 adresses x 30) : au plus MAX_CODE_ATTEMPTS comparaisons par demande, jamais plus", async () => {
    const { mail, service } = build();
    const emails = Array.from({ length: 50 }, () => `${randomUUID()}@example.test`);
    for (const e of emails) await service.requestCode({ email: e, now: T0 });
    const real = new Map(emails.map((e) => [e, mail.sent.find((m) => m.to === e)!.code]));
    const spy = vi.spyOn(crypto, "secretMatches");
    await Promise.all(emails.flatMap((e) => Array.from({ length: 30 }, (_, i) => service.verifyCode({ email: e, code: String(i).padStart(6, "0") === real.get(e) ? "999999" : String(i).padStart(6, "0"), now: T0 }))));
    const compared = spy.mock.calls.length;
    spy.mockRestore();
    expect(compared).toBeLessThanOrEqual(emails.length * MAX_CODE_ATTEMPTS);
    const rows = await prisma.authRequest.findMany({ where: { email: { in: emails } }, select: { attempts: true } });
    expect(Math.max(...rows.map((r) => r.attempts))).toBeLessThanOrEqual(MAX_CODE_ATTEMPTS);
  });

  it("budget par adresse et par heure atomique : demandes successives + essais paralleles, jamais plus de 10 comparaisons", async () => {
    const { mail, service } = build();
    const email = `${randomUUID()}@example.test`;
    const spy = vi.spyOn(crypto, "secretMatches");
    for (let r = 0; r < 3; r++) {
      const now = new Date(T0.getTime() + r * 61_000);
      await service.requestCode({ email, now });
      const real = mail.sent[mail.sent.length - 1]!.code;
      await Promise.all(Array.from({ length: 20 }, (_, i) => service.verifyCode({ email, code: String(i).padStart(6, "0") === real ? "999999" : String(i).padStart(6, "0"), now })));
    }
    const compared = spy.mock.calls.length;
    spy.mockRestore();
    expect(compared).toBeLessThanOrEqual(MAX_FAILED_ATTEMPTS_PER_EMAIL);
  });

  it("sequentiel inchange : 4 echecs puis le bon code passe", async () => {
    const { mail, service } = build();
    const email = `${randomUUID()}@example.test`;
    await service.requestCode({ email, now: T0 });
    const real = mail.sent[0]!.code;
    for (let i = 0; i < 4; i++) {
      const r = await service.verifyCode({ email, code: i === 0 && real === "000000" ? "000001" : "000000", now: T0 });
      expect(!r.ok && r.error).toBe(real === "000000" ? "INVALID_CODE" : "INVALID_CODE");
    }
    expect((await service.verifyCode({ email, code: real, now: T0 })).ok).toBe(true);
  });
});
