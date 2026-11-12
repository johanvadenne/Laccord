// @vitest-environment jsdom
//
// Tranche 20 : boîte d'ajout du sujet (double envoi, boîte occupée, réponse tardive, focus succès / erreur, navigation), onglets, balance
// (noms accessibles distincts). Doublures FIDÈLES d'`enhance` (l'envoi n'est compté que s'il n'est pas annulé) et de `goto` (la navigation
// appelle les `afterNavigate` puis remet le focus sur <body>). LIMITE : ce n'est pas le vrai moteur de SvelteKit ; la vérification réelle
// (Chrome) est dans gan-harness/generator-state.md.
import "@testing-library/svelte/vitest";
import type { SubmitFunction } from "@sveltejs/kit";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";

const enhanceState = vi.hoisted(() => ({
  posts: [] as Array<{ action: string; body: string }>,
  result: { type: "failure", status: 400, data: { error: "x" } } as unknown,
  hold: null as null | Promise<void>,
}));
vi.mock("$app/forms", () => ({
  deserialize: (text: string) => JSON.parse(text),
  applyAction: async () => undefined,
  enhance: (form: HTMLFormElement, submit?: SubmitFunction) => {
    const onSubmit = async (event: Event) => {
      event.preventDefault();
      const action = new URL(form.getAttribute("action") ?? "/", "http://localhost");
      const formData = new FormData(form);
      const controller = new AbortController();
      let cancelled = false;
      const callback = await submit?.({ action, formData, formElement: form, controller, submitter: null, cancel: () => (cancelled = true) } as never);
      if (cancelled) return;
      enhanceState.posts.push({ action: action.pathname + action.search, body: [...formData.entries()].map(([k, v]) => `${k}=${v}`).join("&") });
      await enhanceState.hold;
      const update = async () => undefined;
      if (callback) await callback({ action, formData, formElement: form, result: enhanceState.result, update } as never);
      else await update();
    };
    form.addEventListener("submit", onSubmit);
    return { destroy: () => form.removeEventListener("submit", onSubmit) };
  },
}));

const nav = vi.hoisted(() => ({ afterNavigate: [] as Array<() => void>, goto: vi.fn(async (_url: string, _options?: unknown) => undefined as void) }));
vi.mock("$app/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$app/navigation")>()),
  goto: async (url: string, options?: unknown) => {
    await nav.goto(url, options);
    for (const callback of nav.afterNavigate) callback();
    (document.activeElement as HTMLElement | null)?.blur();
  },
  afterNavigate: (callback: () => void) => {
    nav.afterNavigate.push(callback);
  },
}));

import ContribDialog from "../../src/lib/components/ContribDialog.svelte";
import ReasonBalance from "../../src/lib/components/ReasonBalance.svelte";
import SujetTabs from "../../src/lib/components/SujetTabs.svelte";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});
beforeEach(() => {
  enhanceState.posts.length = 0;
  enhanceState.hold = null;
  enhanceState.result = { type: "failure", status: 400, data: { error: "x" } };
  nav.afterNavigate.length = 0;
  nav.goto.mockClear();
});
afterEach(() => {
  cleanup();
  document.querySelectorAll("a[data-contrib]").forEach((el) => el.remove());
  vi.unstubAllGlobals();
  document.documentElement.style.overflow = "";
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const ROWS = ["pour", "contre", "question", "probleme", "choix"].map((key) => ({ key, label: `Une ${key}`, href: `/sujets/s1/ajouter?type=${key}` }));
const payload = (selected: string | null) => ({ view: "contrib", sujetId: "s1", rows: ROWS, selected, anonymatMode: "MIXTE", members: [] });

async function openBox(selected: string | null = "question") {
  vi.stubGlobal("fetch", vi.fn(async () => json(payload(selected))));
  const view = render(ContribDialog);
  const link = document.createElement("a");
  link.href = "/sujets/s1/ajouter?onglet=questions";
  link.setAttribute("data-contrib", "");
  link.textContent = "Ajouter";
  document.body.append(link);
  await fireEvent.click(link);
  return view;
}

describe("boîte d'ajout du sujet", () => {
  it("depuis Questions, ouvre directement le formulaire du type (étape de choix sautée)", async () => {
    await openBox("question");
    const field = await screen.findByLabelText("Votre question");
    expect(field).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Une question" })).toBeTruthy();
  });

  it("depuis Débat : liste de 5 lignes, puis formulaire d'une ligne ; la raison offre « Publier sans mon nom » en Mixte seulement", async () => {
    await openBox(null);
    expect(await screen.findAllByRole("link", { name: /^Une / })).toHaveLength(5);
    await fireEvent.click(screen.getByRole("link", { name: "Une pour" }));
    expect(await screen.findByLabelText("Votre raison pour")).toBeTruthy();
    expect(screen.getByLabelText("Publier sans mon nom")).toBeTruthy();
  });

  it("triple envoi : UNE seule contribution part, la boîte est occupée (Échap ignoré)", async () => {
    await openBox("question");
    let release!: () => void;
    enhanceState.hold = new Promise<void>((resolve) => (release = resolve));
    const field = (await screen.findByLabelText("Votre question")) as HTMLInputElement;
    field.value = "Qui paie ?";
    const form = field.closest("form")!;
    await fireEvent.submit(form);
    await fireEvent.submit(form);
    await fireEvent.submit(form);
    expect(enhanceState.posts).toHaveLength(1);
    expect(enhanceState.posts[0]!.action).toBe("/sujets/s1/ajouter?/poserQuestion");
    await fireEvent.keyDown(document.querySelector("dialog")!, { key: "Escape" });
    expect(document.querySelector("dialog")!.hasAttribute("open")).toBe(true);
    release();
  });

  it("erreur : alerte dans la boîte, focus sur le champ fautif seul en aria-invalid, saisie conservée, boîte ouverte", async () => {
    await openBox("question");
    enhanceState.result = { type: "failure", status: 400, data: { error: "Il manque votre question. Écrivez une phrase.", field: "title", values: { title: "" } } };
    const field = (await screen.findByLabelText("Votre question")) as HTMLInputElement;
    await fireEvent.submit(field.closest("form")!);
    await waitFor(() => expect(field.getAttribute("aria-invalid")).toBe("true"));
    expect(screen.getByRole("alert").textContent).toContain("Il manque votre question");
    await waitFor(() => expect(document.activeElement).toBe(field));
    expect(document.querySelector("dialog")!.hasAttribute("open")).toBe(true);
    expect(document.querySelectorAll('[aria-invalid="true"]')).toHaveLength(1);
  });

  it("succès : la boîte reste ouverte jusqu'à la fin de la navigation, puis se ferme", async () => {
    await openBox("question");
    enhanceState.result = { type: "redirect", status: 303, location: "/sujets/s1?onglet=questions&publie=question" };
    const field = (await screen.findByLabelText("Votre question")) as HTMLInputElement;
    let openDuringGoto = false;
    nav.goto.mockImplementationOnce(async () => {
      openDuringGoto = document.querySelector("dialog")!.hasAttribute("open");
    });
    await fireEvent.submit(field.closest("form")!);
    await waitFor(() => expect(nav.goto).toHaveBeenCalled());
    expect(openDuringGoto).toBe(true);
    await waitFor(() => expect(document.querySelector("dialog")!.hasAttribute("open")).toBe(false));
  });

  it("réponse tardive après réouverture : aucune navigation surprise", async () => {
    await openBox("question");
    let release!: () => void;
    enhanceState.hold = new Promise<void>((resolve) => (release = resolve));
    enhanceState.result = { type: "redirect", status: 303, location: "/sujets/s1?onglet=questions" };
    const field = (await screen.findByLabelText("Votre question")) as HTMLInputElement;
    await fireEvent.submit(field.closest("form")!);
    // Réouverture (nouvelle session) pendant que la réponse est en vol.
    const link = document.querySelector("a[data-contrib]")!;
    await fireEvent.click(link);
    release();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(nav.goto).not.toHaveBeenCalled();
  });

  it("échec de l'API (409) : message clair, saisie gardée, rien de publié", async () => {
    await openBox("pour");
    enhanceState.result = { type: "failure", status: 409, data: { error: "Le débat est terminé. Votre texte reste ici si vous voulez le copier.", values: { text: "Ma raison" } } };
    const field = (await screen.findByLabelText("Votre raison pour")) as HTMLInputElement;
    field.value = "Ma raison";
    await fireEvent.submit(field.closest("form")!);
    expect((await screen.findByRole("alert")).textContent).toContain("Le débat est terminé");
    expect(field.value).toBe("Ma raison");
    expect(nav.goto).not.toHaveBeenCalled();
  });
});

describe("onglets et balance", () => {
  const tabs = [
    { key: "resume", label: "Résumé", count: null, name: "Résumé" },
    { key: "debat", label: "Débat", count: 9, name: "Débat 9 contributions" },
    { key: "questions", label: "Questions", count: 2, name: "Questions 2" },
  ] as const;

  it("liens à aria-current, compteur lu dans le nom, flèches déplaçant le focus", async () => {
    render(SujetTabs, { sujetId: "s1", active: "debat", tabs: [...tabs] });
    const current = screen.getByRole("link", { name: "Débat 9 contributions" });
    expect(current.getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Résumé" }).getAttribute("aria-current")).toBeNull();
    current.focus();
    await fireEvent.keyDown(current.closest("ul")!, { key: "ArrowRight" });
    expect(document.activeElement).toBe(screen.getByRole("link", { name: "Questions 2" }));
  });

  it("chaque « D'accord » et chaque « Répondre ou signaler » a un nom accessible distinct", () => {
    const arg = (id: string, text: string) => ({ id, sujetId: "s1", authorUserId: null, orientation: "POUR", text, detail: null, linkedFromArgumentId: null, withdrawnAt: null, withdrawnTextCleared: false, createdAt: "", dAccordCount: 2, pasDAccordCount: 0, replyCount: 1, locked: false, precisedByArgumentId: null, ownReaction: null, estAnonyme: false, displayAuthorUserId: null, pseudonymeNumero: null, isOwnContribution: false, isMasked: false, maskedReason: null });
    const side = (items: ReturnType<typeof arg>[]) => ({ shown: items, remainingCount: 0, totalCount: items.length });
    const pour = [arg("a", "Première raison"), arg("b", "Seconde raison")];
    render(ReasonBalance, { sujetId: "s1", balance: { pour: side(pour), contre: side([]) } as never, full: { side: "pour", items: pour as never }, names: new Map(), reactAction: "?/reagir", canReact: true });
    const names = [...document.querySelectorAll("button,a")].map((el) => el.getAttribute("aria-label") ?? el.textContent?.trim() ?? "");
    expect(names).toContain("D'accord 2, avec : Première raison");
    expect(names).toContain("Répondre ou signaler : Seconde raison");
    expect(new Set(names).size, JSON.stringify(names)).toBe(names.length);
    // WCAG 2.5.3 : le nom accessible CONTIENT le texte visible (commande vocale) pour chaque bouton et lien de la balance.
    for (const el of document.querySelectorAll("button, a")) {
      const visible = (el.textContent ?? "").replace(/\s+/g, " ").trim();
      const name = el.getAttribute("aria-label");
      if (name && visible) expect(name.toLowerCase(), `nom « ${name} » et texte visible « ${visible} »`).toContain(visible.toLowerCase());
    }
    // Aucun formulaire de réponse, de signalement ni de modification dans l'onglet lui-même.
    expect(document.querySelector("textarea")).toBeNull();
  });
});
