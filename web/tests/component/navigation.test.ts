// @vitest-environment jsdom
//
// Tranche 8 : navigation globale — fil d'Ariane, onglets du groupe, bouton « + »
// et cloche de notifications en direct (RGAA : repères, aria-current, annonces discrètes).
import "@testing-library/svelte/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { get } from "svelte/store";
import Breadcrumb from "../../src/lib/components/Breadcrumb.svelte";
import CreateMenu from "../../src/lib/components/CreateMenu.svelte";
import GroupTabs from "../../src/lib/components/GroupTabs.svelte";
import NotificationBell from "../../src/lib/components/NotificationBell.svelte";
import { announcedUnreadCount, setUnreadCount, unreadCount } from "../../src/lib/notificationsStream";

afterEach(() => cleanup());

describe("Breadcrumb — fil d'Ariane", () => {
  const items = [
    { label: "Accueil", href: "/a-faire" },
    { label: "Village du Lac", href: "/groupes/g1" },
    { label: "Aménagement", href: "/projets/p1" },
    { label: "Espace détente" },
  ];

  it("est un repère <nav> libellé, avec une liste ordonnée", () => {
    render(Breadcrumb, { props: { items } });
    const nav = screen.getByRole("navigation", { name: "Fil d'Ariane" });
    expect(nav.querySelector("ol")).not.toBeNull();
    // Tranche 18 : une seule ligne, deux éléments au plus (le parent direct puis la page courante).
    expect(nav.querySelectorAll("li")).toHaveLength(2);
  });

  it("les niveaux parents sont des liens ; la page courante est marquée aria-current=\"page\" et n'est pas un lien", () => {
    render(Breadcrumb, { props: { items } });
    expect(screen.getByRole("link", { name: "Aménagement" }).getAttribute("href")).toBe("/projets/p1");
    expect(screen.queryByRole("link", { name: "Accueil" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Village du Lac" })).toBeNull();
    const current = screen.getByText("Espace détente");
    expect(current.getAttribute("aria-current")).toBe("page");
    expect(current.closest("a")).toBeNull();
  });

  it("un fil de deux éléments garde le lien Accueil vers À faire", () => {
    render(Breadcrumb, { props: { items: items.slice(0, 2) } });
    expect(screen.getByRole("link", { name: "Accueil" }).getAttribute("href")).toBe("/a-faire");
  });

  it("ne rend rien sans éléments (page d'accueil)", () => {
    render(Breadcrumb, { props: { items: [] } });
    expect(screen.queryByRole("navigation")).toBeNull();
  });
});

describe("GroupTabs — onglets du groupe", () => {
  it("quatre onglets (Projets, Annonces, Agenda, Membres), navigation par liens ; l'onglet actif porte aria-current", () => {
    render(GroupTabs, { props: { groupId: "g1", active: "membres" } });
    const nav = screen.getByRole("navigation", { name: "Sections du groupe" });
    expect(nav).toBeTruthy();
    expect(screen.getByRole("link", { name: "Projets" }).getAttribute("href")).toBe("/groupes/g1");
    expect(screen.getByRole("link", { name: "Annonces" }).getAttribute("href")).toBe("/groupes/g1?onglet=annonces");
    expect(screen.getByRole("link", { name: "Agenda" }).getAttribute("href")).toBe("/groupes/g1?onglet=agenda");
    expect(screen.getByRole("link", { name: "Membres" }).getAttribute("href")).toBe("/groupes/g1?onglet=membres");
    expect(screen.getByRole("link", { name: "Membres" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Projets" }).getAttribute("aria-current")).toBeNull();
    expect(screen.queryByText("Participants")).toBeNull();
  });

  it("le compteur de demandes est lu dans le nom de l'onglet Membres (« Membres, 2 demandes »), pas ailleurs", () => {
    render(GroupTabs, { props: { groupId: "g1", active: "projets", requests: 2 } });
    expect(screen.getByRole("link", { name: "Membres, 2 demandes" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Projets" })).toBeTruthy();
  });

  it("sans demande (ou pour un non-administrateur, requests = 0) : aucun compteur", () => {
    render(GroupTabs, { props: { groupId: "g1", active: "projets", requests: 0 } });
    expect(screen.getByRole("link", { name: "Membres" })).toBeTruthy();
  });
});

describe("CreateMenu — bouton « + » (R-360)", () => {
  it("une seule option : le « + » ouvre directement la destination, sans menu intermédiaire", () => {
    render(CreateMenu, { props: { options: [{ label: "Proposer un sujet", href: "/projets/p1/sujets/nouveau" }] } });
    const link = screen.getByRole("link", { name: "Proposer un sujet" });
    expect(link.getAttribute("href")).toBe("/projets/p1/sujets/nouveau");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("plusieurs options : un bouton à libellé et aria-expanded ouvre la liste de liens", async () => {
    render(CreateMenu, {
      props: {
        options: [
          { label: "Nouveau projet", href: "/groupes/g1/projets/nouveau" },
          { label: "Proposer un sujet dans « Lac »", href: "/projets/p1/sujets/nouveau" },
        ],
        label: "Créer dans Village du Lac",
      },
    });
    const button = screen.getByRole("button", { name: "Créer dans Village du Lac" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    await fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("link", { name: "Nouveau projet" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Proposer un sujet dans « Lac »" })).toBeTruthy();
  });

  it("aucune option : rien n'est affiché", () => {
    render(CreateMenu, { props: { options: [] } });
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  listeners: Record<string, Array<(event: MessageEvent) => void>> = {};
  constructor(public url: string) {
    FakeEventSource.instances.push(this);
  }
  addEventListener(type: string, callback: (event: MessageEvent) => void): void {
    (this.listeners[type] ??= []).push(callback);
  }
  emit(type: string, payload: unknown): void {
    const event = { data: JSON.stringify(payload) } as MessageEvent;
    for (const callback of this.listeners[type] ?? []) callback(event);
  }
}

describe("NotificationBell — cloche en direct (SSE)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Le flux SSE est un singleton de module (une seule connexion par session de navigation) : la
    // première instance créée sert pour tous les tests de ce groupe, on ne la réinitialise donc pas.
    vi.stubGlobal("EventSource", FakeEventSource);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("affiche le compteur initial, avec un libellé accessible complet", async () => {
    setUnreadCount(0);
    render(NotificationBell, { props: { initialCount: 3 } });
    await act();
    const link = screen.getByRole("link", { name: "Notifications, 3 non lues" });
    expect(link.getAttribute("href")).toBe("/notifications");
  });

  it("un événement SSE met le compteur à jour sans recharger, et l'annonce discrète (role=status) est temporisée", async () => {
    render(NotificationBell, { props: { initialCount: 1 } });
    await act();
    expect(screen.getByRole("link", { name: "Notifications, 1 non lue" })).toBeTruthy();

    const source = FakeEventSource.instances[0]!;
    source.emit("notification", { unreadCount: 4 });
    await act();
    // Compteur visuel immédiat.
    expect(screen.getByRole("link", { name: "Notifications, 4 non lues" })).toBeTruthy();
    expect(get(unreadCount)).toBe(4);
    // Annonce : pas encore (debounce), puis une seule fois.
    expect(screen.getByRole("status").textContent).toContain("1 notification non lue");
    await vi.advanceTimersByTimeAsync(700);
    await act();
    expect(get(announcedUnreadCount)).toBe(4);
    expect(screen.getByRole("status").textContent).toContain("4 notifications non lues");
  });

  it("le focus n'est jamais déplacé par une mise à jour en direct", async () => {
    render(NotificationBell, { props: { initialCount: 0 } });
    await act();
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    outside.focus();
    FakeEventSource.instances[0]!.emit("notification", { unreadCount: 2 });
    await vi.advanceTimersByTimeAsync(700);
    await act();
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });

  it("au-delà de 99, la pastille affiche « 99+ » mais le libellé accessible garde le nombre exact", async () => {
    render(NotificationBell, { props: { initialCount: 150 } });
    await act();
    expect(screen.getByRole("link", { name: "Notifications, 150 non lues" }).textContent).toContain("99+");
  });
});
