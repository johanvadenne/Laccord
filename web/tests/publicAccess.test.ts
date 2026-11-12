import { describe, expect, it, vi } from "vitest";
import { isPublicPath, usesPublicChrome } from "../src/lib/publicRoutes";
import { isAllowedNext, NEXT_COOKIE, peekNext, rememberNext, takeNext } from "../src/lib/server/nextRedirect";
import { postAuthDestination } from "../src/lib/server/postAuthRedirect";
import { PUBLIC_PAGE_HEADERS } from "../src/lib/server/publicHeaders";
import { parsePollAnswer } from "../src/lib/server/pollAnswerForm";
import type { SessionResponse } from "@laccord/api/contract";

const TOKEN = "a".repeat(43);

class FakeCookies {
  store = new Map<string, string>();
  get = (name: string) => this.store.get(name);
  set = (name: string, value: string) => void this.store.set(name, value);
  delete = (name: string) => void this.store.delete(name);
}

describe("pages publiques : chemins et en-tetes", () => {
  it("reconnait les chemins des personnes sans compte", () => {
    for (const p of ["/p/abc", "/i/abc", "/ne-plus-ecrire/abc", `/p/${TOKEN}/rejoindre`, "/i/abc/supprime"]) expect(isPublicPath(p), p).toBe(true);
    for (const p of ["/", "/groupes", "/pp/abc", "/invite/abc", "/rejoindre/abc", "/connexion"]) expect(isPublicPath(p), p).toBe(false);
  });

  it("la mise en page publique exclut la page de demande d'adhesion (elle exige une session)", () => {
    expect(usesPublicChrome("/p/[token]")).toBe(true);
    expect(usesPublicChrome("/i/[token]")).toBe(true);
    expect(usesPublicChrome("/ne-plus-ecrire/[token]/fait")).toBe(true);
    expect(usesPublicChrome("/p/[token]/rejoindre")).toBe(false);
    expect(usesPublicChrome("/groupes")).toBe(false);
    expect(usesPublicChrome(null)).toBe(false);
    expect(usesPublicChrome(undefined)).toBe(false);
  });

  it("les en-tetes interdisent le cache, l indexation, tout Referer hors du site et l inclusion dans un cadre", () => {
    expect(PUBLIC_PAGE_HEADERS["cache-control"]).toBe("no-store");
    expect(PUBLIC_PAGE_HEADERS["x-robots-tag"]).toBe("noindex, nofollow");
    expect(PUBLIC_PAGE_HEADERS["referrer-policy"]).toBe("same-origin");
    expect(PUBLIC_PAGE_HEADERS["x-frame-options"]).toBe("DENY");
    expect(PUBLIC_PAGE_HEADERS["x-content-type-options"]).toBe("nosniff");
  });
});

describe("destination apres connexion : liste blanche stricte (aucune redirection ouverte)", () => {
  it("n'accepte que /p/<jeton>/rejoindre", () => {
    expect(isAllowedNext(`/p/${TOKEN}/rejoindre`)).toBe(true);
    for (const bad of [
      "//evil.example",
      "https://evil.example",
      "/\\evil.example",
      `/p/${TOKEN}/rejoindre/../../x`,
      `/p/${TOKEN}/rejoindre?next=//evil.example`,
      `/p/${TOKEN}`,
      "/groupes",
      "/p/court/rejoindre",
      `/p/${TOKEN}/rejoindre#x`,
      `javascript:alert(1)`,
      "",
      null,
      undefined,
      42,
    ]) {
      expect(isAllowedNext(bad), String(bad)).toBe(false);
    }
  });

  it("memorise puis lit la destination une seule fois ; une valeur hors liste blanche est ignoree", () => {
    const cookies = new FakeCookies();
    const spy = vi.fn();
    rememberNext({ set: (name: string, value: string, opts: unknown) => (spy(name, value, opts), cookies.set(name, value)) }, `/p/${TOKEN}/rejoindre`, true);
    expect(spy).toHaveBeenCalledWith(NEXT_COOKIE, `/p/${TOKEN}/rejoindre`, expect.objectContaining({ httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 1800 }));
    expect(peekNext(cookies)).toBe(`/p/${TOKEN}/rejoindre`);
    expect(takeNext(cookies)).toBe(`/p/${TOKEN}/rejoindre`);
    expect(takeNext(cookies)).toBeNull();
    // Un cookie forge n'est jamais suivi (et il est supprime).
    cookies.store.set(NEXT_COOKIE, "//evil.example");
    expect(takeNext(cookies)).toBeNull();
    expect(cookies.store.has(NEXT_COOKIE)).toBe(false);
    // Une destination refusee n'est pas memorisee.
    rememberNext(cookies, "https://evil.example", false);
    expect(cookies.store.size).toBe(0);
  });

  const session = (over: Partial<SessionResponse> = {}): SessionResponse => ({ isNewUser: false, invitationToken: null, ...over }) as SessionResponse;

  it("reprend la destination apres connexion, mais passe d'abord par la saisie du nom pour un nouveau compte ; une invitation de groupe prime", () => {
    const cookies = new FakeCookies();
    cookies.store.set(NEXT_COOKIE, `/p/${TOKEN}/rejoindre`);
    expect(postAuthDestination(session({ isNewUser: true }), cookies)).toBe("/bienvenue");
    expect(cookies.store.has(NEXT_COOKIE)).toBe(true);
    expect(postAuthDestination(session({ invitationToken: "inv1" }), cookies)).toBe("/rejoindre/inv1");
    expect(cookies.store.has(NEXT_COOKIE)).toBe(true);
    expect(postAuthDestination(session(), cookies)).toBe(`/p/${TOKEN}/rejoindre`);
    expect(cookies.store.has(NEXT_COOKIE)).toBe(false);
    expect(postAuthDestination(session(), cookies)).toBe("/a-faire");
  });
});

describe("lecture du formulaire de reponse a un sondage (membres et invites)", () => {
  const form = (entries: Array<[string, string]>) => {
    const f = new FormData();
    for (const [k, v] of entries) f.append(k, v);
    return f;
  };

  it("question a choix : une ou plusieurs options ; aucune option est refusee", () => {
    expect(parsePollAnswer(form([["choix", "o1"], ["choix", "o2"]]))).toEqual({ ok: true, reponses: [{ optionId: "o1" }, { optionId: "o2" }] });
    expect(parsePollAnswer(form([]))).toMatchObject({ ok: false });
    expect(parsePollAnswer(form([["choix", "../x"]]))).toMatchObject({ ok: false });
  });

  it("dates : une valeur par date, et le message dit PRECISEMENT celles qui manquent", () => {
    const ok = parsePollAnswer(form([["date", "d1"], ["date", "d2"], ["valeur_d1", "OUI"], ["valeur_d2", "SI_BESOIN"]]));
    expect(ok).toEqual({ ok: true, reponses: [{ optionId: "d1", valeur: "OUI" }, { optionId: "d2", valeur: "SI_BESOIN" }] });
    const missing = parsePollAnswer(form([["date", "d1"], ["date", "d2"], ["date", "d3"], ["valeur_d2", "NON"]]));
    expect(missing).toMatchObject({ ok: false, error: expect.stringContaining("date 1 et date 3") });
    expect(parsePollAnswer(form([["date", "d1"], ["valeur_d1", "PEUT-ETRE"]]))).toMatchObject({ ok: false });
  });
});
