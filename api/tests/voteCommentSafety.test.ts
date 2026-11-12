import { describe, expect, it } from "vitest";
import { hasStorageUnsafeChars, sanitizeForStorage } from "../src/domain/textSafety";
import { buildAppHarness } from "./support/appHarness";

describe("caracteres qui cassent le stockage (NUL, substitut isole)", () => {
  it("detection et nettoyage", () => {
    expect(hasStorageUnsafeChars("a\u0000b")).toBe(true);
    expect(hasStorageUnsafeChars("x\ud800y")).toBe(true);
    expect(hasStorageUnsafeChars("😀 é 日本")).toBe(false);
    expect(sanitizeForStorage("a\u0000b")).toBe("ab");
    expect(sanitizeForStorage("x\ud800y")).toBe("x�y");
    expect(sanitizeForStorage("ok\u0007\u001bz")).toBe("okz");
    expect(sanitizeForStorage("ligne1\nligne2\t😀")).toBe("ligne1\nligne2\t😀");
  });
});

describe("refus a l'entree (400 typee) de tout texte libre contenant NUL ou substitut isole", () => {
  const USER_ROUTES: Array<[string, string, unknown]> = [
    ["POST", "/sujets/s1/vote-final", { valeur: "POUR", commentaire: "a\u0000b" }],
    ["POST", "/sujets/s1/vote-final", { valeur: "POUR", commentaire: "x\ud800y" }],
    ["POST", "/votes-finaux/v1/masquer", { motif: "mo\u0000tif" }],
    ["POST", "/groups", { name: "gr\u0000oupe" }],
  ];
  for (const [method, path, body] of USER_ROUTES) {
    it(`${method} ${path} ${JSON.stringify(body).slice(0, 50)} -> 400 INVALID_INPUT`, async () => {
      const { app, cookieFor } = buildAppHarness();
      const cookie = await cookieFor("11111111-1111-4111-8111-111111111111");
      const res = await app.request(path, { method, headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) });
      expect(res.status).toBe(400);
      expect(((await res.json()) as { error: string }).error).toBe("INVALID_INPUT");
    });
  }

  it("garde GLOBALE : une chaine imbriquee (tableaux, objets) est aussi verifiee, sur toute route a corps JSON", async () => {
    const { app, cookieFor } = buildAppHarness();
    const cookie = await cookieFor("11111111-1111-4111-8111-111111111111");
    const res = await app.request("/groups/g1/sondages", { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ question: "ok", format: "CHOIX", options: ["a", "b\u0000"] }) });
    expect(res.status).toBe(400);
  });

  it("un corps valide (emoji, accents, retours a la ligne) n'est pas touche", async () => {
    const { app, cookieFor } = buildAppHarness();
    const cookie = await cookieFor("11111111-1111-4111-8111-111111111111");
    const res = await app.request("/sujets/inconnu/vote-final", { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ valeur: "POUR", commentaire: "très bien ☺ 😀\nmerci" }) });
    expect(res.status).not.toBe(400);
  });
});
