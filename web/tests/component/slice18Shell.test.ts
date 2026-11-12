// @vitest-environment jsdom
//
// Tranche 18 : barre haute, menus natifs, colonne des groupes, pied de page.
import "@testing-library/svelte/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("$app/navigation", () => ({ afterNavigate: () => undefined, invalidateAll: async () => undefined }));
vi.mock("$app/state", () => ({ page: { data: { user: { preferences: {} } }, url: new URL("http://localhost/a-faire") } }));
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import TopBar from "../../src/lib/components/TopBar.svelte";
import SideNav from "../../src/lib/components/SideNav.svelte";
import { actionsText, type NavData } from "../../src/lib/nav";

class FakeEventSource {
  addEventListener() {}
  close() {}
}
(globalThis as unknown as { EventSource: unknown }).EventSource = FakeEventSource;

afterEach(() => cleanup());

const bubble = (n: number) => ({ type: n ? ("ACTION" as const) : ("AUCUN" as const), compte: n, affichage: String(n), texte: actionsText(n) });
const NAV: NavData = {
  groupes: [
    { groupId: "g1", name: "Amis de Montclair", epingle: true, actions: 3, texte: actionsText(3), indicateur: bubble(3) },
    { groupId: "g2", name: "Comité des fêtes", epingle: false, actions: 0, texte: "", indicateur: bubble(0) },
  ],
  actions: 3,
  failed: false,
};
const USER = { name: "Camille Roux", email: "c@example.test" };

function bar(nav: NavData = NAV, pathname = "/a-faire") {
  return render(TopBar, { props: { user: USER, unreadCount: 2, nav, pathname } });
}

describe("barre haute", () => {
  it("logo vers À faire, navigation principale nommée, pastille lue « 3 actions attendues »", () => {
    bar();
    expect(screen.getByRole("link", { name: /Laccord/ }).getAttribute("href")).toBe("/a-faire");
    const nav = screen.getByRole("navigation", { name: "Navigation principale" });
    const todo = Array.from(nav.querySelectorAll("a")).find((a) => a.getAttribute("href") === "/a-faire")!;
    expect(todo.textContent).toContain("À faire");
    expect(todo.textContent).toContain("3 actions attendues");
    expect(todo.getAttribute("aria-current")).toBe("page");
  });

  it("aucune pastille sans action ; le bouton « Se déconnecter » n'est plus dans la barre mais dans le menu du compte", () => {
    const { container } = bar({ ...NAV, actions: 0 });
    expect(container.querySelector('header nav > a[href="/a-faire"] .bubble')).toBeNull();
    const details = Array.from(container.querySelectorAll("details"));
    const account = details.find((d) => d.querySelector("summary")?.getAttribute("aria-label")?.includes("menu du compte"))!;
    expect(account.querySelector("form[action='/deconnexion'] button")?.textContent).toContain("Se déconnecter");
    const outside = Array.from(container.querySelectorAll("header button")).filter((b) => !account.contains(b));
    expect(outside.some((b) => /déconnecter/i.test(b.textContent ?? ""))).toBe(false);
  });

  it("menus natifs <details> : Mes groupes (groupes + Tous, Créer, Rejoindre) et compte (Mon compte, Aide, À propos) ; « Ajouter » est un lien (tranche 19)", () => {
    const { container } = bar();
    const menus = Array.from(container.querySelectorAll("details"));
    expect(menus).toHaveLength(2);
    const text = (d: Element) => Array.from(d.querySelectorAll("a, button")).map((e) => e.textContent?.trim());
    const groupsText = text(menus[0]!).map((t) => (t ?? "").replace(/\s+/g, " "));
    for (const wanted of ["Amis de Montclair", "3 actions attendues", "Comité des fêtes", "Tous mes groupes", "Créer un groupe", "Rejoindre un groupe"]) expect(groupsText.join("|")).toContain(wanted);
    const addLink = container.querySelector("a.add") as HTMLAnchorElement;
    expect(addLink.textContent?.trim()).toBe("Ajouter");
    expect(addLink.getAttribute("href")).toBe("/ajouter");
    expect(addLink.hasAttribute("data-dialog")).toBe(true);
    const account = Array.from(menus[1]!.querySelectorAll("a")).map((a) => [a.textContent, a.getAttribute("href")]);
    expect(account).toEqual([["Mon compte", "/parametres"], ["Aide", "/parametres/aide"], ["À propos", "/parametres/a-propos"]]);
  });

  it("si la lecture des groupes a échoué, le menu se réduit à Tous mes groupes / Créer / Rejoindre", () => {
    const { container } = bar({ groupes: [], actions: 0, failed: true });
    const first = container.querySelectorAll("details")[0]!;
    expect(Array.from(first.querySelectorAll("a")).map((a) => a.textContent?.trim())).toEqual(["Tous mes groupes", "Créer un groupe", "Rejoindre un groupe"]);
  });

  it("Échap ferme le menu ouvert et rend le focus à son bouton ; un seul menu ouvert à la fois", async () => {
    const { container } = bar();
    const [groups, add] = Array.from(container.querySelectorAll("details")) as HTMLDetailsElement[];
    const gSummary = groups!.querySelector("summary") as HTMLElement;
    groups!.open = true;
    await fireEvent(groups!, new Event("toggle"));
    gSummary.focus();
    await fireEvent.keyDown(gSummary, { key: "Escape" });
    expect(groups!.open).toBe(false);
    expect(document.activeElement).toBe(gSummary);
    groups!.open = true;
    await fireEvent(groups!, new Event("toggle"));
    add!.open = true;
    await fireEvent(add!, new Event("toggle"));
    await Promise.resolve();
    expect(groups!.open).toBe(false);
  });

  it("Échap immédiatement après l'ouverture (avant l'événement toggle) ferme quand même le menu", async () => {
    const { container } = bar();
    const add = container.querySelectorAll("details")[1] as HTMLDetailsElement;
    const summary = add.querySelector("summary") as HTMLElement;
    add.open = true; // pas de dispatch de `toggle` : état natif seul
    await fireEvent.keyDown(summary, { key: "Escape" });
    expect(add.open).toBe(false);
  });

  it("chaque entrée de menu est un lien ou un bouton (cibles de 44 px imposées par la feuille de style du menu)", () => {
    const { container } = bar();
    for (const d of Array.from(container.querySelectorAll("details"))) {
      for (const e of Array.from(d.querySelectorAll(".panel a, .panel button"))) expect(["A", "BUTTON"]).toContain(e.tagName);
    }
  });
});

describe("colonne de gauche", () => {
  it("nav « Mes groupes », groupes dans l'ordre donné, groupe courant marqué (aria-current), pastilles lues", () => {
    render(SideNav, { props: { nav: NAV, currentId: "g1" } });
    const nav = screen.getByRole("navigation", { name: "Mes groupes", hidden: true });
    const links = Array.from(nav.querySelectorAll("a"));
    expect(links.slice(0, 2).map((a) => a.getAttribute("href"))).toEqual(["/groupes/g1", "/groupes/g2"]);
    expect(links[0]!.getAttribute("aria-current")).toBe("page");
    expect(links[1]!.getAttribute("aria-current")).toBeNull();
    expect(links[0]!.textContent).toContain("3 actions attendues");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(expect.arrayContaining(["/groupes", "/groupes/nouveau", "/rejoindre"]));
  });
});
