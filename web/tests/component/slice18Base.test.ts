// @vitest-environment jsdom
//
// Tranche 18 : composants de base (Onglets, Carte, Carte « À faire », Aide « ? », État vide, Puce d'état, Message d'état).
import "@testing-library/svelte/vitest";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import Tabs from "../../src/lib/components/Tabs.svelte";
import Card from "../../src/lib/components/Card.svelte";
import TodoCard from "../../src/lib/components/TodoCard.svelte";
import HelpButton from "../../src/lib/components/HelpButton.svelte";
import EmptyState from "../../src/lib/components/EmptyState.svelte";
import StatusChip from "../../src/lib/components/StatusChip.svelte";
import StatusMessage from "../../src/lib/components/StatusMessage.svelte";

afterEach(() => cleanup());

const text = (value: string) => createRawSnippet(() => ({ render: () => `<span>${value}</span>` }));
const panel = createRawSnippet((id: () => string) => ({ render: () => `<p>Contenu ${id()}</p>` }));
const TABS = [
  { id: "resume", label: "Résumé" },
  { id: "debat", label: "Débat", count: 9 },
  { id: "questions", label: "Questions", count: 2 },
];

describe("Onglets", () => {
  function mount(selected = "resume") {
    return render(Tabs, { props: { tabs: TABS, selected, label: "Sections du sujet", panel } });
  }

  it("expose tablist, tab et tabpanel reliés par aria-controls / aria-labelledby, un seul onglet dans l'ordre de tabulation", () => {
    mount();
    const list = screen.getByRole("tablist", { name: "Sections du sujet" });
    const tabs = screen.getAllByRole("tab");
    expect(list.contains(tabs[0]!)).toBe(true);
    expect(tabs).toHaveLength(3);
    expect(tabs.map((t) => t.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);
    expect(tabs.map((t) => t.getAttribute("tabindex"))).toEqual(["0", "-1", "-1"]);
    const panelEl = screen.getByRole("tabpanel");
    expect(panelEl.getAttribute("aria-labelledby")).toBe(tabs[0]!.id);
    expect(tabs[0]!.getAttribute("aria-controls")).toBe(panelEl.id);
    expect(panelEl.textContent).toContain("Contenu resume");
  });

  it("le compteur est lu dans le nom de l'onglet", () => {
    mount();
    expect(screen.getByRole("tab", { name: "Débat 9" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Questions 2" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Résumé" })).toBeTruthy();
  });

  it("flèches, Début et Fin déplacent le focus ET la sélection (avec bouclage)", async () => {
    mount();
    const [resume, debat, questions] = screen.getAllByRole("tab") as HTMLButtonElement[];
    resume!.focus();
    await fireEvent.keyDown(resume!, { key: "ArrowRight" });
    expect(document.activeElement).toBe(debat);
    expect(debat!.getAttribute("aria-selected")).toBe("true");
    await fireEvent.keyDown(debat!, { key: "End" });
    expect(document.activeElement).toBe(questions);
    await fireEvent.keyDown(questions!, { key: "ArrowRight" });
    expect(document.activeElement).toBe(resume);
    await fireEvent.keyDown(resume!, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(questions);
    await fireEvent.keyDown(questions!, { key: "Home" });
    expect(document.activeElement).toBe(resume);
    expect(resume!.getAttribute("aria-selected")).toBe("true");
  });

  it("le panneau affiché suit l'onglet choisi, les autres sont masqués", async () => {
    mount();
    await fireEvent.click(screen.getByRole("tab", { name: "Débat 9" }));
    expect(screen.getByRole("tabpanel").textContent).toContain("Contenu debat");
    expect(document.querySelectorAll('[role="tabpanel"][hidden]')).toHaveLength(2);
  });

  it("si la sélection ne correspond à aucun onglet, le premier est actif et seul dans l'ordre de tabulation", () => {
    mount("inconnu");
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);
    expect(tabs.map((t) => t.getAttribute("tabindex"))).toEqual(["0", "-1", "-1"]);
  });

  it("l'onglet actif est marqué par une classe de gras et de trait, pas par la seule couleur", () => {
    mount();
    expect(screen.getByRole("tab", { name: "Résumé" }).classList.contains("on")).toBe(true);
  });
});

describe("Carte et Carte « À faire »", () => {
  it("Carte : le ton et le contenu sont rendus", () => {
    const { container } = render(Card, { props: { tone: "honey", children: text("Bonjour") } });
    expect(container.querySelector(".card.honey")?.textContent).toContain("Bonjour");
  });

  it("Carte « À faire » : titre, contexte, échéance, un seul bouton ; nom lu en une phrase par aria-labelledby", () => {
    const actions = createRawSnippet(() => ({ render: () => `<a class="b" href="/sujets/s1/vote-final">Voter</a>` }));
    render(TodoCard, {
      props: { id: "c1", kind: "Vote final", icon: "vote", title: "Fermer la rue", context: "Fête · Amis de Montclair", when: "Se termine demain", actions },
    });
    const card = screen.getByRole("article");
    expect(card.getAttribute("aria-labelledby")).toBe("c1-t");
    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Fermer la rue");
    expect(card.textContent).toContain("Vote final");
    expect(card.textContent).toContain("Fête · Amis de Montclair");
    expect(card.textContent).toContain("Se termine demain");
    expect(card.querySelectorAll("a, button")).toHaveLength(1);
    expect(card.querySelector(".mark")?.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("Aide « ? »", () => {
  const props = { id: "aide-accueil", subject: "comment lire cette liste", text: "Les plus urgentes sont en haut." };

  it("fermée par défaut, nom complet, aria-expanded / aria-controls, texte relié par aria-describedby", async () => {
    render(HelpButton, { props });
    const button = await screen.findByRole("button", { name: "Aide : comment lire cette liste" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.getAttribute("aria-controls")).toBe("aide-accueil-text");
    expect(button.getAttribute("aria-describedby")).toBe("aide-accueil-text");
    const para = document.getElementById("aide-accueil-text")!;
    expect(para.hidden).toBe(true);
    expect(para.textContent).toBe("Les plus urgentes sont en haut.");
  });

  it("le bouton déplie et replie le paragraphe", async () => {
    render(HelpButton, { props });
    const button = await screen.findByRole("button", { name: /Aide :/ });
    await fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById("aide-accueil-text")!.hidden).toBe(false);
    await fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });
});

describe("État vide, puce et message d'état", () => {
  it("État vide : une phrase, dessin décoratif, au plus un bouton (optionnel)", () => {
    const action = createRawSnippet(() => ({ render: () => `<a href="/rejoindre">Rejoindre un groupe</a>` }));
    const { container } = render(EmptyState, { props: { message: "Rien ne vous attend pour le moment.", action } });
    expect(screen.getByText("Rien ne vous attend pour le moment.")).toBeTruthy();
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelectorAll("a, button")).toHaveLength(1);
    cleanup();
    const bare = render(EmptyState, { props: { message: "Rien ici." } });
    expect(bare.container.querySelectorAll("a, button")).toHaveLength(0);
  });

  it("Puce d'état : une icône ET un mot", () => {
    const { container } = render(StatusChip, { props: { label: "À confirmer", icon: "megaphone", tone: "warn" } });
    expect(container.textContent).toContain("À confirmer");
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("Message d'état : succès = role=status, erreur = role=alert, icône + texte, région présente même vide", () => {
    const ok = render(StatusMessage, { props: { message: "Réponse enregistrée : vous venez.", tone: "success" } });
    expect(screen.getByRole("status").textContent).toContain("Réponse enregistrée : vous venez.");
    expect(ok.container.querySelector("svg")).not.toBeNull();
    cleanup();
    render(StatusMessage, { props: { message: "Impossible de répondre.", tone: "error" } });
    expect(screen.getByRole("alert").textContent).toContain("Impossible de répondre.");
    cleanup();
    const empty = render(StatusMessage, { props: { message: null, tone: "success" } });
    expect(empty.container.querySelector('[role="status"]')).not.toBeNull();
    expect(empty.container.querySelector("svg")).toBeNull();
  });

  it("Message d'état focalisable : l'erreur prend le focus à son apparition", async () => {
    const { rerender } = render(StatusMessage, { props: { message: null, tone: "error", focusable: true } });
    await rerender({ message: "Il manque une réponse.", tone: "error", focusable: true });
    await waitFor(() => expect(document.activeElement?.getAttribute("role")).toBe("alert"));
  });
});
