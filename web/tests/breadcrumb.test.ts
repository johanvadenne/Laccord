import { describe, expect, it } from "vitest";
import { crumbsForGroupPage, crumbsForProjectPage, crumbsForSujetPage, subpageLabelForSujet } from "../src/lib/breadcrumb";

describe("fil d'Ariane — Accueil > Groupe > Projet > Sujet", () => {
  it("page du groupe : Accueil (lien) > Groupe (page courante, sans lien)", () => {
    expect(crumbsForGroupPage({ id: "g1", name: "Village du Lac" })).toEqual([
      { label: "Accueil", href: "/a-faire" },
      { label: "Village du Lac" },
    ]);
  });

  it("une sous-page du groupe : le groupe devient un lien, la page courante est la dernière", () => {
    expect(crumbsForGroupPage({ id: "g1", name: "Village du Lac" }, "Paramètres")).toEqual([
      { label: "Accueil", href: "/a-faire" },
      { label: "Village du Lac", href: "/groupes/g1" },
      { label: "Paramètres" },
    ]);
  });

  it("page projet : Accueil > Groupe > Projet", () => {
    expect(crumbsForProjectPage({ id: "g1", name: "Village du Lac" }, { id: "p1", name: "Aménagement" })).toEqual([
      { label: "Accueil", href: "/a-faire" },
      { label: "Village du Lac", href: "/groupes/g1" },
      { label: "Aménagement" },
    ]);
  });

  it("page sujet : Accueil > Groupe > Projet > Sujet ; sous-page : le sujet devient un lien", () => {
    const group = { id: "g1", name: "Village du Lac" };
    const project = { id: "p1", name: "Aménagement" };
    const sujet = { id: "s1", title: "Espace détente" };
    expect(crumbsForSujetPage(group, project, sujet)).toEqual([
      { label: "Accueil", href: "/a-faire" },
      { label: "Village du Lac", href: "/groupes/g1" },
      { label: "Aménagement", href: "/projets/p1" },
      { label: "Espace détente" },
    ]);
    expect(crumbsForSujetPage(group, project, sujet, "Compte rendu").slice(2)).toEqual([
      { label: "Aménagement", href: "/projets/p1" },
      { label: "Espace détente", href: "/sujets/s1" },
      { label: "Compte rendu" },
    ]);
  });

  it("sans nom de groupe connu (accès retiré), le fil reste cohérent", () => {
    expect(crumbsForGroupPage({ id: "g1", name: "" })[1]).toEqual({ label: "Groupe" });
  });
});

describe("subpageLabelForSujet — libellé de la sous-page selon l'adresse", () => {
  it("reconnaît les sous-pages d'un sujet", () => {
    expect(subpageLabelForSujet("/sujets/s1")).toBeNull();
    expect(subpageLabelForSujet("/sujets/s1/compte-rendu")).toBe("Compte rendu");
    expect(subpageLabelForSujet("/sujets/s1/points-accord")).toBe("Points d'accord");
    expect(subpageLabelForSujet("/sujets/s1/vote-final")).toBe("Vote final");
    expect(subpageLabelForSujet("/sujets/s1/realisation")).toBe("Réalisation");
    expect(subpageLabelForSujet("/sujets/s1/realisation/t1")).toBe("Tâche");
    expect(subpageLabelForSujet("/sujets/s1/choix/c1")).toBe("Choix à faire");
    expect(subpageLabelForSujet("/sujets/s1/problemes/p1")).toBe("Problème à résoudre");
    expect(subpageLabelForSujet("/sujets/s1/questions/q1")).toBe("Question");
  });
});

describe("sous-pages du groupe et du projet", () => {
  it("reconnaît les sous-pages d'un groupe", async () => {
    const { subpageLabelForGroup } = await import("../src/lib/breadcrumb");
    expect(subpageLabelForGroup("/groupes/g1")).toBeNull();
    expect(subpageLabelForGroup("/groupes/g1/inviter")).toBe("Inviter des membres");
    expect(subpageLabelForGroup("/groupes/g1/membres")).toBe("Demandes d'adhésion");
    expect(subpageLabelForGroup("/groupes/g1/parametres")).toBe("Paramètres");
    expect(subpageLabelForGroup("/groupes/g1/moderation")).toBe("Centre de modération");
    expect(subpageLabelForGroup("/groupes/g1/mes-sanctions")).toBe("Mes sanctions");
    expect(subpageLabelForGroup("/groupes/g1/quitter")).toBe("Quitter le groupe");
    expect(subpageLabelForGroup("/groupes/g1/projets/nouveau")).toBe("Nouveau projet");
  });

  it("reconnaît les sous-pages d'un projet", async () => {
    const { subpageLabelForProject } = await import("../src/lib/breadcrumb");
    expect(subpageLabelForProject("/projets/p1")).toBeNull();
    expect(subpageLabelForProject("/projets/p1/sujets/nouveau")).toBe("Proposer un sujet");
    expect(subpageLabelForProject("/projets/p1/cloturer")).toBe("Clore le projet");
    expect(subpageLabelForProject("/projets/p1/rouvrir")).toBe("Rouvrir le projet");
  });
});
