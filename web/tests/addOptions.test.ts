import { describe, expect, it } from "vitest";
import { addHrefFor, buildAddRows, defaultProject, parseDialogHref, type AddGroupContext, type AddProject } from "../src/lib/addOptions";

const P = (id: string, over: Partial<AddProject> = {}): AddProject => ({ id, name: `Projet ${id}`, actionsAttendues: 0, createdAt: "2026-10-01T00:00:00.000Z", ...over });
const ctx = (role: AddGroupContext["role"], projects: AddProject[], projectId: string | null = null): AddGroupContext => ({
  groupId: "g1",
  groupName: "Amis",
  role,
  openProjects: projects,
  projectId,
});
const keys = (rows: ReturnType<typeof buildAddRows>) => rows.map((r) => r.key);

describe("buildAddRows : lignes par contexte et par rôle", () => {
  it("hors contexte de groupe : seulement « Un groupe » et « Rejoindre un groupe »", () => {
    const rows = buildAddRows(null);
    expect(keys(rows)).toEqual(["groupe", "rejoindre"]);
    expect(rows.map((r) => r.href)).toEqual(["/groupes/nouveau", "/rejoindre"]);
  });

  it("administrateur : sujet, projet, annonce, événement, sondage, puis groupe et rejoindre", () => {
    expect(keys(buildAddRows(ctx("ADMINISTRATEUR", [P("p1")])))).toEqual(["sujet", "projet", "annonce", "evenement", "sondage", "groupe", "rejoindre"]);
  });

  it("modérateur : mêmes lignes que l'administrateur pour l'ajout (pas d'administration du groupe ici)", () => {
    expect(keys(buildAddRows(ctx("MODERATEUR", [P("p1")])))).toEqual(["sujet", "projet", "annonce", "evenement", "sondage", "groupe", "rejoindre"]);
  });

  it("membre simple : « Un sujet » et « Proposer un événement » seulement (projet, annonce, sondage ABSENTS)", () => {
    const rows = buildAddRows(ctx("MEMBRE", [P("p1")]));
    expect(keys(rows)).toEqual(["sujet", "evenement", "groupe", "rejoindre"]);
    expect(rows.find((r) => r.key === "evenement")!.label).toBe("Proposer un événement");
    expect(rows.some((r) => r.href.includes("/projets/nouveau") || r.href.includes("annonces") || r.href.includes("sondages"))).toBe(false);
  });

  it("administrateur : « Un événement » (création), pas « Proposer »", () => {
    expect(buildAddRows(ctx("ADMINISTRATEUR", [])).find((r) => r.key === "evenement")!.label).toBe("Un événement");
  });

  it("aucun projet ouvert : la ligne « Un sujet » est absente pour tous les rôles", () => {
    for (const role of ["MEMBRE", "MODERATEUR", "ADMINISTRATEUR"] as const) {
      expect(keys(buildAddRows(ctx(role, [])))).not.toContain("sujet");
    }
  });

  it("un seul projet ouvert : « Un sujet » mène directement à sa page de proposition", () => {
    expect(buildAddRows(ctx("MEMBRE", [P("p9")])).find((r) => r.key === "sujet")).toMatchObject({ href: "/projets/p9/sujets/nouveau" });
  });

  it("plusieurs projets ouverts : « Un sujet » demande le projet (page de repli ?choisir=sujet)", () => {
    const row = buildAddRows(ctx("MEMBRE", [P("p1"), P("p2")])).find((r) => r.key === "sujet")!;
    expect(row.chooseProject).toBe(true);
    expect(row.href).toBe("/ajouter?groupe=g1&choisir=sujet");
  });

  it("contexte projet : « Un sujet » présélectionne ce projet et les pages d'annonce, d'événement et de sondage reçoivent ?projet=", () => {
    const rows = buildAddRows(ctx("ADMINISTRATEUR", [P("p1"), P("p2")], "p2"));
    expect(rows.find((r) => r.key === "sujet")).toMatchObject({ href: "/projets/p2/sujets/nouveau" });
    expect(rows.find((r) => r.key === "sujet")!.chooseProject).toBeUndefined();
    expect(rows.find((r) => r.key === "annonce")!.href).toBe("/groupes/g1/annonces/nouvelle?projet=p2");
    expect(rows.find((r) => r.key === "evenement")!.href).toBe("/groupes/g1/evenements/nouveau?projet=p2");
    expect(rows.find((r) => r.key === "sondage")!.href).toBe("/groupes/g1/sondages/nouveau?projet=p2");
  });

  it("aucune destination de l'ancien « + » n'est perdue (projet, annonce, événement, sondage, sujet)", () => {
    const hrefs = buildAddRows(ctx("ADMINISTRATEUR", [P("p1")])).map((r) => r.href);
    expect(hrefs).toEqual(
      expect.arrayContaining([
        "/groupes/g1/projets/nouveau",
        "/groupes/g1/annonces/nouvelle",
        "/groupes/g1/evenements/nouveau",
        "/groupes/g1/sondages/nouveau",
        "/projets/p1/sujets/nouveau",
      ]),
    );
  });

  it("libellés de 4 mots au plus", () => {
    for (const role of ["MEMBRE", "ADMINISTRATEUR"] as const) {
      for (const row of buildAddRows(ctx(role, [P("p1"), P("p2")]))) expect(row.label.split(/\s+/).length).toBeLessThanOrEqual(4);
    }
  });
});

describe("defaultProject", () => {
  it("préfère le projet qui a une action attendue, sinon le plus récent", () => {
    expect(defaultProject([P("a", { createdAt: "2026-10-05T00:00:00Z" }), P("b", { actionsAttendues: 2, createdAt: "2026-09-01T00:00:00Z" })])!.id).toBe("b");
    expect(defaultProject([P("a", { createdAt: "2026-10-05T00:00:00Z" }), P("b", { createdAt: "2026-09-01T00:00:00Z" })])!.id).toBe("a");
    expect(defaultProject([])).toBeNull();
  });
});

describe("parseDialogHref", () => {
  it("reconnaît les liens qui ouvrent une boîte", () => {
    expect(parseDialogHref("/ajouter")).toEqual({ kind: "liste", groupId: null, projectId: null, direct: null });
    expect(parseDialogHref("/ajouter?groupe=g1")).toEqual({ kind: "liste", groupId: "g1", projectId: null, direct: null });
    expect(parseDialogHref("/ajouter?groupe=g1&ajout=annonce")).toEqual({ kind: "liste", groupId: "g1", projectId: null, direct: "annonce" });
    expect(parseDialogHref("/ajouter?groupe=g1&ajout=n-importe-quoi")).toEqual({ kind: "liste", groupId: "g1", projectId: null, direct: null });
    expect(parseDialogHref("/ajouter?projet=p1")).toEqual({ kind: "liste", groupId: null, projectId: "p1", direct: null });
    expect(parseDialogHref("/groupes/nouveau")).toEqual({ kind: "groupe" });
    expect(parseDialogHref("/groupes/g1/projets/nouveau")).toEqual({ kind: "projet", groupId: "g1" });
    expect(parseDialogHref("/projets/p1/sujets/nouveau")).toEqual({ kind: "sujet", projectId: "p1" });
    expect(parseDialogHref("/groupes/g1/inviter")).toEqual({ kind: "inviter", groupId: "g1" });
    // Pages de création : la boîte ouvre le même formulaire.
    expect(parseDialogHref("/groupes/g1/annonces/nouvelle")).toEqual({ kind: "annonce", groupId: "g1", projectId: null });
    expect(parseDialogHref("/groupes/g1/annonces/nouvelle?projet=p1")).toEqual({ kind: "annonce", groupId: "g1", projectId: "p1" });
    expect(parseDialogHref("/groupes/g1/evenements/nouveau")).toEqual({ kind: "evenement", groupId: "g1", projectId: null });
    expect(parseDialogHref("/groupes/g1/sondages/nouveau")).toEqual({ kind: "sondage", groupId: "g1", projectId: null });
  });

  it("ignore les autres liens et les adresses d'un autre site", () => {
    expect(parseDialogHref("/groupes/g1")).toBeNull();
    expect(parseDialogHref("/groupes/g1/annonces")).toBeNull();
    expect(parseDialogHref("/groupes/g1/annonces/a1/modifier")).toBeNull();
    expect(parseDialogHref("https://exemple.test/ajouter")).toBeNull();
    expect(parseDialogHref("//exemple.test/groupes/nouveau")).toBeNull();
  });
});

describe("addHrefFor", () => {
  it("passe le projet de l'adresse, sinon le groupe courant, sinon rien", () => {
    expect(addHrefFor("/projets/p1", "g1")).toBe("/ajouter?projet=p1");
    expect(addHrefFor("/projets/p1/sujets/nouveau", null)).toBe("/ajouter?projet=p1");
    expect(addHrefFor("/groupes/g1", "g1")).toBe("/ajouter?groupe=g1");
    expect(addHrefFor("/sujets/s1", "g1")).toBe("/ajouter?groupe=g1");
    expect(addHrefFor("/a-faire", null)).toBe("/ajouter");
  });

  it("onglets Annonces et Agenda du groupe : le formulaire du type s'ouvre directement (H3)", () => {
    const q = (s: string) => new URLSearchParams(s);
    expect(addHrefFor("/groupes/g1", "g1", q("onglet=annonces"))).toBe("/ajouter?groupe=g1&ajout=annonce");
    expect(addHrefFor("/groupes/g1", "g1", q("onglet=agenda"))).toBe("/ajouter?groupe=g1&ajout=evenement");
    expect(addHrefFor("/groupes/g1", "g1", q("onglet=agenda&vue=sondages"))).toBe("/ajouter?groupe=g1&ajout=sondage");
    // Ailleurs (onglet Projets, autre page du groupe, valeur inconnue) : la liste.
    expect(addHrefFor("/groupes/g1", "g1", q("onglet=membres"))).toBe("/ajouter?groupe=g1");
    expect(addHrefFor("/groupes/g1/annonces", "g1", q("onglet=annonces"))).toBe("/ajouter?groupe=g1");
  });
});
