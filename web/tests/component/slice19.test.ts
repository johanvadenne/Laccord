// @vitest-environment jsdom
//
// Tranche 19 : formulaires courts (groupe, projet, sujet), invitation, bandeau des demandes, boîte « Ajouter » (erreur dans la boîte,
// saisie conservée, succès), page du groupe par rôle (en-tête, menu, onglets, bandeau).
import "@testing-library/svelte/vitest";
import type { SubmitFunction } from "@sveltejs/kit";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";

// Le moteur de formulaires de SvelteKit n'est pas initialisé en jsdom : cette doublure rejoue FIDÈLEMENT ce qu'il fait (soumission interceptée,
// fonction d'envoi de la page appelée AVANT l'envoi avec `cancel`, envoi compté seulement s'il n'est pas annulé, fonction de rappel appelée avec le
// résultat, `update` par défaut sans rappel). `hold` retient la réponse (envoi « en cours ») jusqu'à `release()`. Ce qui est testé ici, c'est le
// TRAITEMENT du résultat par la boîte et la garde de double soumission, pas le réseau.
const enhanceState = vi.hoisted(() => ({
  posts: [] as Array<{ action: string; body: string }>,
  updates: 0,
  result: { type: "failure", status: 400, data: { error: "x" } } as unknown,
  hold: null as null | Promise<void>,
  /** Résultat propre à chaque action (clé = chemin + requête), sinon `result`. */
  byAction: {} as Record<string, unknown>,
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
      const key = action.pathname + action.search;
      enhanceState.posts.push({ action: key, body: [...formData.entries()].map(([k, v]) => `${k}=${v}`).join("&") });
      await enhanceState.hold;
      const result = key in enhanceState.byAction ? enhanceState.byAction[key] : enhanceState.result;
      const update = async () => {
        enhanceState.updates += 1;
      };
      if (callback) await callback({ action, formData, formElement: form, result, update } as never);
      else await update();
    };
    form.addEventListener("submit", onSubmit);
    return { destroy: () => form.removeEventListener("submit", onSubmit) };
  },
}));

// `goto` imite SvelteKit : la navigation « se termine » (les fonctions afterNavigate enregistrées sont appelées) puis le focus est remis sur
// <body>. `afterNavigate` n'est PAS neutralisé : on appelle les fonctions que la boîte a enregistrées.
const nav = vi.hoisted(() => ({
  afterNavigate: [] as Array<() => void>,
  goto: vi.fn(async (_url: string, _options?: unknown) => undefined as void),
}));
function finishNavigation() {
  for (const callback of nav.afterNavigate) callback();
  (document.activeElement as HTMLElement | null)?.blur();
}
vi.mock("$app/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$app/navigation")>()),
  goto: async (url: string, options?: unknown) => {
    await nav.goto(url, options);
    finishNavigation();
  },
  afterNavigate: (callback: () => void) => {
    nav.afterNavigate.push(callback);
  },
}));

import AddDialog from "../../src/lib/components/AddDialog.svelte";
import GroupForm from "../../src/lib/components/GroupForm.svelte";
import InviteForm from "../../src/lib/components/InviteForm.svelte";
import ProjectForm from "../../src/lib/components/ProjectForm.svelte";
import RequestsBanner from "../../src/lib/components/RequestsBanner.svelte";
import SujetForm from "../../src/lib/components/SujetForm.svelte";
import GroupPage from "../../src/routes/groupes/[id]/+page.svelte";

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
  enhanceState.updates = 0;
  enhanceState.hold = null;
  enhanceState.byAction = {};
  enhanceState.result = { type: "failure", status: 400, data: { error: "x" } };
  nav.afterNavigate.length = 0;
  nav.goto.mockClear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.style.overflow = "";
});

/** Champs de saisie visibles : hors `type=hidden`, hors contenu d'un <details> fermé. */
function visibleFields(root: ParentNode): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>("input:not([type=hidden]), textarea, select")).filter((el) => {
    const details = el.closest("details");
    return !details || details.open;
  });
}

describe("GroupForm : un seul champ visible", () => {
  it("un champ « Nom du groupe », le type est replié sous « Plus d'options · Type : village », un bouton principal", () => {
    const { container } = render(GroupForm, { props: { form: null } });
    expect(visibleFields(container)).toHaveLength(1);
    expect(screen.getByLabelText("Nom du groupe")).toBeTruthy();
    const summary = screen.getByText(/Plus d'options/);
    expect(summary.textContent?.replace(/\s+/g, " ")).toBe("Plus d'options · Type : village");
    expect(summary.closest("details")!.open).toBe(false);
    expect(screen.getAllByRole("button", { name: "Créer le groupe" })).toHaveLength(1);
    expect(screen.queryByText(/obligatoire/i)).toBeNull();
  });

  it("les types non disponibles sont lisibles et désactivés (R-250)", () => {
    const { container } = render(GroupForm, { props: { form: null } });
    const radios = Array.from(container.querySelectorAll<HTMLInputElement>("input[type=radio]"));
    expect(radios.map((r) => [r.value, r.disabled])).toEqual([["village", false], ["association", true], ["vacances", true], ["personnalise", true]]);
    expect(container.textContent).toContain("Bientôt disponible");
  });

  it("erreur : message en role=alert, saisie conservée, champ relié au message", () => {
    render(GroupForm, { props: { form: { name: "A", error: "Le nom du groupe doit contenir au moins 2 caractères." } } });
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("au moins 2 caractères");
    const input = screen.getByLabelText("Nom du groupe") as HTMLInputElement;
    expect(input.value).toBe("A");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe(alert.id);
  });

  it("la région d'erreur existe toujours (même sans erreur) pour être annoncée", () => {
    render(GroupForm, { props: { form: null } });
    expect(screen.getByRole("alert")).toBeTruthy();
  });
});

describe("ProjectForm : un champ visible, quatre facultatifs repliés", () => {
  it("un seul champ visible ; « Plus d'options · tous facultatifs » replié", () => {
    const { container } = render(ProjectForm, { props: { form: null, cancelHref: "/groupes/g1" } });
    expect(visibleFields(container)).toHaveLength(1);
    expect(container.querySelector("details")!.open).toBe(false);
    expect(screen.getByText(/Plus d'options/).textContent?.replace(/\s+/g, " ")).toBe("Plus d'options · tous facultatifs");
    expect(container.querySelectorAll("textarea")).toHaveLength(4);
  });

  it("une valeur facultative saisie rouvre le repli après une erreur (rien ne se perd)", () => {
    const { container } = render(ProjectForm, { props: { form: { name: "", quoi: "Un jardin", error: "Il manque le nom du projet." }, cancelHref: "/x" } });
    expect(container.querySelector("details")!.open).toBe(true);
    expect((container.querySelector("textarea[name=quoi]") as HTMLTextAreaElement).value).toBe("Un jardin");
  });
});

describe("SujetForm : titre et description, projet en liste seulement s'il y en a plusieurs", () => {
  it("deux champs visibles pour un projet ; la phrase de validation ne s'affiche que pour un membre simple", () => {
    const view = render(SujetForm, { props: { form: null, cancelHref: "/projets/p1", needsValidation: false } });
    expect(visibleFields(view.container)).toHaveLength(2);
    expect(screen.queryByText(/soumise à validation/)).toBeNull();
    cleanup();
    const member = render(SujetForm, { props: { form: null, cancelHref: "/projets/p1", needsValidation: true } });
    const hint = screen.getByText("Votre proposition sera d'abord soumise à validation.");
    expect(screen.getByLabelText("Titre du sujet").getAttribute("aria-describedby")).toContain(hint.id);
    expect(visibleFields(member.container)).toHaveLength(2);
  });

  it("trois champs avec au moins deux projets (liste), deux avec un seul", () => {
    const projects = [{ id: "p1", name: "Fête" }, { id: "p2", name: "Salle" }];
    const many = render(SujetForm, { props: { form: null, cancelHref: "/x", projects, projectId: "p1" } });
    expect(visibleFields(many.container)).toHaveLength(3);
    expect(screen.getByLabelText("Projet")).toBeTruthy();
    cleanup();
    const one = render(SujetForm, { props: { form: null, cancelHref: "/x", projects: [projects[0]!], projectId: "p1" } });
    expect(visibleFields(one.container)).toHaveLength(2);
  });

  it("la description reste visible et obligatoire côté formulaire, sans valeur inventée", () => {
    render(SujetForm, { props: { form: null, cancelHref: "/x" } });
    const description = screen.getByLabelText("Description") as HTMLTextAreaElement;
    expect(description.required).toBe(true);
    expect(description.value).toBe("");
  });
});

describe("InviteForm : lien actif affiché, jamais créé sans action", () => {
  const link = { id: "i1", url: "https://app.test/rejoindre/abc", expiresAt: null, createdAt: "2026-11-01T10:00:00.000Z" };

  it("lien actif : champ en lecture seule dès l'ouverture, « Copier » (nom complet), second plan : Désactiver et Nouveau lien", async () => {
    const { container } = render(InviteForm, { props: { invitations: [link] } });
    const input = screen.getByLabelText("Lien d'invitation") as HTMLInputElement;
    expect(input.readOnly).toBe(true);
    expect(input.value).toBe(link.url);
    expect(visibleFields(container).filter((el) => (el as HTMLInputElement).type !== "hidden")).toHaveLength(1);
    await waitFor(() => expect(screen.getByRole("button", { name: "Copier le lien d'invitation" })).toBeTruthy());
    expect(screen.getByRole("button", { name: "Désactiver ce lien" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Nouveau lien" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Créer un lien" })).toBeNull();
  });

  it("« Copier » écrit dans le presse-papiers et annonce « Lien copié. » dans une région status", async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    render(InviteForm, { props: { invitations: [link] } });
    await fireEvent.click(await screen.findByRole("button", { name: "Copier le lien d'invitation" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(link.url));
    await waitFor(() => expect(within(screen.getAllByRole("status").find((r) => r.textContent?.includes("Lien copié."))!).getByText("Lien copié.")).toBeTruthy());
  });

  it("copie impossible : le champ est sélectionné et le message le dit", async () => {
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: vi.fn(async () => { throw new Error("refusé"); }) } });
    render(InviteForm, { props: { invitations: [link] } });
    await fireEvent.click(await screen.findByRole("button", { name: "Copier le lien d'invitation" }));
    await waitFor(() => expect(screen.getByText(/Copie impossible ici/)).toBeTruthy());
    expect(document.activeElement).toBe(screen.getByLabelText("Lien d'invitation"));
  });

  it("« Partager » n'apparaît que si le navigateur sait partager", async () => {
    render(InviteForm, { props: { invitations: [link] } });
    await screen.findByRole("button", { name: "Copier le lien d'invitation" });
    expect(screen.queryByRole("button", { name: "Partager le lien d'invitation" })).toBeNull();
    cleanup();
    vi.stubGlobal("navigator", { ...navigator, share: vi.fn(async () => undefined) });
    render(InviteForm, { props: { invitations: [link] } });
    expect(await screen.findByRole("button", { name: "Partager le lien d'invitation" })).toBeTruthy();
  });

  it("« Désactiver ce lien » demande une confirmation légère avant d'envoyer", async () => {
    render(InviteForm, { props: { invitations: [link] } });
    const first = await screen.findByRole("button", { name: "Désactiver ce lien" });
    expect((first as HTMLButtonElement).type).toBe("button");
    await fireEvent.click(first);
    expect(screen.getByText("Ce lien ne fonctionnera plus.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Désactiver" }) as HTMLButtonElement).type).toBe("submit");
    await fireEvent.click(screen.getByRole("button", { name: "Garder le lien" }));
    expect(screen.queryByText("Ce lien ne fonctionnera plus.")).toBeNull();
  });

  it("sans lien actif : une phrase, « Créer un lien », aucun champ, aucun « Copier »", async () => {
    const { container } = render(InviteForm, { props: { invitations: [] } });
    expect(screen.getByText("Aucun lien d'invitation n'est actif.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Créer un lien" })).toBeTruthy();
    expect(container.querySelector("input[type=text]")).toBeNull();
    expect(screen.queryByRole("button", { name: /Copier/ })).toBeNull();
  });

  it("les actions pointent vers ?/generate et ?/revoke de la page (ou de la page porteuse dans la boîte)", () => {
    const { container } = render(InviteForm, { props: { invitations: [link], base: "/groupes/g1/inviter" } });
    const actions = Array.from(container.querySelectorAll("form")).map((f) => f.getAttribute("action"));
    expect(actions).toEqual(["/groupes/g1/inviter?/revoke", "/groupes/g1/inviter?/generate"]);
  });
});

describe("RequestsBanner : demandes d'adhésion", () => {
  const requests = [
    { membershipId: "m1", userName: "Luc Petit", principalName: null },
    { membershipId: "m2", userName: "Jean Attente", principalName: "J. Attente" },
  ];

  it("aucun bandeau (et aucune phrase) quand il n'y a aucune demande", () => {
    const { container } = render(RequestsBanner, { props: { requests: [] } });
    expect(container.textContent?.trim()).toBe("");
  });

  it("fermé : le nombre, accordé ; ouvert : une ligne par demande avec Accepter et Refuser aux noms complets", () => {
    const { container } = render(RequestsBanner, { props: { requests, open: true } });
    expect(screen.getByText("2 demandes à traiter")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Accepter la demande de Luc Petit" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Refuser la demande de Jean Attente" })).toBeTruthy();
    expect(container.textContent).toContain("J. Attente");
    cleanup();
    render(RequestsBanner, { props: { requests: [requests[0]!] } });
    expect(screen.getByText("1 demande à traiter")).toBeTruthy();
  });

  it("formulaires natifs vers valider / refuser (page du groupe) ou validate / refuse (page de repli)", () => {
    const { container } = render(RequestsBanner, { props: { requests: [requests[0]!], open: true } });
    expect(Array.from(container.querySelectorAll("form")).map((f) => f.getAttribute("action"))).toEqual(["?/valider", "?/refuser"]);
    cleanup();
    const fallback = render(RequestsBanner, { props: { requests: [requests[0]!], open: true, accept: "?/validate", refuse: "?/refuse" } });
    expect(Array.from(fallback.container.querySelectorAll("form")).map((f) => f.getAttribute("action"))).toEqual(["?/validate", "?/refuse"]);
    expect((fallback.container.querySelector("input[name=membershipId]") as HTMLInputElement).value).toBe("m1");
  });

  it("lien « Toutes les demandes » seulement quand la page de repli est indiquée", () => {
    render(RequestsBanner, { props: { requests, open: true, allHref: "/groupes/g1/membres" } });
    expect(screen.getByRole("link", { name: "Toutes les demandes" }).getAttribute("href")).toBe("/groupes/g1/membres");
  });
});

describe("AddDialog : boîte « Ajouter » avec formulaires dans la boîte", () => {
  const LISTE = {
    view: "liste",
    rows: [
      { key: "sujet", label: "Un sujet", href: "/ajouter?groupe=g1&choisir=sujet", chooseProject: true },
      { key: "projet", label: "Un projet", href: "/groupes/g1/projets/nouveau" },
      { key: "groupe", label: "Un groupe", href: "/groupes/nouveau" },
      { key: "rejoindre", label: "Rejoindre un groupe", href: "/rejoindre" },
    ],
    group: { id: "g1", name: "Amis" },
    sujet: { projects: [{ id: "p1", name: "Fête" }, { id: "p2", name: "Salle" }], defaultProjectId: "p2", needsValidation: true, groupId: "g1" },
    choose: null,
  };
  beforeEach(() => {
    enhanceState.posts.length = 0;
    enhanceState.result = { type: "failure", status: 400, data: { name: "x", error: "Il manque le nom du groupe." } };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(LISTE), { status: 200, headers: { "content-type": "application/json" } })));
  });

  function mount() {
    const view = render(AddDialog);
    const trigger = document.createElement("a");
    trigger.href = "/ajouter?groupe=g1";
    trigger.textContent = "Ajouter";
    trigger.setAttribute("data-dialog", "");
    document.body.appendChild(trigger);
    return { ...view, trigger };
  }

  it("un clic sur un lien data-dialog ouvre la boîte « Que voulez-vous ajouter ? » avec les lignes du serveur, sans naviguer", async () => {
    const { trigger } = mount();
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    trigger.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    await screen.findByRole("heading", { level: 2, name: /^Que voulez-vous ajouter.\?$/ });
    expect(await screen.findByRole("link", { name: "Un sujet" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Un projet" })).toBeTruthy();
    expect(document.querySelector("dialog")!.getAttribute("aria-modal")).toBe("true");
    trigger.remove();
  });

  it("clic avec Ctrl : le lien garde son comportement (nouvel onglet vers la page de repli)", async () => {
    const { trigger } = mount();
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ctrlKey: true });
    trigger.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(false);
    trigger.remove();
  });

  it("« Un groupe » affiche le même formulaire dans la boîte ; l'erreur de l'action reste DANS la boîte, saisie conservée, boîte ouverte", async () => {
    const { trigger } = mount();
    trigger.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await fireEvent.click(await screen.findByRole("link", { name: "Un groupe" }));
    const input = (await screen.findByLabelText("Nom du groupe")) as HTMLInputElement;
    expect(screen.getByRole("heading", { level: 2, name: "Créer un groupe" })).toBeTruthy();
    await fireEvent.input(input, { target: { value: "x" } });
    await fireEvent.click(screen.getByRole("button", { name: "Créer le groupe" }));
    await waitFor(() => expect(enhanceState.posts).toHaveLength(1));
    expect(enhanceState.posts[0]!.action).toBe("/groupes/nouveau");
    await waitFor(() => expect(within(document.querySelector("dialog")!).getByText("Il manque le nom du groupe.")).toBeTruthy());
    expect(document.querySelector("dialog[open]")).not.toBeNull();
    expect((screen.getByLabelText("Nom du groupe") as HTMLInputElement).value).toBe("x");
    trigger.remove();
  });

  it("succès : la boîte se ferme et la navigation va vers la destination existante (groupe créé), sans rendre le focus au bouton d'origine", async () => {
    enhanceState.result = { type: "redirect", status: 303, location: "/groupes/g9" };
    nav.goto.mockClear();
    const { trigger } = mount();
    const main = document.createElement("main");
    main.id = "contenu";
    main.tabIndex = -1;
    document.body.appendChild(main);
    trigger.focus();
    trigger.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await fireEvent.click(await screen.findByRole("link", { name: "Un groupe" }));
    await fireEvent.input(await screen.findByLabelText("Nom du groupe"), { target: { value: "Village" } });
    await fireEvent.click(screen.getByRole("button", { name: "Créer le groupe" }));
    await waitFor(() => expect(nav.goto).toHaveBeenCalledWith("/groupes/g9", { invalidateAll: true }));
    await waitFor(() => expect(document.querySelector("dialog[open]")).toBeNull());
    // SvelteKit remet le focus sur <body> à la fin de la navigation (la doublure de goto l'imite) : la boîte le pose ensuite sur la page d'arrivée.
    await waitFor(() => expect(document.activeElement).toBe(main));
    expect(enhanceState.posts[0]!.body).toContain("name=Village");
    main.remove();
    trigger.remove();
  });

  it("projet choisi dans la liste : l'action visée est celle de la page de repli du projet (même logique serveur)", async () => {
    enhanceState.result = { type: "failure", status: 400, data: { title: "", description: "", error: "Il manque le titre du sujet." } };
    const { trigger } = mount();
    trigger.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await fireEvent.click(await screen.findByRole("link", { name: "Un sujet" }));
    await fireEvent.change(await screen.findByLabelText("Projet"), { target: { value: "p1" } });
    await fireEvent.click(screen.getByRole("button", { name: "Proposer le sujet" }));
    await waitFor(() => expect(enhanceState.posts).toHaveLength(1));
    expect(enhanceState.posts[0]!.action).toBe("/projets/p1/sujets/nouveau");
    expect(await screen.findByText("Il manque le titre du sujet.")).toBeTruthy();
    expect(document.querySelector("dialog[open]")).not.toBeNull();
    trigger.remove();
  });

  it("« Un sujet » avec plusieurs projets : liste de projets (valeur initiale = projet avec action) et phrase de validation pour un membre simple", async () => {
    const { trigger } = mount();
    trigger.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await fireEvent.click(await screen.findByRole("link", { name: "Un sujet" }));
    const select = (await screen.findByLabelText("Projet")) as HTMLSelectElement;
    expect(select.value).toBe("p2");
    expect(screen.getByText("Votre proposition sera d'abord soumise à validation.")).toBeTruthy();
    trigger.remove();
  });

  it("Échap ferme la boîte et rend le focus au déclencheur", async () => {
    const { trigger } = mount();
    trigger.focus();
    trigger.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await screen.findByRole("link", { name: "Un groupe" });
    await fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(document.querySelector("dialog[open]")).toBeNull());
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });

  it("réponse inattendue du serveur : message d'erreur et lien vers la page complète", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    const { trigger } = mount();
    trigger.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    expect(await screen.findByText("Impossible d'ouvrir cette fenêtre pour le moment.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ouvrir la page complète" }).getAttribute("href")).toBe("/ajouter?groupe=g1");
    trigger.remove();
  });
});

describe("page du groupe par rôle", () => {
  function actif(role: "ADMINISTRATEUR" | "MODERATEUR" | "MEMBRE", over: Record<string, unknown> = {}) {
    return {
      state: "actif" as const,
      group: { id: "g1", name: "Amis de Montclair" },
      breadcrumb: [],
      tab: "projets" as const,
      filter: "en-cours" as const,
      q: "",
      role,
      isAdmin: role === "ADMINISTRATEUR",
      isAdminOrModo: role !== "MEMBRE",
      open: [],
      closed: [],
      closedTotal: 0,
      highlights: [],
      nextEvent: null,
      poll: null,
      participants: [],
      requests: [],
      steps: null,
      todo: null,
      userId: "u1",
      ...over,
    };
  }
  const mountPage = (data: unknown) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ unreadCount: 0 }), { status: 200 })));
    return render(GroupPage, { props: { data: data as never, form: null } });
  };

  it("administrateur : rôle en un mot, « Inviter », menu ⋯ complet", () => {
    mountPage(actif("ADMINISTRATEUR"));
    expect(screen.getByRole("heading", { level: 1, name: "Amis de Montclair" })).toBeTruthy();
    expect(screen.getByText("Administrateur")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Inviter" }).getAttribute("href")).toBe("/groupes/g1/inviter");
    const labels = Array.from(document.querySelectorAll(".menu .panel a")).map((a) => a.textContent?.trim());
    expect(labels).toEqual(["Paramètres du groupe", "Modération", "Transférer l'administration", "Quitter le groupe"]);
  });

  it("modérateur : ni « Inviter » ni « Transférer l'administration » dans le rendu ; Modération présente", () => {
    mountPage(actif("MODERATEUR"));
    expect(screen.getByText("Modérateur")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Inviter" })).toBeNull();
    const labels = Array.from(document.querySelectorAll(".menu .panel a")).map((a) => a.textContent?.trim());
    // « Paramètres du groupe » est réservé à l'administrateur : le modérateur garde ses réglages PERSONNELS sous un libellé honnête.
    expect(labels).toEqual(["Modération", "Mes réglages dans ce groupe", "Quitter le groupe"]);
    expect(document.body.textContent).not.toContain("Paramètres du groupe");
    expect(document.body.textContent).not.toContain("Transférer");
  });

  it("membre : ni « Inviter », ni Modération, ni Transférer ; rôle « Membre »", () => {
    mountPage(actif("MEMBRE"));
    expect(screen.getByText("Membre")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Inviter" })).toBeNull();
    const labels = Array.from(document.querySelectorAll(".menu .panel a")).map((a) => a.textContent?.trim());
    expect(labels).toEqual(["Mes réglages dans ce groupe", "Quitter le groupe"]);
    expect(document.body.textContent).not.toContain("Paramètres du groupe");
  });

  it("l'engrenage n'existe plus ; le menu ⋯ porte un nom complet", () => {
    mountPage(actif("ADMINISTRATEUR"));
    expect(screen.queryByRole("link", { name: /^Paramètres du groupe Amis/ })).toBeNull();
    expect(document.querySelector('summary[aria-label="Plus d\'actions pour le groupe Amis de Montclair"]')).not.toBeNull();
  });

  it("onglets Projets, Annonces, Agenda, Membres ; le compteur de demandes n'existe que pour l'administrateur", () => {
    const requests = [{ membershipId: "m1", userName: "Luc Petit", principalName: null }, { membershipId: "m2", userName: "Jean Attente", principalName: null }];
    mountPage(actif("ADMINISTRATEUR", { requests }));
    expect(screen.getByRole("link", { name: "Membres, 2 demandes" })).toBeTruthy();
    cleanup();
    mountPage(actif("MODERATEUR", { requests }));
    expect(screen.queryByRole("link", { name: /demandes/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Membres" })).toBeTruthy();
  });

  it("onglet Membres : bandeau des demandes pour l'administrateur seulement (jamais dans le rendu d'un modérateur)", () => {
    const requests = [{ membershipId: "m1", userName: "Luc Petit", principalName: null }];
    const participants = [{ userId: "u1", name: "Camille", role: "ADMINISTRATEUR", suspended: false, principalName: null }];
    mountPage(actif("ADMINISTRATEUR", { tab: "membres", requests, participants }));
    expect(screen.getByText("1 demande à traiter")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Accepter la demande de Luc Petit" })).toBeTruthy();
    cleanup();
    mountPage(actif("MODERATEUR", { tab: "membres", requests, participants }));
    expect(screen.queryByText(/à traiter/)).toBeNull();
    expect(document.body.textContent).not.toContain("Accepter");
    expect(document.body.textContent).not.toContain("Gérer le rôle");
    cleanup();
    mountPage(actif("MEMBRE", { tab: "membres", requests, participants }));
    expect(screen.queryByText(/à traiter/)).toBeNull();
  });

  it("onglet Membres : le mot « Participants » n'existe plus", () => {
    mountPage(actif("ADMINISTRATEUR", { tab: "membres", participants: [{ userId: "u2", name: "Marie", role: "MEMBRE", suspended: true, principalName: null }] }));
    expect(document.body.textContent).not.toContain("Participants");
    expect(document.body.textContent).toContain("suspendu");
  });

  it("carte « À faire ici » : 3 lignes et « Voir les 4 autres » ; absente sans action", () => {
    const line = (id: string) => ({ id, kind: "VOTE_FINAL", groupId: "g1", groupName: "Amis", projectId: "p1", projectName: "Fête", sujetId: id, announcementId: null, eventId: null, pollId: null, title: `Sujet ${id}`, echeance: null, count: 1, urgent: false });
    mountPage(actif("MEMBRE", { todo: { lines: [line("a"), line("b"), line("c")], others: 4 } }));
    const card = screen.getByRole("heading", { level: 2, name: "À faire ici" }).closest("section")!;
    expect(within(card).getAllByRole("listitem")).toHaveLength(3);
    expect(within(card).getByRole("link", { name: "Voir les 4 autres" }).getAttribute("href")).toBe("/a-faire");
    expect(within(card).getByRole("link", { name: /Sujet a/ }).getAttribute("href")).toBe("/sujets/a/vote-final");
    cleanup();
    mountPage(actif("MEMBRE"));
    expect(screen.queryByText("À faire ici")).toBeNull();
  });

  it("filtre En cours / Clos : liens avec aria-current, plus d'onglet « Projets clos »", () => {
    mountPage(actif("MEMBRE", { filter: "clos", closedTotal: 1, closed: [{ id: "c1", name: "Ancien", status: "CLOS", closedAt: "2026-09-01T00:00:00.000Z", resume: { enCours: 0, valides: 1, refuses: 0 } }] }));
    const nav = screen.getByRole("navigation", { name: "Afficher les projets" });
    // Le filtre COURANT n'est pas une action : du texte portant aria-current ; seul l'autre filtre est un lien.
    expect(within(nav).queryByRole("link", { name: "Clos" })).toBeNull();
    expect(within(nav).getByText("Clos").getAttribute("aria-current")).toBe("true");
    expect(within(nav).getByRole("link", { name: "En cours" }).getAttribute("aria-current")).toBeNull();
    expect(within(nav).getAllByRole("link")).toHaveLength(1);
    expect(screen.queryByRole("link", { name: "Projets clos" })).toBeNull();
    expect(screen.getByText("Rechercher un projet clos")).toBeTruthy();
  });

  it("état vide : une phrase, bouton « Ajouter » pour l'administrateur, aucune explication des droits pour un membre", () => {
    mountPage(actif("ADMINISTRATEUR"));
    expect(screen.getAllByRole("link", { name: /Ajouter/ }).length).toBeGreaterThanOrEqual(1);
    cleanup();
    mountPage(actif("MEMBRE"));
    expect(document.body.textContent).not.toMatch(/peuvent créer/);
    // « Ajouter » vit dans la barre haute (tests de la barre : slice18Shell) : la page ne le double pas, sauf dans l'état vide de qui peut créer un projet.
    expect(screen.queryByRole("link", { name: /Ajouter/ })).toBeNull();
  });

  it("pas de second « Ajouter » dans la page quand il y a des projets (le doublon avec la barre haute est supprimé)", () => {
    const open = [{ id: "p1", name: "Fête", status: "EN_COURS", actionsAttendues: 0, ligneAction: null, resume: { enCours: 1, valides: 0, refuses: 0 } }];
    mountPage(actif("ADMINISTRATEUR", { open }));
    expect(screen.getByRole("link", { name: /Fête/ })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Ajouter/ })).toBeNull();
  });
});
