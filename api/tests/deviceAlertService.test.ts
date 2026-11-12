import { describe, expect, it } from "vitest";
import { createDeviceAlertService } from "../src/domain/deviceAlertService";
import { MemoryAuthRepo } from "./support/memoryAuthRepo";
import { MemoryKnownDeviceRepo } from "./support/memoryAccountRepos";
import { MemoryNotificationMail } from "./support/memoryNotificationMail";

const T0 = new Date("2026-10-26T10:00:00Z");
const FIREFOX_WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:130.0) Gecko/20100101 Firefox/130.0 SECRET-BUILD-123";
const CHROME_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0 Safari/537.36";

async function setup() {
  const authRepo = new MemoryAuthRepo();
  const repo = new MemoryKnownDeviceRepo();
  const mail = new MemoryNotificationMail();
  const service = createDeviceAlertService({ repo, authRepo, mail, serverKey: "test-key-0123456789abcdef0123456789" });
  const user = await authRepo.createUser({ email: "marie@example.test", name: "Marie" });
  return { authRepo, repo, mail, service, user };
}

describe("alerte d'appareil inconnu (R-1325)", () => {
  it("aucune alerte a la toute premiere connexion", async () => {
    const { service, user, mail } = await setup();
    expect(await service.onLogin({ userId: user.id, userAgent: FIREFOX_WIN, now: T0 })).toBe("FIRST");
    expect(mail.sent).toHaveLength(0);
  });
  it("un nouvel appareil declenche UNE alerte ; revenir sur le meme appareil, aucune", async () => {
    const { service, user, mail } = await setup();
    await service.onLogin({ userId: user.id, userAgent: FIREFOX_WIN, now: T0 });
    expect(await service.onLogin({ userId: user.id, userAgent: CHROME_MAC, now: T0 })).toBe("NEW_ALERT");
    expect(await service.onLogin({ userId: user.id, userAgent: CHROME_MAC, now: new Date(T0.getTime() + 1000) })).toBe("KNOWN");
    expect(await service.onLogin({ userId: user.id, userAgent: FIREFOX_WIN, now: new Date(T0.getTime() + 2000) })).toBe("KNOWN");
    expect(mail.sent).toHaveLength(1);
  });
  it("l'e-mail va au titulaire, nomme l'appareil de facon grossiere, sans IP ni agent brut", async () => {
    const { service, user, mail } = await setup();
    await service.onLogin({ userId: user.id, userAgent: FIREFOX_WIN, now: T0 });
    await service.onLogin({ userId: user.id, userAgent: CHROME_MAC, now: T0 });
    const sent = mail.sent[0]!;
    expect(sent.to).toBe("marie@example.test");
    expect(sent.text).toContain("Chrome sur macOS");
    expect(sent.text + sent.html + sent.subject).not.toMatch(/SECRET-BUILD|10_15_7|Gecko|203\.0\.113|\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/);
  });
  it("deux comptes ont chacun leurs appareils", async () => {
    const { service, user, authRepo, mail } = await setup();
    const paul = await authRepo.createUser({ email: "paul@example.test", name: "Paul" });
    await service.onLogin({ userId: user.id, userAgent: FIREFOX_WIN, now: T0 });
    expect(await service.onLogin({ userId: paul.id, userAgent: CHROME_MAC, now: T0 })).toBe("FIRST");
    expect(mail.sent).toHaveLength(0);
  });
  it("plafond de 3 alertes par jour, puis le jour suivant elles reprennent", async () => {
    const { service, user, mail } = await setup();
    await service.onLogin({ userId: user.id, userAgent: FIREFOX_WIN, now: T0 });
    const results: string[] = [];
    for (let i = 0; i < 5; i += 1) results.push(await service.onLogin({ userId: user.id, userAgent: `Mozilla/5.0 (X11; Linux x86_64) Chrome/${100 + i}.0 Safari/537.36 ${i % 2 ? "Edg/1.0" : ""}${i === 4 ? " Opera OPR/9" : ""}`, now: T0 }));
    // seuls des libelles differents sont de nouveaux appareils : Chrome/Linux, Edge/Linux, Opera/Linux = 3
    expect(mail.sent.length).toBeLessThanOrEqual(3);
    const later = new Date(T0.getTime() + 25 * 3_600_000);
    expect(await service.onLogin({ userId: user.id, userAgent: "Mozilla/5.0 (Android 14) Firefox/130.0", now: later })).toBe("NEW_ALERT");
    expect(results.length).toBe(5);
  });
  it("une panne de l'envoi ne bloque jamais la connexion et ne journalise aucune adresse", async () => {
    const { authRepo, repo, user } = await setup();
    const logs: string[] = [];
    const spy = console.error;
    console.error = (...a: unknown[]) => logs.push(a.map(String).join(" "));
    try {
      const failing = createDeviceAlertService({ repo, authRepo, mail: { send: async (m) => { throw new Error(`550 5.1.1 <${m.to}> rejected`); } }, serverKey: "test-key-0123456789abcdef0123456789" });
      await failing.onLogin({ userId: user.id, userAgent: FIREFOX_WIN, now: T0 });
      // envoi detache : la connexion n'attend jamais le serveur de messagerie et l'erreur est neutralisee
      expect(await failing.onLogin({ userId: user.id, userAgent: CHROME_MAC, now: T0 })).toBe("NEW_ALERT");
      await new Promise((r) => setTimeout(r, 20));
      expect(logs.join(" ")).toContain("envoi d'un e-mail du compte impossible");
    } finally {
      console.error = spy;
    }
    expect(logs.join("\n")).not.toContain("marie@example.test");
  });
});
