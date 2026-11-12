import { describe, expect, it } from "vitest";
import { canonicalEmail, hashCanonicalEmail, hashEmailDomain, issueOptOutToken, normalizeEmail, readOptOutToken } from "../src/lib/emailCanonical";

const KEY = "cle-opposition-de-test-0123456789abcdef";
const norm = (raw: string) => {
  const r = normalizeEmail(raw);
  if (!r.ok) throw new Error(`invalide : ${raw}`);
  return r.value;
};

describe("adresse canonique (SEC-B) : un alias n'est pas une autre personne", () => {
  it("partie locale tronquee avant « + »", () => {
    expect(canonicalEmail(norm("a+1@example.test"))).toBe("a@example.test");
    expect(canonicalEmail(norm("a+2@example.test"))).toBe("a@example.test");
    expect(canonicalEmail(norm("moi+tag+autre@example.test"))).toBe("moi@example.test");
  });

  it("points ignores et domaine unifie pour gmail.com / googlemail.com seulement", () => {
    expect(canonicalEmail(norm("A.B@gmail.com"))).toBe("ab@gmail.com");
    expect(canonicalEmail(norm("a.b+z@googlemail.com"))).toBe("ab@gmail.com");
    expect(canonicalEmail(norm("a.b@example.test"))).toBe("a.b@example.test");
  });

  it("une partie locale vide apres troncature est conservee telle quelle", () => {
    expect(canonicalEmail(norm("+tag@example.test"))).toBe("+tag@example.test");
  });

  it("domaine : NFKC puis IDN (punycode), minuscules", () => {
    expect(norm("moi@Exämple.test")).toBe("moi@xn--exmple-cua.test");
    expect(norm("moi@ｅｘａｍｐｌｅ.test")).toBe("moi@example.test");
    expect(normalizeEmail("moi@exa mple.test").ok).toBe(false);
    expect(normalizeEmail("moi@-exemple.test").ok).toBe(false);
    expect(normalizeEmail("moi@exa​mple.test").ok).toBe(false);
  });

  it("l'empreinte canonique est identique pour les alias et cleee (pas de clair)", () => {
    const a = hashCanonicalEmail(norm("a+1@example.test"), KEY);
    expect(a).toBe(hashCanonicalEmail(norm("A+2@example.test"), KEY));
    expect(a).not.toBe(hashCanonicalEmail(norm("b@example.test"), KEY));
    expect(a).not.toBe(hashCanonicalEmail(norm("a+1@example.test"), "une-autre-cle-0123456789abcdef0123456789"));
    expect(a).toMatch(/^[0-9a-f]{8}\.[0-9a-f]{64}$/);
    expect(a).not.toContain("example");
  });

  it("l'empreinte du domaine est partagee par tous les destinataires du domaine", () => {
    expect(hashEmailDomain(norm("a@example.test"), KEY)).toBe(hashEmailDomain(norm("z@EXAMPLE.test"), KEY));
    expect(hashEmailDomain(norm("a@gmail.com"), KEY)).toBe(hashEmailDomain(norm("a@googlemail.com"), KEY));
    expect(hashEmailDomain(norm("a@example.test"), KEY)).not.toBe(hashEmailDomain(norm("a@autre.test"), KEY));
  });
});

describe("jeton d'opposition dedie (SEC-C) : sans duree, n'ouvre rien d'autre", () => {
  it("aller-retour : donne l'empreinte canonique et rien d'autre ; 71 caracteres base64url", () => {
    const hash = hashCanonicalEmail(norm("a@example.test"), KEY);
    const token = issueOptOutToken(hash, KEY);
    expect(token).toMatch(/^[A-Za-z0-9_-]{71}$/);
    expect(token).not.toContain("example");
    expect(readOptOutToken(token, KEY)).toBe(hash);
  });

  it("un jeton falsifie, tronque, d'une autre cle ou d'une autre forme est refuse", () => {
    const hash = hashCanonicalEmail(norm("a@example.test"), KEY);
    const token = issueOptOutToken(hash, KEY);
    const flipped = token.slice(0, 10) + (token[10] === "A" ? "B" : "A") + token.slice(11);
    expect(readOptOutToken(flipped, KEY)).toBeNull();
    expect(readOptOutToken(token.slice(0, -1), KEY)).toBeNull();
    expect(readOptOutToken(token, "une-autre-cle-0123456789abcdef0123456789")).toBeNull();
    expect(readOptOutToken("A".repeat(43), KEY)).toBeNull();
    expect(readOptOutToken("", KEY)).toBeNull();
    // Un attaquant qui connait l'empreinte d'une autre personne ne peut pas fabriquer son jeton sans la cle.
    expect(readOptOutToken("o".repeat(71), KEY)).toBeNull();
  });
});
