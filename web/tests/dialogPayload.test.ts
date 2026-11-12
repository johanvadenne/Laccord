import { describe, expect, it } from "vitest";
import { parseDialogPayload } from "../src/lib/dialogPayload";
import { toFormState } from "../src/lib/formState";

describe("parseDialogPayload : jamais de cast aveugle sur la réponse du serveur", () => {
  it("accepte chaque forme connue", () => {
    expect(parseDialogPayload({ view: "groupe" })).toEqual({ view: "groupe" });
    expect(parseDialogPayload({ view: "projet", groupId: "g", groupName: "G" })).toEqual({ view: "projet", groupId: "g", groupName: "G" });
    expect(parseDialogPayload({ view: "sujet", projectId: "p", projectName: "P", needsValidation: true, closed: false })).toMatchObject({ view: "sujet", closed: false });
    expect(parseDialogPayload({ view: "refus", message: "non" })).toEqual({ view: "refus", message: "non" });
    expect(
      parseDialogPayload({
        view: "liste",
        rows: [{ key: "groupe", label: "Un groupe", href: "/groupes/nouveau" }],
        group: null,
        sujet: null,
        choose: null,
      }),
    ).toMatchObject({ view: "liste" });
  });

  it("invitations : normalise createdAt absent en null, refuse un lien mal formé", () => {
    const ok = parseDialogPayload({ view: "inviter", groupId: "g", groupName: "G", listFailed: false, invitations: [{ id: "i", url: "/rejoindre/x", expiresAt: null }] });
    expect(ok).toMatchObject({ view: "inviter", invitations: [{ id: "i", createdAt: null }] });
    expect(parseDialogPayload({ view: "inviter", groupId: "g", groupName: "G", listFailed: false, invitations: [{ id: 3 }] })).toBeNull();
    // Ancienne forme (un seul lien) : refusée, la boîte affiche une erreur au lieu de rester en « chargement ».
    expect(parseDialogPayload({ view: "inviter", groupId: "g", groupName: "G", listFailed: false, invitation: null })).toBeNull();
  });

  it("refuse une réponse 200 qui n'est pas la nôtre (objet d'erreur, vue inconnue, non-objet, champs manquants)", () => {
    for (const value of [null, undefined, "<html>", 42, [], {}, { error: "X", message: "x" }, { view: "inconnue" }, { view: "projet", groupId: "g" }, { view: "sujet", projectId: "p" }, { view: "liste", rows: "x" }]) {
      expect(parseDialogPayload(value)).toBeNull();
    }
  });
});

describe("toFormState : seules les clés textuelles connues passent", () => {
  it("garde le texte et le champ fautif, ignore le reste", () => {
    expect(toFormState({ name: "A", error: "x", field: "description", secret: "y", title: 3 })).toEqual({ name: "A", error: "x", field: "description" });
    expect(toFormState(null)).toEqual({});
    expect(toFormState({ field: "autre" })).toEqual({});
  });
});
