import { describe, expect, it } from "vitest";
import { ENVELOPE_PATTERN, envelopeOpener, legacyBallotClaims, openEnvelope, sealEnvelope } from "../src/domain/pollSecret";

const K = { current: "cle-courante-de-test-0123456789abcdef" };
const lines = [
  { optionId: "opt-a", value: "OUI" as const },
  { optionId: "opt-b", value: "SI_BESOIN" as const },
];

describe("enveloppes chiffrees des sondages anonymes", () => {
  it("chiffre puis dechiffre le choix, sans rien de lisible dans l'enveloppe", () => {
    const env = sealEnvelope(lines, "poll-1", "h1", K);
    expect(env).toMatch(ENVELOPE_PATTERN);
    expect(env).not.toContain("opt-a");
    expect(openEnvelope(env, "poll-1", "h1", K)).toEqual(lines);
  });

  it("IV aleatoire : deux enveloppes du meme choix different", () => {
    expect(sealEnvelope(lines, "poll-1", "h1", K)).not.toBe(sealEnvelope(lines, "poll-1", "h1", K));
  });

  it("la longueur ne revele pas le nombre de reponses (remplissage par blocs)", () => {
    const one = sealEnvelope([lines[0]!], "poll-1", "h1", K);
    const two = sealEnvelope(lines, "poll-1", "h1", K);
    expect(one.length).toBe(two.length);
  });

  it("AAD = sondage : une enveloppe recopiee dans un autre sondage ne s'ouvre pas", () => {
    const env = sealEnvelope(lines, "poll-1", "h1", K);
    expect(openEnvelope(env, "poll-2", "h1", K)).toBeNull();
  });

  it("falsification, mauvaise cle ou texte absurde : null, jamais d'exception", () => {
    const env = sealEnvelope(lines, "poll-1", "h1", K);
    const parts = env.split(".");
    parts[4] = parts[4]!.slice(0, -2) + (parts[4]!.endsWith("AA") ? "BB" : "AA");
    expect(openEnvelope(parts.join("."), "poll-1", "h1", K)).toBeNull();
    expect(openEnvelope(env, "poll-1", "h1", { current: "une-autre-cle-de-test-0123456789abcdef" })).toBeNull();
    expect(openEnvelope("n'importe quoi", "poll-1", "h1", K)).toBeNull();
    expect(openEnvelope("", "poll-1", "h1", K)).toBeNull();
  });

  it("rotation : l'ancienne cle ouvre encore les enveloppes qu'elle a ecrites", () => {
    const old = { current: "ancienne-cle-de-test-0123456789abcdef" };
    const env = sealEnvelope(lines, "poll-1", "h1", old);
    expect(openEnvelope(env, "poll-1", "h1", { current: K.current, previous: old.current })).toEqual(lines);
    expect(openEnvelope(env, "poll-1", "h1", K)).toBeNull();
    expect(envelopeOpener({ current: K.current, previous: old.current })(env, "poll-1", "h1")).toEqual(lines);
  });

  it("claims d'ancien bulletin (conversion seulement) : cle courante puis ancienne", () => {
    const claims = legacyBallotClaims({ current: "a".repeat(32), previous: "b".repeat(32) }, "p", "u");
    expect(claims).toHaveLength(2);
    expect(claims[0]).not.toBe(claims[1]);
  });
});

describe("ENVELOPPE-AAD : l'enveloppe est liee a SA participation", () => {
  it("copiee sur la participation d'une autre personne du meme sondage, elle ne s'ouvre pas", () => {
    const env = sealEnvelope(lines, "poll-1", "participation-A", K);
    expect(openEnvelope(env, "poll-1", "participation-A", K)).toEqual(lines);
    expect(openEnvelope(env, "poll-1", "participation-B", K)).toBeNull();
    expect(openEnvelope(env, "poll-2", "participation-A", K)).toBeNull();
  });

  it("le lien est dans l'authentification seulement : rien de la participation n'apparait dans l'enveloppe", () => {
    const env = sealEnvelope(lines, "poll-1", "participation-A-secrete", K);
    expect(env).not.toContain("participation");
    expect(Buffer.from(env.split(".")[4]!, "base64url").toString("latin1")).not.toContain("participation-A-secrete");
  });
});
