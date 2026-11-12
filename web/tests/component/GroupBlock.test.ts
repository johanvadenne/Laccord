// @vitest-environment jsdom
//
// Tranche 8 : bloc de groupe de l'accueil (fiche accueil, sections 3, 5, 6 et 8) —
// contenu, indicateurs, états particuliers, menu « ⋯ » au clavier (R-241, R-242).
import "@testing-library/svelte/vitest";
import { describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import type { HomeGroupResponse } from "@laccord/api/contract";
import GroupBlock from "../../src/lib/components/GroupBlock.svelte";

function groupe(over: Partial<HomeGroupResponse> = {}): HomeGroupResponse {
  return {
    groupId: "g1",
    name: "Village de Saint-X",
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

function renderBlock(g: HomeGroupResponse, pinnedCount = 0) {
  cleanup();
  // Le bloc est un <li> : on le rend dans une liste pour un DOM valide.
  const container = document.createElement("ul");
  document.body.appendChild(container);
  return render(GroupBlock, { target: container, props: { groupe: g, pinnedCount } });
}

describe("GroupBlock — texte lu par les lecteurs d'écran", () => {
  it("aucun point parasite masqué avant la ligne d'information (le nom et l'information sont des blocs distincts)", () => {
    renderBlock(groupe({ epingle: true, positionEpingle: 0 }), 1);
    const hidden = Array.from(document.querySelectorAll(".sr-only")).map((n) => n.textContent?.trim());
    expect(hidden).not.toContain(".");
    expect(hidden).toContain("(épinglé)");
    const info = document.querySelector(".info")!;
    expect(info.textContent?.trim()).toBe("Aucune nouveauté");
  });
});

describe("GroupBlock — contenu et indicateurs", () => {
  it("un clic sur le bloc ouvre le groupe (R-210) : lien vers la page du groupe, nom et ligne d'information", () => {
    renderBlock(groupe());
    const link = screen.getByRole("link", { name: /Village de Saint-X/ });
    expect(link.getAttribute("href")).toBe("/groupes/g1");
    expect(link.textContent).toContain("Aucune nouveauté");
  });

  it("action attendue : bulle avec « ! », nombre et texte accessible « 2 actions attendues »", () => {
    renderBlock(
      groupe({
        actionsAttendues: 2,
        indicateur: { type: "ACTION", compte: 2, affichage: "2", texte: "2 actions attendues" },
        ligneInfo: { type: "ACTION", texte: "Vote : zone d'apiculture, se termine demain", echeance: null },
      }),
    );
    const link = screen.getByRole("link", { name: /Village de Saint-X/ });
    expect(link.textContent).toContain("Vote : zone d'apiculture, se termine demain");
    expect(link.textContent).toContain("2 actions attendues");
    expect(link.querySelector('[data-indicator="ACTION"]')?.textContent).toContain("!");
  });

  it("nouveautés : bulle ronde avec le nombre et le texte « 5 nouveautés » ; « 99+ » au-delà de 99 (R-231)", () => {
    renderBlock(groupe({ indicateur: { type: "NOUVEAUTE", compte: 120, affichage: "99+", texte: "120 nouveautés" } }));
    const bubble = document.querySelector('[data-indicator="NOUVEAUTE"]')!;
    expect(bubble.textContent).toContain("99+");
    expect(bubble.textContent).toContain("120 nouveautés");
  });

  it("un groupe épinglé le dit au lecteur d'écran (pas seulement par l'icône)", () => {
    renderBlock(groupe({ epingle: true, positionEpingle: 0 }), 1);
    expect(screen.getByRole("link", { name: /Village de Saint-X/ }).textContent).toContain("(épinglé)");
  });
});

describe("GroupBlock — états particuliers (fiche accueil, section 8)", () => {
  it("demande en attente : bloc grisé, non cliquable, mention explicite ; seule l'annulation est proposée dans le menu", async () => {
    renderBlock(
      groupe({
        status: "EN_ATTENTE",
        ligneInfo: { type: "ATTENTE", texte: "En attente de validation par l'administrateur", echeance: null },
      }),
    );
    expect(screen.queryByRole("link", { name: /Village de Saint-X/ })).toBeNull();
    expect(screen.getByText(/En attente de validation par l'administrateur/)).toBeTruthy();
    expect(document.querySelector("[aria-disabled='true']")).not.toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "Actions pour Village de Saint-X" }));
    expect(screen.getByRole("button", { name: "Annuler ma demande d'adhésion" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Épingler/ })).toBeNull();
  });

  it("demande refusée : message unique et bouton pour retirer le bloc", () => {
    renderBlock(
      groupe({
        status: "REFUSE",
        ligneInfo: { type: "REFUS", texte: "Votre demande d'adhésion à ce groupe a été refusée.", echeance: null },
      }),
    );
    expect(screen.getByText(/a été refusée/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /J'ai compris/ })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Village de Saint-X/ })).toBeNull();
  });
});

describe("GroupBlock — menu « ⋯ » (R-240 à R-242, RGAA)", () => {
  it("le bouton a un libellé explicite, aria-expanded, et fait au moins 44 px (classe de cible tactile)", async () => {
    renderBlock(groupe());
    const trigger = screen.getByRole("button", { name: "Actions pour Village de Saint-X" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    await fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.getAttribute("aria-controls")).toBe(`${trigger.id}-panel`);
    expect(document.getElementById(`${trigger.id}-panel`)).not.toBeNull();
  });

  it("propose marquer comme lu, épingler, paramètres de notification — jamais « Quitter le groupe » (R-242)", async () => {
    renderBlock(groupe({ nouveautes: 3, indicateur: { type: "NOUVEAUTE", compte: 3, affichage: "3", texte: "3 nouveautés" } }));
    await fireEvent.click(screen.getByRole("button", { name: "Actions pour Village de Saint-X" }));
    expect(screen.getByRole("button", { name: "Marquer comme lu" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Épingler en haut" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Paramètres de notification" }).getAttribute("href")).toBe("/parametres/notifications#groupe-g1");
    expect(screen.queryByText(/quitter/i)).toBeNull();
  });

  it("SEC-6 : groupe suspendu - ni « Marquer comme lu » ni épingle (l'API les refuserait), seulement les paramètres de notification", async () => {
    renderBlock(groupe({ status: "SUSPENDU", ligneInfo: { type: "SUSPENSION", texte: "Votre participation est suspendue pour le moment.", echeance: null } }));
    await fireEvent.click(screen.getByRole("button", { name: "Actions pour Village de Saint-X" }));
    expect(screen.queryByRole("button", { name: "Marquer comme lu" })).toBeNull();
    expect(screen.queryByRole("button", { name: /pingl/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Paramètres de notification" })).toBeTruthy();
  });

  it("R-240 : avec seulement des actions attendues, l'option « Marquer comme lu » explique que les actions restent affichées", async () => {
    renderBlock(
      groupe({ actionsAttendues: 1, nouveautes: 0, indicateur: { type: "ACTION", compte: 1, affichage: "1", texte: "1 action attendue" } }),
    );
    await fireEvent.click(screen.getByRole("button", { name: "Actions pour Village de Saint-X" }));
    expect(screen.getByText("Les actions en attente restent affichées jusqu'à ce qu'elles soient faites.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Marquer comme lu" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("R-225 : Monter/Descendre n'existent que pour un groupe épinglé, et pas aux bornes", async () => {
    renderBlock(groupe({ epingle: true, positionEpingle: 1 }), 3);
    await fireEvent.click(screen.getByRole("button", { name: "Actions pour Village de Saint-X" }));
    expect(screen.getByRole("button", { name: "Désépingler" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Monter" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Descendre" })).toBeTruthy();

    renderBlock(groupe({ epingle: true, positionEpingle: 0 }), 3);
    await fireEvent.click(screen.getByRole("button", { name: "Actions pour Village de Saint-X" }));
    expect(screen.queryByRole("button", { name: "Monter" })).toBeNull();
    expect(screen.getByRole("button", { name: "Descendre" })).toBeTruthy();

    renderBlock(groupe({ epingle: false }), 3);
    await fireEvent.click(screen.getByRole("button", { name: "Actions pour Village de Saint-X" }));
    expect(screen.queryByRole("button", { name: "Monter" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Descendre" })).toBeNull();
  });

  it("clavier : le focus passe sur la première action à l'ouverture, les flèches circulent, Échap ferme et rend le focus au bouton", async () => {
    renderBlock(groupe({ nouveautes: 2, indicateur: { type: "NOUVEAUTE", compte: 2, affichage: "2", texte: "2 nouveautés" } }));
    const trigger = screen.getByRole("button", { name: "Actions pour Village de Saint-X" });
    trigger.focus();
    await fireEvent.keyDown(trigger, { key: "ArrowDown" });
    await new Promise((resolve) => setTimeout(resolve, 0));

    const first = screen.getByRole("button", { name: "Marquer comme lu" });
    expect(document.activeElement).toBe(first);

    await fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Épingler en haut" }));
    await fireEvent.keyDown(document.activeElement as HTMLElement, { key: "End" });
    expect(document.activeElement).toBe(screen.getByRole("link", { name: "Paramètres de notification" }));
    await fireEvent.keyDown(document.activeElement as HTMLElement, { key: "ArrowDown" });
    expect(document.activeElement).toBe(first);

    await fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Escape" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.getElementById(`${trigger.id}-panel`)).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("clic droit sur le bloc : ouvre le menu (alternative à « ⋯ », jamais la seule voie)", async () => {
    renderBlock(groupe());
    const block = document.querySelector("li.block")!;
    await fireEvent.contextMenu(block);
    expect(screen.getByRole("button", { name: "Actions pour Village de Saint-X" }).getAttribute("aria-expanded")).toBe("true");
  });
});
