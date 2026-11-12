// @vitest-environment jsdom
//
// Tranche 19, passe consolidée de corrections : double envoi, boîte occupée, réponses tardives, invitations (tous les liens), focus,
// navigation, erreurs répétées. Les doublures de `$app/forms` (enhance) et de `$app/navigation` (goto, afterNavigate) sont FIDÈLES :
// l'envoi n'est compté que s'il n'est pas annulé, la navigation « se termine » en appelant les `afterNavigate` enregistrés puis remet le
// focus sur <body> comme SvelteKit. LIMITE : ce n'est pas le vrai moteur de SvelteKit ; la vérification réelle (Chrome) est dans
// gan-harness/generator-state.md.
import "@testing-library/svelte/vitest";
import type { SubmitFunction } from "@sveltejs/kit";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";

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
import StatusMessage from "../../src/lib/components/StatusMessage.svelte";
import SujetForm from "../../src/lib/components/SujetForm.svelte";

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

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const inviteLink = (id: string, token: string, day: string) => ({ id, url: `https://app.test/rejoindre/${token}`, expiresAt: null, createdAt: `2026-11-${day}T10:00:00.000Z` });
const inviterPayload = (links: Array<ReturnType<typeof inviteLink>>) => ({ view: "inviter", groupId: "g1", groupName: "Amis", invitations: links, listFailed: false });
const LISTE_G1 = {
  view: "liste",
  rows: [
    { key: "groupe", label: "Un groupe", href: "/groupes/nouveau" },
    { key: "rejoindre", label: "Rejoindre un groupe", href: "/rejoindre" },
  ],
  group: { id: "g1", name: "Amis" },
  sujet: null,
  choose: null,
};

/** Déclencheur « Ajouter » ou « Inviter » : un vrai lien data-dialog, comme dans la barre haute et l'en-tête du groupe. */
function trigger(href: string, label: string) {
  const link = document.createElement("a");
  link.href = href;
  link.textContent = label;
  link.setAttribute("data-dialog", "");
  document.body.appendChild(link);
  return link;
}
const open = (link: HTMLElement) => link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
const dialogEl = () => document.querySelector("dialog")!;
const heldResponse = () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  return { gate, release };
};
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("double soumission : un seul envoi", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(LISTE_G1)));
  });

  it("boîte « Créer le groupe » : un double clic ne part qu'une fois, le bouton est aria-disabled pendant l'envoi, puis il redevient actif", async () => {
    render(AddDialog);
    const link = trigger("/ajouter?groupe=g1", "Ajouter");
    open(link);
    await fireEvent.click(await screen.findByRole("link", { name: "Un groupe" }));
    await fireEvent.input(await screen.findByLabelText("Nom du groupe"), { target: { value: "Village" } });
    const held = heldResponse();
    enhanceState.hold = held.gate;
    enhanceState.result = { type: "failure", status: 400, data: { name: "Village", error: "Ce nom existe déjà." } };
    const button = screen.getByRole("button", { name: "Créer le groupe" });
    await fireEvent.click(button);
    await fireEvent.click(button);
    await fireEvent.click(button);
    expect(enhanceState.posts).toHaveLength(1);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    held.release();
    await waitFor(() => expect(button.getAttribute("aria-disabled")).toBeNull());
    expect(screen.getByText("Ce nom existe déjà.")).toBeTruthy();
    enhanceState.hold = null;
    await fireEvent.click(button);
    await waitFor(() => expect(enhanceState.posts).toHaveLength(2));
    link.remove();
  });

  it("page de repli (sans fonction d'envoi de la boîte) : mêmes garanties pour les trois formulaires", async () => {
    const forms = [
      { view: render(GroupForm, { props: { form: null } }), button: "Créer le groupe" },
      { view: render(ProjectForm, { props: { form: null, cancelHref: "/x" } }), button: "Créer le projet" },
      { view: render(SujetForm, { props: { form: null, cancelHref: "/x" } }), button: "Proposer le sujet" },
    ];
    for (const { view, button } of forms) {
      enhanceState.posts.length = 0;
      const held = heldResponse();
      enhanceState.hold = held.gate;
      const target = within(view.container).getByRole("button", { name: button });
      await fireEvent.click(target);
      await fireEvent.click(target);
      expect(enhanceState.posts, button).toHaveLength(1);
      expect(target.getAttribute("aria-disabled")).toBe("true");
      held.release();
      await waitFor(() => expect(target.getAttribute("aria-disabled")).toBeNull());
      expect(enhanceState.updates).toBeGreaterThan(0);
    }
  });

  it("bandeau des demandes : un double clic sur « Accepter » ne décide qu'une fois", async () => {
    enhanceState.result = { type: "success", status: 200, data: {} };
    render(RequestsBanner, { props: { requests: [{ membershipId: "m1", userName: "Luc Petit" }, { membershipId: "m2", userName: "Jean Attente" }], open: true } });
    const held = heldResponse();
    enhanceState.hold = held.gate;
    const accept = screen.getByRole("button", { name: "Accepter la demande de Luc Petit" });
    await fireEvent.click(accept);
    await fireEvent.click(accept);
    expect(enhanceState.posts).toHaveLength(1);
    held.release();
    await waitFor(() => expect(accept.getAttribute("aria-disabled")).toBeNull());
  });

  it("bandeau : le focus ne bouge que si la décision a réussi (après un échec, il reste sur le bouton)", async () => {
    const requests = [{ membershipId: "m1", userName: "Luc Petit" }, { membershipId: "m2", userName: "Jean Attente" }];
    render(RequestsBanner, { props: { requests, open: true } });
    const accept = screen.getByRole("button", { name: "Accepter la demande de Luc Petit" });
    accept.focus();
    enhanceState.result = { type: "failure", status: 400, data: { error: "Déjà décidée." } };
    await fireEvent.click(accept);
    await waitFor(() => expect(enhanceState.updates).toBe(1));
    expect(document.activeElement).toBe(accept);
    enhanceState.result = { type: "success", status: 200, data: {} };
    await fireEvent.click(accept);
    await waitFor(() => expect(enhanceState.updates).toBe(2));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Accepter la demande de Jean Attente" })));
  });
});

describe("boîte occupée, boîte rouverte, navigation", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(LISTE_G1)));
  });

  async function openGroupForm() {
    render(AddDialog);
    const link = trigger("/ajouter?groupe=g1", "Ajouter");
    open(link);
    await fireEvent.click(await screen.findByRole("link", { name: "Un groupe" }));
    await fireEvent.input(await screen.findByLabelText("Nom du groupe"), { target: { value: "Village" } });
    return link;
  }

  it("fermer pendant l'envoi est impossible (Échap, croix, Annuler, fond) : aucune navigation surprise ; l'envoi annonce « Envoi en cours… »", async () => {
    const link = await openGroupForm();
    const held = heldResponse();
    enhanceState.hold = held.gate;
    enhanceState.result = { type: "redirect", status: 303, location: "/groupes/g9" };
    await fireEvent.click(screen.getByRole("button", { name: "Créer le groupe" }));
    await fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await fireEvent.click(screen.getByRole("button", { name: /Fermer la fenêtre/ }));
    await fireEvent.click(screen.getByRole("link", { name: "Annuler" }));
    await fireEvent.click(dialogEl());
    expect(document.querySelector("dialog[open]")).not.toBeNull();
    expect(screen.getByRole("button", { name: /Fermer la fenêtre/ }).getAttribute("aria-disabled")).toBe("true");
    await waitFor(() => expect(within(dialogEl()).getAllByRole("status").some((r) => r.textContent === "Envoi en cours…")).toBe(true));
    expect(nav.goto).not.toHaveBeenCalled();
    held.release();
    await waitFor(() => expect(nav.goto).toHaveBeenCalledWith("/groupes/g9", { invalidateAll: true }));
    expect(nav.goto).toHaveBeenCalledTimes(1);
    link.remove();
  });

  it("boîte rouverte pendant l'envoi : la réponse tardive est ignorée (ni navigation, ni erreur écrite dans l'autre vue)", async () => {
    const link = await openGroupForm();
    const held = heldResponse();
    enhanceState.hold = held.gate;
    enhanceState.result = { type: "redirect", status: 303, location: "/groupes/g9" };
    await fireEvent.click(screen.getByRole("button", { name: "Créer le groupe" }));
    open(link); // rouvre « Ajouter » : nouvelle session
    await screen.findByRole("heading", { level: 2, name: /Que voulez-vous ajouter/ });
    held.release();
    await sleep(30);
    expect(nav.goto).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { level: 2, name: /Que voulez-vous ajouter/ })).toBeTruthy();
    expect(screen.queryByLabelText("Nom du groupe")).toBeNull();
    link.remove();
  });

  it("après un succès : le focus va au titre de la page d'arrivée (h1 de <main>), pas sur BODY, malgré la remise à zéro de SvelteKit", async () => {
    const main = document.createElement("main");
    main.id = "contenu";
    main.tabIndex = -1;
    main.innerHTML = "<h1>Village</h1>";
    document.body.appendChild(main);
    const link = await openGroupForm();
    enhanceState.result = { type: "redirect", status: 303, location: "/groupes/g9" };
    await fireEvent.click(screen.getByRole("button", { name: "Créer le groupe" }));
    await waitFor(() => expect(document.activeElement).toBe(main.querySelector("h1")));
    expect(document.activeElement?.tagName).not.toBe("BODY");
    main.remove();
    link.remove();
  });

  it("ligne « navigation normale » (Rejoindre) : la navigation que la boîte a provoquée la ferme, sans rendre le focus à « Ajouter » ; le focus va à la nouvelle page", async () => {
    const main = document.createElement("main");
    main.tabIndex = -1;
    main.innerHTML = "<h1>Rejoindre un groupe</h1>";
    document.body.appendChild(main);
    const stop = (event: Event) => event.preventDefault(); // jsdom ne navigue pas : on évite l'erreur « not implemented »
    document.addEventListener("click", stop);
    render(AddDialog);
    const link = trigger("/ajouter?groupe=g1", "Ajouter");
    link.focus();
    open(link);
    await fireEvent.click(await screen.findByRole("link", { name: "Rejoindre un groupe" }));
    expect(document.querySelector("dialog[open]")).not.toBeNull();
    finishNavigation();
    await waitFor(() => expect(document.querySelector("dialog[open]")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(main.querySelector("h1")));
    expect(document.activeElement).not.toBe(link);
    document.removeEventListener("click", stop);
    main.remove();
    link.remove();
  });

  it("une navigation terminée qui N'EST PAS celle de la boîte (lien cliqué avant l'ouverture) ne ferme pas la boîte et ne fait perdre aucune saisie", async () => {
    const link = await openGroupForm();
    finishNavigation();
    await sleep(20);
    expect(document.querySelector("dialog[open]")).not.toBeNull();
    expect((screen.getByLabelText("Nom du groupe") as HTMLInputElement).value).toBe("Village");
    link.remove();
  });
});

describe("erreurs : focus sur le champ fautif, ré-annonce d'une même erreur", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(LISTE_G1)));
  });

  it("une erreur de validation dans la boîte place le focus sur le champ fautif ; la même erreur répétée le ramène et la ré-annonce", async () => {
    render(AddDialog);
    const link = trigger("/ajouter?groupe=g1", "Ajouter");
    open(link);
    await fireEvent.click(await screen.findByRole("link", { name: "Un groupe" }));
    await screen.findByLabelText("Nom du groupe");
    enhanceState.result = { type: "failure", status: 400, data: { name: "", error: "Il manque le nom du groupe." } };
    const button = screen.getByRole("button", { name: "Créer le groupe" });
    await fireEvent.click(button);
    const input = screen.getByLabelText("Nom du groupe");
    await waitFor(() => expect(document.activeElement).toBe(input));
    expect(input.getAttribute("aria-invalid")).toBe("true");
    // Même erreur, focus ailleurs : elle est ré-annoncée (texte retiré puis remis) et le focus revient.
    const alert = within(dialogEl()).getAllByRole("alert").find((el) => el.textContent?.includes("Il manque le nom"))!;
    const seen: string[] = [];
    new MutationObserver(() => seen.push((alert.textContent ?? "").trim())).observe(alert, { childList: true, characterData: true, subtree: true });
    // L'envoi précédent est terminé (le bouton n'est plus aria-disabled) : un nouvel envoi est permis.
    await waitFor(() => expect(button.getAttribute("aria-disabled")).toBeNull());
    screen.getByRole("link", { name: "Annuler" }).focus();
    await fireEvent.click(button);
    await waitFor(() => expect(document.activeElement).toBe(input));
    await waitFor(() => expect(seen).toContain(""));
    expect(seen[seen.length - 1]).toContain("Il manque le nom du groupe.");
    link.remove();
  });

  it("sujet : aria-invalid seulement sur le champ réellement fautif (titre OU description), message relié à ce champ", () => {
    const { container } = render(SujetForm, { props: { form: { title: "Un titre", description: "", field: "description", error: "Il manque la description du sujet." }, cancelHref: "/x" } });
    const title = screen.getByLabelText("Titre du sujet");
    const description = screen.getByLabelText("Description");
    const alert = container.querySelector('[role="alert"]')!;
    expect(description.getAttribute("aria-invalid")).toBe("true");
    expect(description.getAttribute("aria-describedby")).toContain(alert.id);
    expect(title.getAttribute("aria-invalid")).toBeNull();
    expect(title.getAttribute("aria-describedby") ?? "").not.toContain(alert.id);
    cleanup();
    render(SujetForm, { props: { form: { title: "", description: "d", field: "title", error: "Il manque le titre du sujet." }, cancelHref: "/x" } });
    expect(screen.getByLabelText("Titre du sujet").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByLabelText("Description").getAttribute("aria-invalid")).toBeNull();
    cleanup();
    // Refus de l'API : pas de champ désigné, donc aucun aria-invalid mensonger.
    render(SujetForm, { props: { form: { title: "t", description: "d", error: "Vous n'avez pas le droit de proposer un sujet ici." }, cancelHref: "/x" } });
    expect(document.querySelector('[aria-invalid="true"]')).toBeNull();
  });

  it("sujet dans la boîte : l'erreur de description focalise la description", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ view: "sujet", projectId: "p1", projectName: "Fête", needsValidation: false, closed: false })));
    enhanceState.result = { type: "failure", status: 400, data: { title: "T", description: "", field: "description", error: "Il manque la description du sujet." } };
    render(AddDialog);
    const link = trigger("/projets/p1/sujets/nouveau", "Proposer");
    open(link);
    await fireEvent.input(await screen.findByLabelText("Titre du sujet"), { target: { value: "T" } });
    await fireEvent.click(screen.getByRole("button", { name: "Proposer le sujet" }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Description")));
    expect(screen.getByLabelText("Titre du sujet").getAttribute("aria-invalid")).toBeNull();
    link.remove();
  });

  it("champs obligatoires annoncés visuellement (une phrase) dans « Proposer un sujet »", () => {
    render(SujetForm, { props: { form: null, cancelHref: "/x" } });
    expect(screen.getByText("Tous les champs sont obligatoires.")).toBeTruthy();
  });

  it("pas de <p> dans un <p> (aide « ? » dans une ligne d'indice) : groupe et invitation", () => {
    const group = render(GroupForm, { props: { form: null } });
    expect(group.container.querySelector("p p")).toBeNull();
    expect(group.container.querySelector(".hint")?.tagName).toBe("DIV");
    cleanup();
    const invite = render(InviteForm, { props: { invitations: [inviteLink("i1", "a", "01")] } });
    expect(invite.container.querySelector("p p")).toBeNull();
  });
});

describe("invitation dans la boîte : tous les liens, « Nouveau lien », « Désactiver »", () => {
  /** Boîte « Inviter » ouverte sur `links` ; le premier rechargement (et les suivants) passent par `reload`. */
  async function openInviter(links: Array<ReturnType<typeof inviteLink>>, reload: () => Promise<Response> = async () => jsonResponse(inviterPayload(links))) {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls += 1;
        return calls === 1 ? jsonResponse(inviterPayload(links)) : reload();
      }),
    );
    render(AddDialog);
    const link = trigger("/groupes/g1/inviter", "Inviter");
    open(link);
    await waitFor(() => expect(within(dialogEl()).queryByText("Chargement…")).toBeNull());
    return link;
  }
  const statusText = () =>
    within(dialogEl())
      .getAllByRole("status")
      .map((r) => r.textContent?.trim())
      .filter(Boolean);

  it("TOUS les liens actifs sont listés, chacun avec Copier et Désactiver ; un seul « Nouveau lien »", async () => {
    const link = await openInviter([inviteLink("i2", "b", "02"), inviteLink("i1", "a", "01")]);
    await waitFor(() => expect(within(dialogEl()).getAllByRole("button", { name: /^Copier le lien d'invitation/ })).toHaveLength(2));
    const fields = within(dialogEl()).getAllByRole("textbox") as HTMLInputElement[];
    expect(fields.map((f) => f.value)).toEqual(["https://app.test/rejoindre/b", "https://app.test/rejoindre/a"]);
    expect(within(dialogEl()).getAllByRole("button", { name: /^Désactiver ce lien/ })).toHaveLength(2);
    expect(within(dialogEl()).getAllByRole("button", { name: "Nouveau lien" })).toHaveLength(1);
    // Chaque champ a un nom distinct (la date de création), pour ne pas confondre les liens.
    expect(new Set(fields.map((f) => f.labels?.[0]?.textContent)).size).toBe(2);
    link.remove();
  });

  it("« Nouveau lien » : annoncé (role=status) avec l'avertissement que l'ancien reste valable ; le nouveau lien apparaît à côté de l'ancien ; le focus va sur lui", async () => {
    const link = await openInviter([inviteLink("i1", "a", "01")], async () => jsonResponse(inviterPayload([inviteLink("i2", "b", "02"), inviteLink("i1", "a", "01")])));
    const button = await screen.findByRole("button", { name: "Nouveau lien" });
    enhanceState.byAction["/groupes/g1/inviter?/generate"] = { type: "success", status: 200, data: { invitation: { id: "i2" } } };
    await fireEvent.click(button);
    await waitFor(() => expect(within(dialogEl()).getAllByRole("textbox")).toHaveLength(2));
    expect(enhanceState.posts.map((p) => p.action)).toEqual(["/groupes/g1/inviter?/generate"]);
    await waitFor(() => expect(statusText()).toContain("Nouveau lien créé. Le lien précédent reste valable tant que vous ne le désactivez pas."));
    expect(document.activeElement).toBe(within(dialogEl()).getAllByRole("textbox")[0]);
    link.remove();
  });

  it("double clic sur « Créer un lien » : un seul lien créé (bouton aria-disabled), annonce « Lien d'invitation créé. », focus sur le champ", async () => {
    const link = await openInviter([], async () => jsonResponse(inviterPayload([inviteLink("i1", "a", "01")])));
    const create = await screen.findByRole("button", { name: "Créer un lien" });
    const held = heldResponse();
    enhanceState.hold = held.gate;
    enhanceState.byAction["/groupes/g1/inviter?/generate"] = { type: "success", status: 200, data: { invitation: { id: "i1" } } };
    await fireEvent.click(create);
    await fireEvent.click(create);
    expect(enhanceState.posts).toHaveLength(1);
    expect(create.getAttribute("aria-disabled")).toBe("true");
    held.release();
    await waitFor(() => expect(within(dialogEl()).getAllByRole("textbox")).toHaveLength(1));
    await waitFor(() => expect(statusText()).toContain("Lien d'invitation créé."));
    expect(document.activeElement).toBe(within(dialogEl()).getByRole("textbox"));
    link.remove();
  });

  it("« Désactiver » : confirmation (focus sur « Désactiver »), « Garder le lien » rend le focus ; la désactivation poste le bon lien, recharge, annonce et refocalise le lien suivant", async () => {
    const link = await openInviter([inviteLink("i2", "b", "02"), inviteLink("i1", "a", "01")], async () => jsonResponse(inviterPayload([inviteLink("i1", "a", "01")])));
    const asks = await waitFor(() => {
      const found = within(dialogEl()).getAllByRole("button", { name: /^Désactiver ce lien/ });
      if (found.length !== 2) throw new Error("liens pas encore affichés");
      return found;
    });
    await fireEvent.click(asks[0]!);
    const confirm = within(dialogEl()).getByRole("button", { name: "Désactiver" });
    await waitFor(() => expect(document.activeElement).toBe(confirm));
    await fireEvent.click(within(dialogEl()).getByRole("button", { name: "Garder le lien" }));
    await waitFor(() => expect(document.activeElement).toBe(within(dialogEl()).getAllByRole("button", { name: /^Désactiver ce lien/ })[0]));
    await fireEvent.click(within(dialogEl()).getAllByRole("button", { name: /^Désactiver ce lien/ })[0]!);
    enhanceState.byAction["/groupes/g1/inviter?/revoke"] = { type: "success", status: 200, data: { revoked: true } };
    await fireEvent.click(within(dialogEl()).getByRole("button", { name: "Désactiver" }));
    await waitFor(() => expect(within(dialogEl()).getAllByRole("textbox")).toHaveLength(1));
    expect(enhanceState.posts).toEqual([{ action: "/groupes/g1/inviter?/revoke", body: "invitationId=i2" }]);
    await waitFor(() => expect(statusText()).toContain("Ce lien est désactivé. Un autre lien reste actif."));
    expect(document.activeElement).toBe(within(dialogEl()).getByRole("textbox"));
    link.remove();
  });

  it("désactiver le dernier lien : le focus va sur « Créer un lien » (le bouton qui remplace) et le message ne laisse pas croire qu'un lien reste", async () => {
    const link = await openInviter([inviteLink("i1", "a", "01")], async () => jsonResponse(inviterPayload([])));
    await fireEvent.click(await screen.findByRole("button", { name: /^Désactiver ce lien/ }));
    enhanceState.byAction["/groupes/g1/inviter?/revoke"] = { type: "success", status: 200, data: { revoked: true } };
    await fireEvent.click(within(dialogEl()).getByRole("button", { name: "Désactiver" }));
    const create = await screen.findByRole("button", { name: "Créer un lien" });
    await waitFor(() => expect(document.activeElement).toBe(create));
    await waitFor(() => expect(statusText()).toContain("Ce lien est désactivé."));
    link.remove();
  });

  it("rechargement en erreur (réponse non ok) : un message d'erreur annoncé (role=alert), jamais avalé, et pas de faux « Nouveau lien créé »", async () => {
    const link = await openInviter([inviteLink("i1", "a", "01")], async () => new Response("{}", { status: 500 }));
    enhanceState.byAction["/groupes/g1/inviter?/generate"] = { type: "success", status: 200, data: {} };
    await fireEvent.click(await screen.findByRole("button", { name: "Nouveau lien" }));
    await waitFor(() => expect(within(dialogEl()).getAllByRole("alert").some((a) => a.textContent?.includes("Les liens n'ont pas pu être relus"))).toBe(true));
    expect(statusText().join(" ")).not.toContain("Nouveau lien créé");
    link.remove();
  });

  it("rechargement en erreur (réseau coupé) : même message d'erreur, pas de promesse rejetée non gérée", async () => {
    const link = await openInviter([inviteLink("i1", "a", "01")], async () => {
      throw new TypeError("réseau coupé");
    });
    enhanceState.byAction["/groupes/g1/inviter?/generate"] = { type: "success", status: 200, data: {} };
    await fireEvent.click(await screen.findByRole("button", { name: "Nouveau lien" }));
    await waitFor(() => expect(within(dialogEl()).getAllByRole("alert").some((a) => a.textContent?.includes("Les liens n'ont pas pu être relus"))).toBe(true));
    link.remove();
  });

  it("réponse tardive du rechargement : elle ne remplace PAS la vue d'une boîte rouverte (« Que voulez-vous ajouter ? » reste la liste)", async () => {
    const late = heldResponse();
    const link = await openInviter([inviteLink("i1", "a", "01")], async () => {
      await late.gate;
      return jsonResponse(inviterPayload([inviteLink("i2", "b", "02"), inviteLink("i1", "a", "01")]));
    });
    enhanceState.byAction["/groupes/g1/inviter?/generate"] = { type: "success", status: 200, data: {} };
    await fireEvent.click(await screen.findByRole("button", { name: "Nouveau lien" }));
    // Pendant l'attente, la boîte est rouverte sur « Ajouter » (nouvelle session) : ses requêtes à elle répondent tout de suite.
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    fetchMock.mockImplementation(async () => jsonResponse(LISTE_G1));
    const other = trigger("/ajouter?groupe=g1", "Ajouter");
    open(other);
    await screen.findByRole("heading", { level: 2, name: /Que voulez-vous ajouter/ });
    late.release();
    await sleep(60);
    expect(screen.getByRole("heading", { level: 2, name: /Que voulez-vous ajouter/ })).toBeTruthy();
    expect(within(dialogEl()).queryByRole("textbox")).toBeNull();
    expect(within(dialogEl()).queryByText("Nouveau lien")).toBeNull();
    link.remove();
    other.remove();
  });

  it("« Lien copié. » est ré-annoncé au second clic (le texte est retiré puis remis dans la région status)", async () => {
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: vi.fn(async () => undefined) } });
    const { container } = render(InviteForm, { props: { invitations: [inviteLink("i1", "a", "01")] } });
    const copy = await screen.findByRole("button", { name: "Copier le lien d'invitation" });
    const region = Array.from(container.querySelectorAll('[role="status"]')).at(-1) as HTMLElement;
    const seen: string[] = [];
    new MutationObserver(() => seen.push((region.textContent ?? "").trim())).observe(region, { childList: true, characterData: true, subtree: true });
    await fireEvent.click(copy);
    await waitFor(() => expect(seen).toContain("Lien copié."));
    seen.length = 0;
    await fireEvent.click(copy);
    await waitFor(() => expect(seen).toEqual(expect.arrayContaining(["", "Lien copié."])));
    expect(seen.indexOf("")).toBeLessThan(seen.lastIndexOf("Lien copié."));
  });
});

describe("boîte : charge utile inattendue, refus, projet de contexte", () => {
  it("une réponse 200 qui n'est pas la nôtre (page HTML d'un proxy, objet d'erreur) : message d'erreur et page complète, pas de « chargement » sans fin", async () => {
    for (const body of ["<html>proxy</html>", JSON.stringify({ error: "X" }), JSON.stringify({ view: "inconnue" })]) {
      vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 200 })));
      const link = trigger("/ajouter?groupe=g1", "Ajouter");
      const view = render(AddDialog);
      open(link);
      expect(await screen.findByText("Impossible d'ouvrir cette fenêtre pour le moment.")).toBeTruthy();
      expect(screen.getByRole("link", { name: "Ouvrir la page complète" }).getAttribute("href")).toBe("/ajouter?groupe=g1");
      view.unmount();
      link.remove();
    }
  });

  it("un refus (403 de l'API sur « inviter ») s'affiche comme un refus clair, pas comme « liens illisibles »", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ view: "refus", message: "Seul un administrateur actif de ce groupe peut inviter." })));
    render(AddDialog);
    const link = trigger("/groupes/g1/inviter", "Inviter");
    open(link);
    expect(await screen.findByText("Seul un administrateur actif de ce groupe peut inviter.")).toBeTruthy();
    expect(screen.queryByText(/ne peuvent pas être lus/)).toBeNull();
    link.remove();
  });

  it("projet de contexte (page d'un projet) : « Un sujet » va droit au formulaire de ce projet, sans liste de projets", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          view: "liste",
          rows: [{ key: "sujet", label: "Un sujet", href: "/projets/p1/sujets/nouveau" }],
          group: { id: "g1", name: "Amis" },
          sujet: { projects: [{ id: "p1", name: "Fête" }], defaultProjectId: "p1", needsValidation: true, groupId: "g1" },
          choose: null,
        }),
      ),
    );
    render(AddDialog);
    const link = trigger("/ajouter?projet=p1", "Ajouter");
    open(link);
    await fireEvent.click(await screen.findByRole("link", { name: "Un sujet" }));
    await screen.findByLabelText("Titre du sujet");
    expect(screen.queryByLabelText("Projet")).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Un sujet dans « Fête »" })).toBeTruthy();
    link.remove();
  });
});

describe("StatusMessage : une même erreur répétée est ré-annoncée", () => {
  it("un nouveau `nonce` avec le MÊME texte retire puis remet le message (région vivante) et redonne le focus", async () => {
    const view = render(StatusMessage, { props: { message: "Il manque le nom.", tone: "error", focusable: true, nonce: {} } });
    const alert = screen.getByRole("alert");
    await waitFor(() => expect(document.activeElement).toBe(alert));
    const seen: string[] = [];
    new MutationObserver(() => seen.push((alert.textContent ?? "").trim())).observe(alert, { childList: true, characterData: true, subtree: true });
    (document.activeElement as HTMLElement).blur();
    await view.rerender({ message: "Il manque le nom.", tone: "error", focusable: true, nonce: {} });
    await waitFor(() => expect(seen).toContain(""));
    await waitFor(() => expect(seen[seen.length - 1]).toBe("Il manque le nom."));
    await waitFor(() => expect(document.activeElement).toBe(alert));
  });

  it("sans nouveau nonce (même texte), rien ne clignote", async () => {
    const nonce = {};
    const view = render(StatusMessage, { props: { message: "Texte", tone: "error", nonce } });
    const alert = screen.getByRole("alert");
    const seen: string[] = [];
    new MutationObserver(() => seen.push((alert.textContent ?? "").trim())).observe(alert, { childList: true, characterData: true, subtree: true });
    await view.rerender({ message: "Texte", tone: "error", nonce });
    await sleep(20);
    expect(seen).toEqual([]);
  });
});
