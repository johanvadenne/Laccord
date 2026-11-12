// @vitest-environment jsdom
//
// Tranche 8 : liste de l'accueil et ses états (fiche accueil, section 8) —
// aucun groupe, chargement, erreur avec « Réessayer », liste triée.
import "@testing-library/svelte/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import type { HomeGroupResponse } from "@laccord/api/contract";
import GroupList from "../../src/lib/components/GroupList.svelte";

afterEach(() => cleanup());

function groupe(id: string, over: Partial<HomeGroupResponse> = {}): HomeGroupResponse {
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

describe("GroupList — états", () => {
  it("aucun groupe : texte d'accueil et deux actions (rejoindre avec une invitation, créer un groupe)", () => {
    render(GroupList, { props: { groupes: [] } });
    expect(screen.getByText("Vous ne faites encore partie d'aucun groupe.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Rejoindre avec une invitation" }).getAttribute("href")).toBe("/rejoindre");
    expect(screen.getByRole("link", { name: "Créer un groupe" }).getAttribute("href")).toBe("/groupes/nouveau");
  });

  it("chargement : squelettes annoncés poliment, liste marquée occupée, aucune donnée factice", () => {
    render(GroupList, { props: { groupes: [], state: "loading" } });
    const busy = document.querySelector("[aria-busy='true']");
    expect(busy).not.toBeNull();
    expect(screen.getByRole("status").textContent).toContain("Chargement de vos groupes");
    expect(screen.queryByText("Vous ne faites encore partie d'aucun groupe.")).toBeNull();
  });

  it("erreur : message en role=alert et bouton « Réessayer » qui relance le chargement", async () => {
    const onretry = vi.fn();
    render(GroupList, { props: { groupes: [], state: "error", errorMessage: "Le serveur ne répond pas.", onretry } });
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Vos groupes n'ont pas pu être chargés.");
    expect(alert.textContent).toContain("Le serveur ne répond pas.");
    await fireEvent.click(screen.getByRole("link", { name: "Réessayer" }));
    expect(onretry).toHaveBeenCalledTimes(1);
  });

  it("liste : un bloc par groupe, dans l'ordre reçu, avec Monter/Descendre calculés sur les seuls épinglés", async () => {
    render(GroupList, {
      props: {
        groupes: [
          groupe("a", { epingle: true, positionEpingle: 0 }),
          groupe("b", { epingle: true, positionEpingle: 1 }),
          groupe("c"),
        ],
      },
    });
    const links = screen.getAllByRole("link").map((l) => l.getAttribute("href"));
    expect(links.filter((h) => h?.startsWith("/groupes/")).slice(0, 3)).toEqual(["/groupes/a", "/groupes/b", "/groupes/c"]);

    await fireEvent.click(screen.getByRole("button", { name: "Actions pour Groupe b" }));
    expect(screen.queryByRole("button", { name: "Descendre" })).toBeNull(); // dernier épinglé
    expect(screen.getByRole("button", { name: "Monter" })).toBeTruthy();
  });
});
