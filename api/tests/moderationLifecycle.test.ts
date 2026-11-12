import { describe, expect, it } from "vitest";
import {
  canEditSujetAnonymatMode,
  computeSanctionExpireAt,
  effectiveAnonymatMode,
  isSanctionActive,
  resolveEstAnonyme,
  validateSanctionShape,
} from "../src/domain/moderationLifecycle";

describe("effectiveAnonymatMode — héritage du groupe (R-120)", () => {
  it("uses the sujet's own mode when set", () => {
    expect(effectiveAnonymatMode("MIXTE", "NOMINATIF")).toBe("MIXTE");
  });

  it("falls back to the group's mode when the sujet has none", () => {
    expect(effectiveAnonymatMode(null, "ANONYME")).toBe("ANONYME");
  });
});

describe("resolveEstAnonyme — Nominatif/Anonyme forcent, seul Mixte respecte le choix", () => {
  it("forces false in NOMINATIF regardless of the author's request", () => {
    expect(resolveEstAnonyme("NOMINATIF", true)).toBe(false);
  });

  it("forces true in ANONYME regardless of the author's request", () => {
    expect(resolveEstAnonyme("ANONYME", false)).toBe(true);
  });

  it("respects the author's choice in MIXTE (true)", () => {
    expect(resolveEstAnonyme("MIXTE", true)).toBe(true);
  });

  it("respects the author's choice in MIXTE (false)", () => {
    expect(resolveEstAnonyme("MIXTE", false)).toBe(false);
  });
});

describe("canEditSujetAnonymatMode — verrouillage à l'ouverture du débat (R-696)", () => {
  it("allows editing while EN_ATTENTE_VALIDATION", () => {
    expect(canEditSujetAnonymatMode("EN_ATTENTE_VALIDATION")).toBe(true);
  });

  it("allows editing while PROPOSE", () => {
    expect(canEditSujetAnonymatMode("PROPOSE")).toBe(true);
  });

  it("locks once VOTE_INTERET", () => {
    expect(canEditSujetAnonymatMode("VOTE_INTERET")).toBe(false);
  });

  it("locks once DEBAT", () => {
    expect(canEditSujetAnonymatMode("DEBAT")).toBe(false);
  });
});

describe("computeSanctionExpireAt / isSanctionActive", () => {
  const now = new Date("2026-01-01T00:00:00.000Z");

  it("computes an expiry 7 days out for a Restriction", () => {
    const expireAt = computeSanctionExpireAt(now, "RESTRICTION", 7);
    expect(expireAt).toEqual(new Date("2026-01-08T00:00:00.000Z"));
  });

  it("computes an expiry for a Suspension", () => {
    const expireAt = computeSanctionExpireAt(now, "SUSPENSION", 30);
    expect(expireAt).toEqual(new Date("2026-01-31T00:00:00.000Z"));
  });

  it("has no expiry for an Avertissement", () => {
    expect(computeSanctionExpireAt(now, "AVERTISSEMENT", null)).toBeNull();
  });

  it("has no expiry for an Exclusion", () => {
    expect(computeSanctionExpireAt(now, "EXCLUSION", null)).toBeNull();
  });

  it("is active strictly before its expiry", () => {
    const expireAt = new Date(now.getTime() + 1000);
    expect(isSanctionActive(expireAt, now)).toBe(true);
  });

  it("is not active once past its expiry", () => {
    const expireAt = new Date(now.getTime() - 1000);
    expect(isSanctionActive(expireAt, now)).toBe(false);
  });

  it("a null expiry is never 'active' for the suspension/restriction guard", () => {
    expect(isSanctionActive(null, now)).toBe(false);
  });
});

describe("validateSanctionShape — contraintes par niveau (R-131/§4.2)", () => {
  it("accepts a Restriction with a sujetId and a positive duration", () => {
    expect(validateSanctionShape({ niveau: "RESTRICTION", dureeJours: 7, sujetId: "sujet-1" })).toBeNull();
  });

  it("rejects a Restriction without a sujetId", () => {
    expect(validateSanctionShape({ niveau: "RESTRICTION", dureeJours: 7, sujetId: null })).toBe(
      "RESTRICTION_REQUIRES_SUJET_AND_DUREE",
    );
  });

  it("rejects a Restriction without a duration", () => {
    expect(validateSanctionShape({ niveau: "RESTRICTION", dureeJours: null, sujetId: "sujet-1" })).toBe(
      "RESTRICTION_REQUIRES_SUJET_AND_DUREE",
    );
  });

  it("accepts a Suspension of 1, 7 or 30 days", () => {
    expect(validateSanctionShape({ niveau: "SUSPENSION", dureeJours: 1, sujetId: null })).toBeNull();
    expect(validateSanctionShape({ niveau: "SUSPENSION", dureeJours: 7, sujetId: null })).toBeNull();
    expect(validateSanctionShape({ niveau: "SUSPENSION", dureeJours: 30, sujetId: null })).toBeNull();
  });

  it("rejects a Suspension with an invalid duration", () => {
    expect(validateSanctionShape({ niveau: "SUSPENSION", dureeJours: 14, sujetId: null })).toBe(
      "SUSPENSION_INVALID_DUREE",
    );
  });

  it("accepts an Avertissement with no duration and no sujet", () => {
    expect(validateSanctionShape({ niveau: "AVERTISSEMENT", dureeJours: null, sujetId: null })).toBeNull();
  });

  it("rejects an Avertissement carrying a duration", () => {
    expect(validateSanctionShape({ niveau: "AVERTISSEMENT", dureeJours: 7, sujetId: null })).toBe(
      "AVERTISSEMENT_EXCLUSION_NO_DUREE",
    );
  });

  it("accepts an Exclusion with no duration and no sujet", () => {
    expect(validateSanctionShape({ niveau: "EXCLUSION", dureeJours: null, sujetId: null })).toBeNull();
  });
});
