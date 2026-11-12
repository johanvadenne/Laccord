import { describe, expect, it } from "vitest";
import type { HomeGroupResponse } from "@laccord/api/contract";
import { hasMeaningfulChange, mergeHomeUpdate, sameGroup } from "../src/lib/homeMerge";

function group(id: string, over: Partial<HomeGroupResponse> = {}): HomeGroupResponse {
  return {
    groupId: id,
    name: `Groupe ${id}`,
    type: "village",
    role: "MEMBRE",
    status: "ACTIF",
    epingle: false,
    positionEpingle: null,
    nouveautes: 0,
    actionsAttendues: 0,
    indicateur: { type: "AUCUN", compte: 0, affichage: "", texte: "" },
    ligneInfo: { type: "AUCUNE", texte: "Aucune nouveauté", echeance: null },
    derniereActiviteAt: null,
    ...over,
  };
}

describe("mergeHomeUpdate — R-222 : le contenu se met à jour tout de suite, l'ordre seulement au retour sur l'écran", () => {
  it("met à jour la ligne d'information et la bulle d'un bloc sans le déplacer", () => {
    const current = [group("a"), group("b"), group("c")];
    const fresh = [
      group("a"),
      group("b"),
      group("c", {
        nouveautes: 2,
        indicateur: { type: "NOUVEAUTE", compte: 2, affichage: "2", texte: "2 nouveautés" },
        ligneInfo: { type: "EVENEMENT", texte: "Nouvelle réponse", echeance: null },
      }),
    ];
    const result = mergeHomeUpdate(current, fresh);
    expect(result.items.map((g) => g.groupId)).toEqual(["a", "b", "c"]);
    expect(result.items[2]!.ligneInfo.texte).toBe("Nouvelle réponse");
    expect(result.items[2]!.indicateur.texte).toBe("2 nouveautés");
    expect(result.orderChanged).toBe(false);
  });

  it("un groupe qui remonte (action attendue) ne bouge pas : l'ordre est signalé comme changé", () => {
    const current = [group("a"), group("b"), group("c")];
    const fresh = [
      group("c", { actionsAttendues: 1, indicateur: { type: "ACTION", compte: 1, affichage: "1", texte: "1 action attendue" } }),
      group("a"),
      group("b"),
    ];
    const result = mergeHomeUpdate(current, fresh);
    expect(result.items.map((g) => g.groupId)).toEqual(["a", "b", "c"]);
    expect(result.items[2]!.actionsAttendues).toBe(1);
    expect(result.orderChanged).toBe(true);
  });

  it("un nouveau groupe n'est pas inséré sous les yeux de l'utilisateur : ordre changé, liste inchangée", () => {
    const current = [group("a")];
    const fresh = [group("new"), group("a")];
    const result = mergeHomeUpdate(current, fresh);
    expect(result.items.map((g) => g.groupId)).toEqual(["a"]);
    expect(result.orderChanged).toBe(true);
  });

  it("un groupe disparu reste affiché jusqu'au rafraîchissement, et l'ordre est signalé comme changé", () => {
    const current = [group("a"), group("b")];
    const fresh = [group("a")];
    const result = mergeHomeUpdate(current, fresh);
    expect(result.items.map((g) => g.groupId)).toEqual(["a", "b"]);
    expect(result.orderChanged).toBe(true);
  });

  it("aucun changement : même liste, pas de changement d'ordre", () => {
    const current = [group("a"), group("b")];
    const result = mergeHomeUpdate(current, [group("a"), group("b")]);
    expect(result.orderChanged).toBe(false);
    expect(result.items).toHaveLength(2);
  });
});

describe("sameGroup / hasMeaningfulChange — comparaison par champs", () => {
  it("deux blocs identiques sont égaux, quel que soit l'objet", () => {
    expect(sameGroup(group("a"), group("a"))).toBe(true);
    expect(sameGroup(group("a"), group("a", { nouveautes: 1 }))).toBe(false);
    expect(sameGroup(group("a"), group("a", { ligneInfo: { type: "EVENEMENT", texte: "x", echeance: null } }))).toBe(false);
    expect(sameGroup(group("a"), group("a", { indicateur: { type: "ACTION", compte: 1, affichage: "1", texte: "1 action attendue" } }))).toBe(false);
  });

  it("un simple changement de dernière activité n'est pas un changement à annoncer", () => {
    const before = [group("a", { derniereActiviteAt: "2026-10-15T10:00:00.000Z" })];
    const after = [group("a", { derniereActiviteAt: "2026-10-16T10:00:00.000Z" })];
    expect(sameGroup(before[0]!, after[0]!)).toBe(false);
    expect(hasMeaningfulChange(before, after)).toBe(false);
  });

  it("un changement de contenu visible (ligne d'information, bulle, statut, nom) est à annoncer ; la liste de longueur différente aussi", () => {
    expect(hasMeaningfulChange([group("a")], [group("a", { nouveautes: 3 })])).toBe(true);
    expect(hasMeaningfulChange([group("a")], [group("a", { name: "Autre" })])).toBe(true);
    expect(hasMeaningfulChange([group("a")], [group("a"), group("b")])).toBe(true);
    expect(hasMeaningfulChange([group("a")], [group("a")])).toBe(false);
  });
});
