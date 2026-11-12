import { describe, expect, it } from "vitest";
import { groupTabHref, parseGroupTab, requestsTitle, tabAccessibleName } from "../src/lib/groupTab";

describe("parseGroupTab : anciennes et nouvelles adresses", () => {
  it("sans paramètre ou inconnu : Projets, En cours", () => {
    expect(parseGroupTab(null)).toEqual({ tab: "projets", filter: "en-cours" });
    expect(parseGroupTab("n-importe-quoi")).toEqual({ tab: "projets", filter: "en-cours" });
    expect(parseGroupTab("")).toEqual({ tab: "projets", filter: "en-cours" });
  });
  it("?onglet=clos (ancien) -> Projets, filtre Clos", () => {
    expect(parseGroupTab("clos")).toEqual({ tab: "projets", filter: "clos" });
  });
  it("?onglet=participants (ancien) -> Membres", () => {
    expect(parseGroupTab("participants")).toEqual({ tab: "membres", filter: "en-cours" });
  });
  it("les nouveaux onglets", () => {
    expect(parseGroupTab("membres").tab).toBe("membres");
    expect(parseGroupTab("annonces").tab).toBe("annonces");
    expect(parseGroupTab("agenda").tab).toBe("agenda");
  });
  it("?filtre=clos ne s'applique qu'à Projets", () => {
    expect(parseGroupTab(null, "clos")).toEqual({ tab: "projets", filter: "clos" });
    expect(parseGroupTab("membres", "clos")).toEqual({ tab: "membres", filter: "en-cours" });
  });
});

describe("groupTabHref / tabAccessibleName", () => {
  it("construit des adresses valides", () => {
    expect(groupTabHref("g1", "projets")).toBe("/groupes/g1");
    expect(groupTabHref("g1", "projets", "clos")).toBe("/groupes/g1?filtre=clos");
    expect(groupTabHref("g1", "membres")).toBe("/groupes/g1?onglet=membres");
  });
  it("le compteur est lu dans le nom de l'onglet Membres, avec les accords", () => {
    expect(tabAccessibleName("Membres", 0)).toBe("Membres");
    expect(tabAccessibleName("Membres", 1)).toBe("Membres, 1 demande");
    expect(tabAccessibleName("Membres", 2)).toBe("Membres, 2 demandes");
    expect(tabAccessibleName("Projets", 2)).toBe("Projets");
  });
});

describe("requestsTitle", () => {
  it("accorde le mot demande", () => {
    expect(requestsTitle(1)).toBe("1 demande à traiter");
    expect(requestsTitle(2)).toBe("2 demandes à traiter");
  });
});
