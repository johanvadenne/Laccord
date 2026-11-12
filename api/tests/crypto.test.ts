import { describe, expect, it } from "vitest";
import {
  generateInvitationToken,
  generateLinkToken,
  generateSixDigitCode,
  hashSecret,
  secretMatches,
} from "../src/lib/crypto";

const KEY = "test-server-key";

describe("hashSecret / secretMatches", () => {
  it("never returns the plain value as the hash", () => {
    const code = "123456";
    const hash = hashSecret(code, KEY);
    expect(hash).not.toBe(code);
    expect(hash).toMatch(/^[0-9a-f]{64}$/); // sha256 hex digest
  });

  it("matches the same value hashed with the same key", () => {
    const code = "482915";
    const hash = hashSecret(code, KEY);
    expect(secretMatches(code, hash, KEY)).toBe(true);
  });

  it("rejects a different value", () => {
    const hash = hashSecret("482915", KEY);
    expect(secretMatches("000000", hash, KEY)).toBe(false);
  });

  it("rejects the same value hashed with a different server key", () => {
    const hash = hashSecret("482915", KEY);
    expect(secretMatches("482915", hash, "other-key")).toBe(false);
  });
});

describe("generateSixDigitCode", () => {
  it("always produces exactly 6 digits", () => {
    for (let i = 0; i < 200; i++) {
      const code = generateSixDigitCode();
      expect(code).toMatch(/^[0-9]{6}$/);
    }
  });
});

describe("generateLinkToken / generateInvitationToken", () => {
  it("produces non-guessable, unique-looking url-safe tokens", () => {
    const a = generateLinkToken();
    const b = generateLinkToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(32);
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/);

    const inviteA = generateInvitationToken();
    expect(inviteA).toMatch(/^[A-Za-z0-9_-]+$/);
  });
});
