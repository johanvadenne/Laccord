import { describe, expect, it } from "vitest";
import { readFormValues, toCreateBody, toUpdateBody, type AnnouncementFormValues } from "../src/lib/announcementForm";
import { LEVEL_COLORS } from "../src/lib/announcements";
import { contrastRatio } from "../src/lib/format";

function values(over: Partial<AnnouncementFormValues> = {}): AnnouncementFormValues {
  return {
    titre: "Coupure d'eau",
    texte: "Jeudi de 8 h a 12 h.",
    niveau: "INFORMATION",
    projectId: "",
    publish: "now",
    publishAtLocal: "",
    endMode: "date",
    endsAtLocal: "2026-11-01T10:00",
    readConfirmationRequired: false,
    ...over,
  };
}

describe("lecture du formulaire", () => {
  it("valeurs par defaut sures pour un champ absent ou invalide", () => {
    const form = new FormData();
    form.set("niveau", "CRITIQUE");
    form.set("publish", "plus-tard");
    const v = readFormValues(form);
    expect(v).toMatchObject({ niveau: "INFORMATION", publish: "now", endMode: "date", readConfirmationRequired: false, titre: "", projectId: "" });
  });

  it("case a cocher et choix reconnus", () => {
    const form = new FormData();
    form.set("niveau", "URGENT");
    form.set("publish", "later");
    form.set("endMode", "none");
    form.set("readConfirmationRequired", "on");
    expect(readFormValues(form)).toMatchObject({ niveau: "URGENT", publish: "later", endMode: "none", readConfirmationRequired: true });
  });
});

describe("corps de creation", () => {
  it("convertit les dates de Paris en UTC et rattache au groupe par defaut (null)", () => {
    const built = toCreateBody(values({ publish: "later", publishAtLocal: "2026-10-20T09:00" }), false);
    expect(built.ok && built.body).toMatchObject({
      titre: "Coupure d'eau",
      projectId: null,
      publishAt: "2026-10-20T07:00:00.000Z",
      endsAt: "2026-11-01T09:00:00.000Z",
      confirmeUrgent: undefined,
    });
  });

  it("sans date de fin : endsAt null ; publication immediate : pas de publishAt", () => {
    const built = toCreateBody(values({ endMode: "none" }), false);
    expect(built.ok && built.body.endsAt).toBeNull();
    expect(built.ok && built.body.publishAt).toBeUndefined();
  });

  it("transmet la confirmation d'annonce urgente", () => {
    const built = toCreateBody(values({ niveau: "URGENT" }), true);
    expect(built.ok && built.body.confirmeUrgent).toBe(true);
  });

  it("erreurs lisibles : titre, texte, longueurs, dates", () => {
    expect(toCreateBody(values({ titre: "   " }), false)).toEqual({ ok: false, error: "Le titre est obligatoire." });
    expect(toCreateBody(values({ texte: "" }), false)).toEqual({ ok: false, error: "Le texte est obligatoire." });
    expect(toCreateBody(values({ titre: "x".repeat(121) }), false)).toMatchObject({ ok: false });
    expect(toCreateBody(values({ texte: "y".repeat(5001) }), false)).toMatchObject({ ok: false });
    expect(toCreateBody(values({ endsAtLocal: "" }), false)).toMatchObject({ ok: false, error: expect.stringContaining("date de fin") });
    expect(toCreateBody(values({ publish: "later", publishAtLocal: "n'importe quoi" }), false)).toMatchObject({
      ok: false,
      error: expect.stringContaining("publication"),
    });
  });
});

describe("corps de modification", () => {
  it("la date de publication n'est envoyee que pour une annonce programmee", () => {
    const published = toUpdateBody(values({ publish: "later", publishAtLocal: "2026-10-20T09:00" }), { reschedulable: false, confirmeUrgent: false });
    expect(published.ok && published.body.publishAt).toBeUndefined();
    const scheduled = toUpdateBody(values({ publish: "later", publishAtLocal: "2026-10-20T09:00" }), { reschedulable: true, confirmeUrgent: false });
    expect(scheduled.ok && scheduled.body.publishAt).toBe("2026-10-20T07:00:00.000Z");
  });

  it("« publier maintenant » sur une programmee envoie une date passee que l'API ramene a l'instant present", () => {
    const now = toUpdateBody(values({ publish: "now" }), { reschedulable: true, confirmeUrgent: false });
    expect(now.ok && new Date(now.body.publishAt ?? "").getTime()).toBe(0);
  });
});

describe("couleurs des niveaux : contraste du texte >= 4,5:1", () => {
  for (const [level, colors] of Object.entries(LEVEL_COLORS)) {
    it(`${level} : texte sur fond`, () => {
      expect(contrastRatio(colors.fg, colors.bg)).toBeGreaterThanOrEqual(4.5);
    });
  }
  it("la bordure atteint 3:1 sur le fond blanc (composant graphique)", () => {
    for (const colors of Object.values(LEVEL_COLORS)) {
      expect(contrastRatio(colors.border, "#ffffff")).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("caracteres non autorisés (EVAL-1, SEC-m3)", () => {
  it("NUL, surrogate isole ou saut de ligne dans le titre : message avant tout appel", () => {
    for (const titre of ["a\u0000b", "a\ud800b", "a\nb", "a\u{2028}b"]) {
      const built = toCreateBody(values({ titre }), false);
      expect(built.ok, JSON.stringify(titre)).toBe(false);
    }
  });

  it("NUL ou surrogate isole dans le texte refuse, saut de ligne accepte", () => {
    expect(toCreateBody(values({ texte: "a\u0000b" }), false).ok).toBe(false);
    expect(toUpdateBody(values({ texte: "a\udc00b" }), { reschedulable: false, confirmeUrgent: false }).ok).toBe(false);
    expect(toCreateBody(values({ texte: "ligne 1\nligne 2" }), false).ok).toBe(true);
  });
});
