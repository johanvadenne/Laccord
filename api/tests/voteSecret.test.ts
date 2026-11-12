import { describe, expect, it } from "vitest";
import { createEnvelopeCodec } from "../src/domain/pollSecret";
import { createCipheriv, randomBytes } from "node:crypto";
import { keyId, subKey } from "../src/domain/pollSecret";
import { createVoteEnvelopeCodec, openVoteEnvelope, sealVoteEnvelope, voteChoiceFits, VoteCommentTooLongError, VOTE_ENVELOPE_PATTERN, type VoteChoice } from "../src/domain/voteSecret";

/** Reproduit l'ANCIEN format (remplissage en caracteres, multiple de 4096) pour verifier la lecture des enveloppes deja ecrites. */
function legacySeal(choice: VoteChoice, sujetId: string, participationId: string, keys: { current: string }): string {
  const json = JSON.stringify([choice.valeur, choice.commentaire]);
  const size = Math.ceil((Buffer.byteLength(json) + 1) / 4096) * 4096;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", subKey(keys.current, "vote-final-envelope"), iv);
  cipher.setAAD(Buffer.from(`votefinal:${sujetId}:participation:${participationId}`, "utf8"));
  const data = Buffer.concat([cipher.update(json.padEnd(size, " "), "utf8"), cipher.final()]);
  return ["v1", keyId(keys.current), iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

const KEYS = { current: "cle-de-test-vote-final-0000000000000001" };

describe("enveloppes du vote final", () => {
  it("chiffre puis ouvre : valeur et commentaire retrouves", () => {
    const e = sealVoteEnvelope({ valeur: "CONTRE", commentaire: "Trop cher" }, "sujet-1", "part-1", KEYS);
    expect(e).toMatch(VOTE_ENVELOPE_PATTERN);
    expect(openVoteEnvelope(e, "sujet-1", "part-1", KEYS)).toEqual({ valeur: "CONTRE", commentaire: "Trop cher" });
  });

  it("l'enveloppe ne contient ni la valeur, ni le commentaire, ni un identifiant lisible", () => {
    const e = sealVoteEnvelope({ valeur: "POUR", commentaire: "secret-commentaire" }, "sujet-lisible", "part-lisible", KEYS);
    for (const needle of ["POUR", "secret-commentaire", "sujet-lisible", "part-lisible"]) expect(e).not.toContain(needle);
  });

  it("IV aleatoire : deux enveloppes du meme choix different", () => {
    const a = sealVoteEnvelope({ valeur: "POUR", commentaire: null }, "s", "p", KEYS);
    const b = sealVoteEnvelope({ valeur: "POUR", commentaire: null }, "s", "p", KEYS);
    expect(a).not.toBe(b);
  });

  it("longueur constante : valeur et presence d'un commentaire ne se lisent pas sur la taille", () => {
    const lens = new Set([
      sealVoteEnvelope({ valeur: "POUR", commentaire: null }, "s", "p", KEYS).length,
      sealVoteEnvelope({ valeur: "ABSTENTION", commentaire: "ok" }, "s", "p", KEYS).length,
      sealVoteEnvelope({ valeur: "CONTRE", commentaire: "x".repeat(900) }, "s", "p", KEYS).length,
    ]);
    expect(lens.size).toBe(1);
  });

  it("copie d'une enveloppe sur une autre participation ou un autre sujet : refusee", () => {
    const e = sealVoteEnvelope({ valeur: "POUR", commentaire: null }, "sujet-1", "part-1", KEYS);
    expect(openVoteEnvelope(e, "sujet-1", "part-2", KEYS)).toBeNull();
    expect(openVoteEnvelope(e, "sujet-2", "part-1", KEYS)).toBeNull();
  });

  it("falsification, mauvaise cle, enveloppe d'un sondage : refusees sans exception", () => {
    const e = sealVoteEnvelope({ valeur: "POUR", commentaire: null }, "s", "p", KEYS);
    const parts = e.split(".");
    parts[4] = parts[4]!.slice(0, -2) + (parts[4]!.endsWith("AA") ? "BB" : "AA");
    expect(openVoteEnvelope(parts.join("."), "s", "p", KEYS)).toBeNull();
    expect(openVoteEnvelope(e, "s", "p", { current: "une-autre-cle-0000000000000000000002" })).toBeNull();
    expect(openVoteEnvelope("n'importe quoi", "s", "p", KEYS)).toBeNull();
    const poll = createEnvelopeCodec(KEYS).seal("s", "p", [{ optionId: "o", value: "OUI" }]);
    expect(openVoteEnvelope(poll, "s", "p", KEYS)).toBeNull();
  });

  it("rotation : l'ancienne cle (PREVIOUS) ouvre encore, la courante ecrit", () => {
    const old = { current: "ancienne-cle-0000000000000000000000003" };
    const e = sealVoteEnvelope({ valeur: "POUR", commentaire: null }, "s", "p", old);
    expect(openVoteEnvelope(e, "s", "p", { current: KEYS.current, previous: old.current })).toEqual({ valeur: "POUR", commentaire: null });
    expect(openVoteEnvelope(e, "s", "p", KEYS)).toBeNull();
  });

  it("sous-cle dediee : une enveloppe de sondage et une du vote final ne s'echangent pas", () => {
    const codec = createVoteEnvelopeCodec(KEYS);
    const e = codec.seal("s", "p", { valeur: "POUR", commentaire: null });
    expect(codec.open(e, "s", "p")).toEqual({ valeur: "POUR", commentaire: null });
  });
});

describe("longueur CONSTANTE des enveloppes (bloquant 1 de l'evaluation 001)", () => {
  const comments: Array<string | null> = [null, "", "ok", "café", "ça", "naïve idée ☺", "très déçue, c'est évident é é é é", "日本語のコメント", "😀😀😀😀", "a".repeat(1000), "é".repeat(1000), "😀".repeat(1000), "日".repeat(1000), "\u0001".repeat(1000), "\"\\".repeat(500)];

  it("TOUTES les enveloppes ont exactement la meme longueur, quels que soient valeur et commentaire (ASCII, accents, emoji, CJK, vide, maximum, caracteres a echapper)", () => {
    const lengths = new Set<number>();
    for (const valeur of ["POUR", "CONTRE", "ABSTENTION"] as const) {
      for (const commentaire of comments) lengths.add(sealVoteEnvelope({ valeur, commentaire }, "s", "p", KEYS).length);
    }
    expect([...lengths]).toHaveLength(1);
  });

  it("le script « lenleak » : la longueur ne permet plus de rapprocher un votant de son commentaire", () => {
    const rows = ["tres deçue, c'est évident é é é é", "naïve idée ☺", "café", "ça", "plain", "ascii only"].map((c, i) => ({
      c,
      len: sealVoteEnvelope({ valeur: i % 2 ? "POUR" : "CONTRE", commentaire: c }, "s", `p${i}`, KEYS).length,
    }));
    // Avant le correctif, l'exces d'octets UTF-8 de chaque commentaire se lisait dans la longueur : ici toutes les longueurs sont egales.
    expect(new Set(rows.map((r) => r.len)).size).toBe(1);
  });

  it("un commentaire dont la forme JSON depasse la taille fixe est refuse AVANT le chiffrement (erreur typee)", () => {
    expect(voteChoiceFits({ valeur: "POUR", commentaire: "😀".repeat(1000) })).toBe(true);
    expect(voteChoiceFits({ valeur: "POUR", commentaire: "\u0001".repeat(1000) })).toBe(true);
    expect(voteChoiceFits({ valeur: "POUR", commentaire: "x".repeat(10_000) })).toBe(false);
    expect(() => sealVoteEnvelope({ valeur: "POUR", commentaire: "x".repeat(10_000) }, "s", "p", KEYS)).toThrow(VoteCommentTooLongError);
  });

  it("les enveloppes ecrites avec l'ANCIEN remplissage (multiple de 4096 caracteres) restent lisibles", () => {
    const legacy = legacySeal({ valeur: "CONTRE", commentaire: "café ☺" }, "s", "p", KEYS);
    expect(openVoteEnvelope(legacy, "s", "p", KEYS)).toEqual({ valeur: "CONTRE", commentaire: "café ☺" });
  });
});

describe("sondages : longueur constante des enveloppes", () => {
  it("1 ou 10 lignes cochees : meme longueur", () => {
    const codec = createEnvelopeCodec(KEYS);
    const opt = (i: number) => ({ optionId: `0000000${i}-0000-4000-8000-00000000000${i}`.slice(0, 36).padEnd(36, "0"), value: "SI_BESOIN" as const });
    const lens = new Set([1, 2, 5, 8, 10].map((n) => codec.seal("poll", "p", Array.from({ length: n }, (_, i) => opt(i % 10))).length));
    expect([...lens]).toHaveLength(1);
  });
});
