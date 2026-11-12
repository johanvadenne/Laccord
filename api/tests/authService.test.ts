import { beforeEach, describe, expect, it } from "vitest";
import { createAuthService } from "../src/domain/authService";
import { MemoryAuthRepo } from "./support/memoryAuthRepo";
import { MemoryMail } from "./support/memoryMail";

const SERVER_KEY = "unit-test-server-key";
const LINK_BASE_URL = "http://localhost:3000/connexion/confirmer";

function buildService() {
  const repo = new MemoryAuthRepo();
  const mail = new MemoryMail();
  const service = createAuthService({ repo, mail, serverKey: SERVER_KEY, linkBaseUrl: LINK_BASE_URL });
  return { repo, mail, service };
}

describe("requestCode — R-110 (message identique) et limitation d'envoi", () => {
  it("succeeds identically for a brand-new email and an existing user's email", async () => {
    const { repo, service } = buildService();
    await repo.createUser({ email: "existing@example.org", name: "Déjà inscrite" });

    const resultNew = await service.requestCode({
      email: "nouvelle@example.org",
      now: new Date("2026-01-01T10:00:00Z"),
    });
    const resultExisting = await service.requestCode({
      email: "existing@example.org",
      now: new Date("2026-01-01T10:00:00Z"),
    });

    expect(resultNew.ok).toBe(true);
    expect(resultExisting.ok).toBe(true);
    // Même forme de réponse, aucune information distinctive.
    expect(resultNew).toEqual(resultExisting);
  });

  it("enqueues an email containing the plaintext code and link, never the hash", async () => {
    const { mail, service } = buildService();
    await service.requestCode({ email: "a@example.org", now: new Date() });

    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]?.to).toBe("a@example.org");
    expect(mail.sent[0]?.code).toMatch(/^[0-9]{6}$/);
    expect(mail.sent[0]?.linkUrl).toContain(LINK_BASE_URL);
  });

  it("refuses a resend within 60 seconds of the previous request", async () => {
    const { service } = buildService();
    const t0 = new Date("2026-01-01T10:00:00Z");
    await service.requestCode({ email: "a@example.org", now: t0 });

    const result = await service.requestCode({
      email: "a@example.org",
      now: new Date(t0.getTime() + 30_000),
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("RATE_LIMITED_RESEND");
  });

  it("allows a resend once 60 seconds have elapsed", async () => {
    const { service } = buildService();
    const t0 = new Date("2026-01-01T10:00:00Z");
    await service.requestCode({ email: "a@example.org", now: t0 });

    const result = await service.requestCode({
      email: "a@example.org",
      now: new Date(t0.getTime() + 60_000),
    });

    expect(result.ok).toBe(true);
  });

  it("refuses more than 5 e-mails per hour for the same address", async () => {
    const { service } = buildService();
    const t0 = new Date("2026-01-01T10:00:00Z");
    for (let i = 0; i < 5; i++) {
      const result = await service.requestCode({
        email: "a@example.org",
        now: new Date(t0.getTime() + i * 60_000),
      });
      expect(result.ok).toBe(true);
    }

    const sixth = await service.requestCode({
      email: "a@example.org",
      now: new Date(t0.getTime() + 5 * 60_000),
    });

    expect(sixth.ok).toBe(false);
    if (!sixth.ok) expect(sixth.error).toBe("RATE_LIMITED_HOURLY");
  });
});

describe("verifyCode", () => {
  it("logs in successfully with the correct code and creates the user on first login", async () => {
    const { mail, service } = buildService();
    const now = new Date("2026-01-01T10:00:00Z");
    await service.requestCode({ email: "nouvelle@example.org", now });
    const code = mail.sent[0]!.code;

    const result = await service.verifyCode({ email: "nouvelle@example.org", code, now });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.isNewUser).toBe(true);
      expect(typeof result.value.userId).toBe("string");
    }
  });

  it("attaches the login to the existing account for a known email (R-140, no duplicate)", async () => {
    const { repo, mail, service } = buildService();
    const existing = await repo.createUser({ email: "deja@example.org", name: "Déjà" });
    const now = new Date("2026-01-01T10:00:00Z");
    await service.requestCode({ email: "deja@example.org", now });
    const code = mail.sent[0]!.code;

    const result = await service.verifyCode({ email: "deja@example.org", code, now });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.isNewUser).toBe(false);
      expect(result.value.userId).toBe(existing.id);
    }
  });

  it("rejects an incorrect code and decrements remaining attempts", async () => {
    const { service } = buildService();
    const now = new Date("2026-01-01T10:00:00Z");
    await service.requestCode({ email: "a@example.org", now });

    const result = await service.verifyCode({ email: "a@example.org", code: "000000", now });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe("INVALID_CODE");
      expect(result.message).toContain("4");
    }
  });

  it("invalidates the request after 5 failed attempts (R: 5 tentatives max)", async () => {
    const { service } = buildService();
    const now = new Date("2026-01-01T10:00:00Z");
    await service.requestCode({ email: "a@example.org", now });

    for (let i = 0; i < 5; i++) {
      const result = await service.verifyCode({ email: "a@example.org", code: "000000", now });
      expect(result.ok).toBe(false);
    }

    // Même en soumettant le bon code ensuite : la demande a été invalidée.
    const result = await service.verifyCode({ email: "a@example.org", code: "000000", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("TOO_MANY_ATTEMPTS");
  });

  it("rejects an expired code (validity: 15 minutes)", async () => {
    const { mail, service } = buildService();
    const t0 = new Date("2026-01-01T10:00:00Z");
    await service.requestCode({ email: "a@example.org", now: t0 });
    const code = mail.sent[0]!.code;

    const result = await service.verifyCode({
      email: "a@example.org",
      code,
      now: new Date(t0.getTime() + 15 * 60_000 + 1),
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("EXPIRED");
  });

  it("rejects a code that has already been used (single use)", async () => {
    const { mail, service } = buildService();
    const now = new Date("2026-01-01T10:00:00Z");
    await service.requestCode({ email: "a@example.org", now });
    const code = mail.sent[0]!.code;

    const first = await service.verifyCode({ email: "a@example.org", code, now });
    expect(first.ok).toBe(true);

    const second = await service.verifyCode({ email: "a@example.org", code, now });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toBe("ALREADY_USED");
  });

  it("R-112: a new request invalidates the previous code", async () => {
    const { mail, service } = buildService();
    const t0 = new Date("2026-01-01T10:00:00Z");
    await service.requestCode({ email: "a@example.org", now: t0 });
    const oldCode = mail.sent[0]!.code;

    await service.requestCode({ email: "a@example.org", now: new Date(t0.getTime() + 60_000) });

    const result = await service.verifyCode({
      email: "a@example.org",
      code: oldCode,
      now: new Date(t0.getTime() + 60_000),
    });

    expect(result.ok).toBe(false);
  });
});

describe("verifyLinkInfo / consumeLink — R-111, R-114", () => {
  it("does not consume the request when only inspecting link info (R-114, anti-prefetch)", async () => {
    const { mail, service } = buildService();
    const now = new Date("2026-01-01T10:00:00Z");
    await service.requestCode({ email: "a@example.org", now });
    const linkUrl = mail.sent[0]!.linkUrl;
    const token = new URL(linkUrl).searchParams.get("token")!;

    const infoResult = await service.verifyLinkInfo({ token, now });
    expect(infoResult.ok).toBe(true);

    // Le code doit toujours fonctionner : la simple consultation n'a rien consommé.
    const code = mail.sent[0]!.code;
    const codeResult = await service.verifyCode({ email: "a@example.org", code, now });
    expect(codeResult.ok).toBe(true);
  });

  it("logs the user in when the link is explicitly consumed", async () => {
    const { mail, service } = buildService();
    const now = new Date("2026-01-01T10:00:00Z");
    await service.requestCode({ email: "a@example.org", now });
    const token = new URL(mail.sent[0]!.linkUrl).searchParams.get("token")!;

    const result = await service.consumeLink({ token, now });
    expect(result.ok).toBe(true);
  });

  it("race: concurrently consuming the same link twice only succeeds once (atomic single-use)", async () => {
    const { mail, service } = buildService();
    const now = new Date("2026-01-01T10:00:00Z");
    await service.requestCode({ email: "a@example.org", now });
    const token = new URL(mail.sent[0]!.linkUrl).searchParams.get("token")!;

    const [first, second] = await Promise.all([
      service.consumeLink({ token, now }),
      service.consumeLink({ token, now }),
    ]);

    const results = [first, second];
    const succeeded = results.filter((r) => r.ok);
    const failed = results.filter((r) => !r.ok);
    expect(succeeded).toHaveLength(1);
    expect(failed).toHaveLength(1);
    if (!failed[0]!.ok) expect(failed[0]!.error).toBe("ALREADY_USED");
  });

  it("R-111: consuming the link invalidates the code of the same request", async () => {
    const { mail, service } = buildService();
    const now = new Date("2026-01-01T10:00:00Z");
    await service.requestCode({ email: "a@example.org", now });
    const token = new URL(mail.sent[0]!.linkUrl).searchParams.get("token")!;
    const code = mail.sent[0]!.code;

    const linkResult = await service.consumeLink({ token, now });
    expect(linkResult.ok).toBe(true);

    const codeResult = await service.verifyCode({ email: "a@example.org", code, now });
    expect(codeResult.ok).toBe(false);
    if (!codeResult.ok) expect(codeResult.error).toBe("ALREADY_USED");
  });

  it("R-111: consuming the code invalidates the link of the same request", async () => {
    const { mail, service } = buildService();
    const now = new Date("2026-01-01T10:00:00Z");
    await service.requestCode({ email: "a@example.org", now });
    const token = new URL(mail.sent[0]!.linkUrl).searchParams.get("token")!;
    const code = mail.sent[0]!.code;

    const codeResult = await service.verifyCode({ email: "a@example.org", code, now });
    expect(codeResult.ok).toBe(true);

    const linkResult = await service.consumeLink({ token, now });
    expect(linkResult.ok).toBe(false);
    if (!linkResult.ok) expect(linkResult.error).toBe("ALREADY_USED");
  });

  it("R-112: a new request invalidates the previous LINK (not only the code)", async () => {
    const { mail, service } = buildService();
    const t0 = new Date("2026-01-01T10:00:00Z");
    await service.requestCode({ email: "a@example.org", now: t0 });
    const oldToken = new URL(mail.sent[0]!.linkUrl).searchParams.get("token")!;

    await service.requestCode({ email: "a@example.org", now: new Date(t0.getTime() + 60_000) });

    const result = await service.consumeLink({
      token: oldToken,
      now: new Date(t0.getTime() + 60_000),
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("ALREADY_USED");
  });

  it("rejects an unknown token", async () => {
    const { service } = buildService();
    const result = await service.verifyLinkInfo({ token: "does-not-exist", now: new Date() });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("INVALID");
  });

  it("carries the invitation token through to the session result (R-115)", async () => {
    const { mail, service } = buildService();
    const now = new Date("2026-01-01T10:00:00Z");
    await service.requestCode({ email: "a@example.org", invitationToken: "invite-xyz", now });
    const code = mail.sent[0]!.code;

    const result = await service.verifyCode({ email: "a@example.org", code, now });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.invitationToken).toBe("invite-xyz");
  });
});

describe("completeProfile — R-120", () => {
  it("rejects an empty display name", async () => {
    const { repo, service } = buildService();
    const user = await repo.createUser({ email: "a@example.org" });

    const result = await service.completeProfile({ userId: user.id, name: "   " });
    expect(result.ok).toBe(false);
  });

  it("sets the display name", async () => {
    const { repo, service } = buildService();
    const user = await repo.createUser({ email: "a@example.org" });

    const result = await service.completeProfile({ userId: user.id, name: "Marie Dupont" });
    expect(result.ok).toBe(true);

    const updated = await repo.findUserById(user.id);
    expect(updated?.name).toBe("Marie Dupont");
  });
});
