import { describe, expect, it } from "vitest";
import {
  decryptEmail,
  decryptPendingToken,
  encryptPendingToken,
  emailHashes,
  encryptEmail,
  generateToken,
  hashEmail,
  hashToken,
  isWellFormedToken,
  normalizeEmail,
  tokenHashes,
  TOKEN_LENGTH,
} from "../src/lib/publicToken";

const KEYS = { current: "k".repeat(40), previous: undefined };

describe("jetons d'acces exterieurs : generation", () => {
  it("genere 256 bits aleatoires en base64url (43 caracteres, au moins 128 bits exiges)", () => {
    const t = generateToken();
    expect(t).toHaveLength(TOKEN_LENGTH);
    expect(TOKEN_LENGTH).toBeGreaterThanOrEqual(32);
    expect(t).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(Buffer.from(t, "base64url")).toHaveLength(32);
  });

  it("ne repete jamais un jeton (10 000 tirages) et couvre tous les octets (entropie grossiere)", () => {
    const seen = new Set<string>();
    const chars = new Set<string>();
    for (let i = 0; i < 10_000; i++) {
      const t = generateToken();
      seen.add(t);
      for (const c of t) chars.add(c);
    }
    expect(seen.size).toBe(10_000);
    // 64 symboles base64url : sur 430 000 caracteres tires, tous apparaissent.
    expect(chars.size).toBe(64);
  });

  it("n'accepte comme jeton bien forme que 43 caracteres base64url", () => {
    expect(isWellFormedToken(generateToken())).toBe(true);
    for (const bad of ["", "abc", "a".repeat(42), "a".repeat(44), "a".repeat(42) + "=", "a".repeat(42) + "/", "a".repeat(42) + " ", undefined, null, 12, {}]) {
      expect(isWellFormedToken(bad)).toBe(false);
    }
  });
});

describe("jetons d'acces exterieurs : hachage", () => {
  it("ne stocke jamais le clair : le hachage est deterministe, ne contient pas le jeton et change avec la cle", () => {
    const t = generateToken();
    const h = hashToken(t, KEYS.current);
    expect(h).toBe(hashToken(t, KEYS.current));
    expect(h).not.toContain(t);
    expect(h).not.toBe(hashToken(t, "autre-cle-".repeat(5)));
    expect(h).not.toBe(hashToken(generateToken(), KEYS.current));
  });

  it("prefixe le hachage par l'identifiant de la cle (versionnage) sans reveler la cle", () => {
    const h = hashToken(generateToken(), KEYS.current);
    expect(h).toMatch(/^[0-9a-f]{8}\.[0-9a-f]{64}$/);
    expect(h).not.toContain(KEYS.current);
  });

  it("calcule les empreintes candidates de la cle courante puis de l'ancienne (rotation)", () => {
    const t = generateToken();
    const keys = { current: KEYS.current, previous: "p".repeat(40) };
    const candidates = tokenHashes(t, keys);
    expect(candidates).toHaveLength(2);
    expect(candidates[0]).toBe(hashToken(t, keys.current));
    expect(candidates[1]).toBe(hashToken(t, keys.previous));
    expect(tokenHashes(t, KEYS)).toHaveLength(1);
  });
});

describe("adresses des invites", () => {
  it("normalise (minuscules, espaces) et refuse les adresses invalides ou dangereuses", () => {
    expect(normalizeEmail("  Jean.Dupont@Example.TEST ")).toEqual({ ok: true, value: "jean.dupont@example.test" });
    const bad = [
      "",
      "pas-une-adresse",
      "a@b",
      "a@@example.test",
      "a b@example.test",
      "a@example.test\r\nBcc: x@y.test",
      "a@exa\nmple.test",
      "<a@example.test>",
      "a,b@example.test",
      "a;b@example.test",
      "\"a\"@example.test",
      "a@exa mple.test",
      "a@example..test",
      "a@.example.test",
      "a@example.test.",
      `${"x".repeat(65)}@example.test`,
      `a@${"x".repeat(250)}.test`,
      "a\u0000@example.test",
      "a‮@example.test",
      "a@example.test​",
    ];
    for (const raw of bad) expect(normalizeEmail(raw).ok, JSON.stringify(raw)).toBe(false);
  });

  it("calcule une empreinte stable, cleee, non reversible et sensible a la normalisation", () => {
    const a = hashEmail("jean@example.test", KEYS.current);
    expect(a).toBe(hashEmail("jean@example.test", KEYS.current));
    expect(a).not.toContain("jean");
    expect(a).not.toBe(hashEmail("jean@example.test", "autre-cle-".repeat(5)));
    expect(a).not.toBe(hashToken("jean@example.test", KEYS.current));
    expect(emailHashes("jean@example.test", { current: KEYS.current, previous: "p".repeat(40) })).toHaveLength(2);
  });

  it("chiffre l'adresse (GCM) : pas de clair, aleatoire a chaque appel, falsification detectee, rotation de cle", () => {
    const enc = encryptEmail("jean@example.test", KEYS.current);
    expect(enc).not.toContain("jean");
    expect(enc).not.toBe(encryptEmail("jean@example.test", KEYS.current));
    expect(decryptEmail(enc, KEYS)).toBe("jean@example.test");
    expect(decryptEmail(enc, { current: "z".repeat(40) })).toBeNull();
    expect(decryptEmail(enc, { current: "z".repeat(40), previous: KEYS.current })).toBe("jean@example.test");
    const parts = enc.split(".");
    parts[parts.length - 1] = Buffer.from("falsifie").toString("base64url");
    expect(decryptEmail(parts.join("."), KEYS)).toBeNull();
    expect(decryptEmail("n'importe quoi", KEYS)).toBeNull();
  });
});

describe("jeton en attente d'envoi", () => {
  it("est chiffre (jamais le clair), lisible avec la bonne cle, et non dechiffrable comme une adresse", () => {
    const token = generateToken();
    const enc = encryptPendingToken(token, KEYS.current);
    expect(enc).not.toContain(token);
    expect(decryptPendingToken(enc, KEYS)).toBe(token);
    expect(decryptEmail(enc, KEYS)).toBeNull();
    expect(decryptPendingToken(encryptEmail("a@example.test", KEYS.current), KEYS)).toBeNull();
    expect(decryptPendingToken(enc, { current: "z".repeat(40) })).toBeNull();
  });
});
