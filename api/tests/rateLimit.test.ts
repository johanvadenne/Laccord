import { describe, expect, it } from "vitest";
import {
  AUTH_REQUEST_TTL_MS,
  MAX_CODE_ATTEMPTS,
  MAX_EMAILS_PER_HOUR,
  RESEND_DELAY_MS,
  canResendNow,
  computeExpiry,
  hasAttemptsRemaining,
  isExpired,
  isUnderHourlyEmailCap,
  remainingAttempts,
  secondsUntilResend,
} from "../src/domain/rateLimit";

describe("canResendNow (délai de 60s avant renvoi)", () => {
  it("allows resend when there was no previous request", () => {
    expect(canResendNow(null, new Date())).toBe(true);
  });

  it("forbids resend before 60 seconds have elapsed", () => {
    const now = new Date("2026-01-01T10:00:00Z");
    const last = new Date(now.getTime() - 30_000);
    expect(canResendNow(last, now)).toBe(false);
  });

  it("allows resend exactly at 60 seconds", () => {
    const now = new Date("2026-01-01T10:00:00Z");
    const last = new Date(now.getTime() - RESEND_DELAY_MS);
    expect(canResendNow(last, now)).toBe(true);
  });

  it("reports the remaining seconds before resend is allowed", () => {
    const now = new Date("2026-01-01T10:00:00Z");
    const last = new Date(now.getTime() - 10_000);
    expect(secondsUntilResend(last, now)).toBe(50);
  });
});

describe("isUnderHourlyEmailCap (5 e-mails / heure / adresse)", () => {
  it("allows sending below the cap", () => {
    expect(isUnderHourlyEmailCap(0)).toBe(true);
    expect(isUnderHourlyEmailCap(MAX_EMAILS_PER_HOUR - 1)).toBe(true);
  });

  it("forbids sending at or above the cap", () => {
    expect(isUnderHourlyEmailCap(MAX_EMAILS_PER_HOUR)).toBe(false);
    expect(isUnderHourlyEmailCap(MAX_EMAILS_PER_HOUR + 1)).toBe(false);
  });
});

describe("expiry (15 minutes)", () => {
  it("computes an expiry 15 minutes in the future", () => {
    const now = new Date("2026-01-01T10:00:00Z");
    const expiry = computeExpiry(now);
    expect(expiry.getTime() - now.getTime()).toBe(AUTH_REQUEST_TTL_MS);
  });

  it("flags a request as expired once the expiry time has passed", () => {
    const expiresAt = new Date("2026-01-01T10:15:00Z");
    expect(isExpired(expiresAt, new Date("2026-01-01T10:14:59Z"))).toBe(false);
    expect(isExpired(expiresAt, new Date("2026-01-01T10:15:00Z"))).toBe(true);
    expect(isExpired(expiresAt, new Date("2026-01-01T10:16:00Z"))).toBe(true);
  });
});

describe("attempts (5 tentatives de code maximum)", () => {
  it("allows attempts while under the max", () => {
    expect(hasAttemptsRemaining(0)).toBe(true);
    expect(hasAttemptsRemaining(MAX_CODE_ATTEMPTS - 1)).toBe(true);
  });

  it("forbids further attempts once the max is reached", () => {
    expect(hasAttemptsRemaining(MAX_CODE_ATTEMPTS)).toBe(false);
  });

  it("computes the remaining attempts for user-facing messages", () => {
    expect(remainingAttempts(0)).toBe(5);
    expect(remainingAttempts(3)).toBe(2);
    expect(remainingAttempts(5)).toBe(0);
    expect(remainingAttempts(99)).toBe(0);
  });
});
