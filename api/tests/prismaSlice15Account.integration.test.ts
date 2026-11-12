import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { createDeviceAlertService } from "../src/domain/deviceAlertService";
import { createEmailChangeService } from "../src/domain/emailChangeService";
import { createPrismaAccountDeps } from "./support/prismaAccountDeps";
import { MemoryNotificationMail } from "./support/memoryNotificationMail";

const prisma = new PrismaClient();
afterAll(async () => {
  await prisma.$disconnect();
});
const KEY = "test-key-0123456789abcdef0123456789";

async function newUser(tag: string) {
  return prisma.user.create({ data: { email: `${tag}-${randomUUID()}@example.test`, name: "U" } });
}

describe("changement d'adresse sur Postgres reel", () => {
  it("bascule, ancienne adresse prevenue, sessions conservees, code hache", async () => {
    const { authRepo, emailRepo } = createPrismaAccountDeps(prisma);
    const mail = new MemoryNotificationMail();
    const service = createEmailChangeService({ repo: emailRepo, authRepo, mail, serverKey: KEY });
    const u = await newUser("a");
    const session = await prisma.session.create({ data: { userId: u.id, tokenHash: randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, ""), device: "Test", createdAt: new Date(), lastSeenAt: new Date(), rotatedAt: new Date(), expiresAt: new Date(Date.now() + 1e9) } });
    const now = new Date();
    const target = `nouvelle-${randomUUID()}@example.test`;
    expect((await service.request({ userId: u.id, newEmail: target, now })).ok).toBe(true);
    const code = /confirmer : (\d{6})/.exec(mail.sent[0]!.text)![1]!;
    const stored = await prisma.emailChangeRequest.findFirstOrThrow({ where: { userId: u.id } });
    expect(stored.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(stored)).not.toContain(code);
    const oldEmail = u.email;
    expect((await service.confirm({ userId: u.id, code, now })).ok).toBe(true);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).email).toBe(target);
    expect(mail.sent.at(-1)?.to).toBe(oldEmail);
    expect((await prisma.session.findUniqueOrThrow({ where: { id: session.id } })).revokedAt).toBeNull();
  });

  it("deux confirmations simultanees du bon code : une seule bascule ; 30 essais faux en parallele : 5 comptes au plus", async () => {
    const { authRepo, emailRepo } = createPrismaAccountDeps(prisma);
    const mail = new MemoryNotificationMail();
    const service = createEmailChangeService({ repo: emailRepo, authRepo, mail, serverKey: KEY });
    const u = await newUser("b");
    const now = new Date();
    await service.request({ userId: u.id, newEmail: `b-${randomUUID()}@example.test`, now });
    const code = /confirmer : (\d{6})/.exec(mail.sent[0]!.text)![1]!;
    const results = await Promise.all([service.confirm({ userId: u.id, code, now }), service.confirm({ userId: u.id, code, now })]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);

    const v = await newUser("c");
    await service.request({ userId: v.id, newEmail: `c-${randomUUID()}@example.test`, now });
    const real = /confirmer : (\d{6})/.exec(mail.sent.at(-1)!.text)![1];
    const wrong = real === "000000" ? "111111" : "000000";
    await Promise.all(Array.from({ length: 30 }, () => service.confirm({ userId: v.id, code: wrong, now })));
    expect((await prisma.emailChangeRequest.findFirstOrThrow({ where: { userId: v.id } })).attempts).toBe(5);
  });

  it("adresse deja prise : meme reponse, aucun envoi ; course sur l'unicite : refus propre", async () => {
    const { authRepo, emailRepo } = createPrismaAccountDeps(prisma);
    const mail = new MemoryNotificationMail();
    const service = createEmailChangeService({ repo: emailRepo, authRepo, mail, serverKey: KEY });
    const u = await newUser("d");
    const other = await newUser("e");
    const now = new Date();
    expect((await service.request({ userId: u.id, newEmail: other.email, now })).ok).toBe(true);
    expect(mail.sent).toHaveLength(0);
    const target = `course-${randomUUID()}@example.test`;
    await service.request({ userId: u.id, newEmail: target, now: new Date(now.getTime() + 120_000) });
    const code = /confirmer : (\d{6})/.exec(mail.sent[0]!.text)![1]!;
    await prisma.user.create({ data: { email: target, name: "Intrus" } });
    const r = await service.confirm({ userId: u.id, code, now: new Date(now.getTime() + 130_000) });
    expect(r.ok).toBe(false);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).email).toBe(u.email);
  });

  it("les demandes expirees sont purgees", async () => {
    const { authRepo, emailRepo } = createPrismaAccountDeps(prisma);
    const service = createEmailChangeService({ repo: emailRepo, authRepo, mail: new MemoryNotificationMail(), serverKey: KEY });
    const u = await newUser("f");
    const old = new Date(Date.now() - 3 * 86_400_000);
    await prisma.emailChangeRequest.create({ data: { userId: u.id, newEmail: "x@example.test", codeHash: "0".repeat(64), expiresAt: old, createdAt: old } });
    expect(await service.purgeExpired(new Date())).toBeGreaterThanOrEqual(1);
    expect(await prisma.emailChangeRequest.count({ where: { userId: u.id } })).toBe(0);
  });
});

describe("appareils connus sur Postgres reel", () => {
  it("premiere connexion sans alerte, nouvel appareil = une alerte meme en parallele, plafond journalier", async () => {
    const { authRepo, deviceRepo } = createPrismaAccountDeps(prisma);
    const mail = new MemoryNotificationMail();
    const service = createDeviceAlertService({ repo: deviceRepo, authRepo, mail, serverKey: KEY });
    const u = await newUser("g");
    const now = new Date();
    expect(await service.onLogin({ userId: u.id, userAgent: "Mozilla/5.0 (Windows NT 10.0) Firefox/130.0", now })).toBe("FIRST");
    const chrome = "Mozilla/5.0 (Macintosh; Intel Mac OS X) Chrome/120.0 Safari/537.36";
    const outcomes = await Promise.all(Array.from({ length: 10 }, () => service.onLogin({ userId: u.id, userAgent: chrome, now })));
    expect(outcomes.filter((o) => o === "NEW_ALERT")).toHaveLength(1);
    expect(mail.sent).toHaveLength(1);
    for (const ua of ["Mozilla/5.0 (X11; Linux) Firefox/1", "Mozilla/5.0 (Android 14) Chrome/1 Safari/1", "Mozilla/5.0 (iPhone) Safari/1", "Mozilla/5.0 (Windows) Edg/1"]) await service.onLogin({ userId: u.id, userAgent: ua, now });
    expect(mail.sent.length).toBe(3);
    const rows = await prisma.knownDevice.findMany({ where: { userId: u.id } });
    expect(JSON.stringify(rows)).not.toMatch(/Mozilla|\d+\.\d+\.\d+\.\d+/);
  });
});
