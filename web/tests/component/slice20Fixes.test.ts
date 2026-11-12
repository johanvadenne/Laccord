// @vitest-environment jsdom
//
// Tranche 20, passe de corrections : focus après approbation / clôture (jamais <body>), erreurs de masquage et de signalement visibles et
// reliées, boutons à bascule sans vol de focus, groupes nommés, noms accessibles qui contiennent le texte visible, retour à la liste de la
// boîte. Doublures de `$app/forms` (enhance qui ne fait rien) et de `$app/navigation` (afterNavigate appelé à la demande, puis <body> focalisé,
// comme SvelteKit à la fin d'une navigation). LIMITE : pas le vrai moteur de SvelteKit ; la vérification réelle (Chrome) est dans generator-state.md.
import "@testing-library/svelte/vitest";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";

vi.mock("$app/forms", () => ({
  deserialize: (text: string) => JSON.parse(text),
  applyAction: async () => undefined,
  enhance: () => ({ destroy: () => undefined }),
}));

const nav = vi.hoisted(() => ({ afterNavigate: [] as Array<() => void> }));
vi.mock("$app/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$app/navigation")>()),
  goto: async () => undefined,
  afterNavigate: (callback: () => void) => {
    nav.afterNavigate.push(callback);
  },
}));

import AvisChoice from "../../src/lib/components/AvisChoice.svelte";
import ContribDialog from "../../src/lib/components/ContribDialog.svelte";
import ReasonBalance from "../../src/lib/components/ReasonBalance.svelte";
import { focusFirstError } from "../../src/lib/dialogFocus";
import CompteRendu from "../../src/routes/sujets/[sujetId]/compte-rendu/+page.svelte";
import Raison from "../../src/routes/sujets/[sujetId]/raisons/[argumentId]/+page.svelte";
import VoteFinal from "../../src/routes/sujets/[sujetId]/vote-final/+page.svelte";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});
beforeEach(() => {
  nav.afterNavigate.length = 0;
});
afterEach(() => {
  cleanup();
  document.querySelectorAll("a[data-contrib]").forEach((el) => el.remove());
  vi.unstubAllGlobals();
  document.documentElement.style.overflow = "";
});

/** `<main>` comme dans la vraie mise en page (FormErrorFocus et focusPageContent le cherchent). */
function inMain(component: never, props: Record<string, unknown>) {
  const main = document.createElement("main");
  document.body.append(main);
  return render(component, { target: main, props } as never);
}

const ligne = (cle: string, texte: string) => ({ cle, texte });
const compteRenduData = (over: Record<string, unknown> = {}) => ({
  forbidden: false,
  sujet: { id: "s1", title: "Un sujet" },
  isActive: true,
  isAdmin: true,
  noCompteRendu: false,
  userId: "u1",
  memberNames: [],
  publishedMessage: null,
  view: {
    compteRendu: {
      id: "cr1",
      statut: "EN_RELECTURE",
      relectureDeadline: null,
      contenuActuel: {
        enBref: [],
        sections: {
          leSujet: { titre: "Le sujet", lignes: [ligne("description", "Une description")] },
          participation: { titre: "Participation", lignes: [ligne("participants", "5 participant(s) distinct(s) au débat.")] },
          argumentsPour: { titre: "Raisons d'être pour", lignes: [ligne("a1", "« Raison A » — 10 d'accord, 0 pas d'accord."), ligne("a2", "« Raison B » — 0 d'accord, 0 pas d'accord.")] },
          argumentsContre: { titre: "Raisons d'être contre", lignes: [ligne("c1", "« Raison C » — 1 d'accord, 2 pas d'accord.")] },
        },
      },
    },
    notes: [],
    signalements: [],
  },
  ...over,
});

describe("compte rendu : confirmation focalisée, jamais <body>", () => {
  it("après « Approuver » : le message d'état (role=status) annonce l'approbation et prend le focus", async () => {
    inMain(CompteRendu as never, { data: compteRenduData(), form: null });
    expect(screen.queryByText(/approuvé et publié\. Le vote final/)).toBeNull();
    cleanup();
    inMain(CompteRendu as never, { data: compteRenduData(), form: { approved: true } });
    const status = await screen.findByText("Le compte rendu est approuvé et publié. Le vote final est ouvert.");
    const box = status.closest("[role='status']") as HTMLElement;
    expect(box).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(box));
    expect(document.activeElement).not.toBe(document.body);
  });

  it("arrivée après « Clore le débat » : la confirmation est annoncée et focalisée APRÈS la navigation (SvelteKit remet <body>)", async () => {
    inMain(CompteRendu as never, { data: compteRenduData({ publishedMessage: "Le débat est clos. Relisez le compte rendu avant sa publication." }), form: null });
    // Fin de navigation : SvelteKit appelle afterNavigate puis blur l'élément actif.
    (document.activeElement as HTMLElement | null)?.blur();
    for (const callback of nav.afterNavigate) callback();
    (document.activeElement as HTMLElement | null)?.blur();
    const box = document.getElementById("cr-notice")!;
    expect(box.getAttribute("role")).toBe("status");
    await waitFor(() => expect(document.activeElement).toBe(box));
  });

  it("une seule entrée « Signaler » par section (l'action vise la section), résultats établis repliés, décompte sans zéro inutile", () => {
    inMain(CompteRendu as never, { data: compteRenduData(), form: null });
    const signaler = screen.getAllByText("Signaler");
    // Le sujet, raisons pour, raisons contre (éditables) + participation (verrouillée, dans le bloc replié) = 4 sections, 4 boutons, pas un par ligne.
    expect(signaler).toHaveLength(4);
    const locked = document.querySelector("details.locked") as HTMLDetailsElement;
    expect(locked.open).toBe(false);
    expect(locked.textContent).toContain("5 participants distincts au débat.");
    expect(document.body.textContent).toContain("« Raison A » (10 d'accord)");
    expect(document.body.textContent).toContain("« Raison B » (aucune réaction)");
    expect(document.body.textContent).not.toContain("raison(s)");
    // « Retirer » reste par ligne éditable (clé de ligne dans l'action), avec un nom distinct.
    const retirer = screen.getAllByRole("button", { name: /^Retirer la ligne/ });
    expect(new Set(retirer.map((b) => b.getAttribute("aria-label"))).size).toBe(retirer.length);
  });

  it("erreur de signalement : le panneau de la section fautive est ouvert, l'alerte est annoncée", async () => {
    inMain(CompteRendu as never, { data: compteRenduData(), form: { error: "Le commentaire est obligatoire.", context: "signal-argumentsPour" } });
    const details = document.getElementById("commentaire-argumentsPour")!.closest("details") as HTMLDetailsElement;
    expect(details.open).toBe(true);
    expect((await screen.findAllByRole("alert")).some((a) => (a.textContent ?? "").includes("Le commentaire est obligatoire."))).toBe(true);
  });
});

const camps = { POUR: { count: 1, comments: [{ id: "v1", text: "Un commentaire", masked: false }] }, CONTRE: null, ABSTENTION: null };
const voteData = (over: Record<string, unknown> = {}) => ({
  forbidden: false,
  sujet: { id: "s1", title: "Un sujet", status: "VOTE_FINAL" },
  isActive: true,
  isAdmin: true,
  pending: null,
  points: [],
  deadline: null,
  results: { revealed: true, participantCount: 3, activeMemberCount: 4, verdict: "VALIDE", motif: null, motifLabel: "Adopté", prolonge: false, tally: { pour: 2, contre: 1, abstention: 0 }, participationRatio: 0.75, quorumRatio: 0.5, evolutionAvis: null, comments: camps },
  ...over,
});

describe("vote final", () => {
  it("résultat révélé : l'erreur de masquage est ANNONCÉE, reliée au champ du motif, dans un panneau ouvert", async () => {
    inMain(VoteFinal as never, { data: voteData(), form: { error: "Indiquez le motif du masquage.", field: "motif-v1", context: "mask-v1", commentaire: "" } });
    const alert = (await screen.findAllByRole("alert")).find((a) => (a.textContent ?? "").includes("Indiquez le motif du masquage."))!;
    expect(alert).toBeTruthy();
    const field = document.getElementById("motif-v1") as HTMLInputElement;
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(field.getAttribute("aria-describedby")).toBe(alert.id);
    expect((field.closest("details.mask") as HTMLDetailsElement).open).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(field));
  });

  it("refus de l'API (droit) : message annoncé, le champ n'est PAS marqué invalide", async () => {
    inMain(VoteFinal as never, { data: voteData(), form: { error: "Seul un administrateur peut masquer.", field: null, context: "mask-v1", commentaire: "" } });
    expect((await screen.findAllByRole("alert")).some((a) => (a.textContent ?? "").includes("Seul un administrateur"))).toBe(true);
    expect(document.getElementById("motif-v1")!.getAttribute("aria-invalid")).toBeNull();
  });

  it("succès du masquage : confirmation focalisée ; « Masquer ce commentaire » : le nom commence par le texte visible", async () => {
    inMain(VoteFinal as never, { data: voteData(), form: { masked: "v1" } });
    const status = (await screen.findByText("Le commentaire est masqué.")).closest("[role='status']") as HTMLElement;
    await waitFor(() => expect(document.activeElement).toBe(status));
    cleanup();
    inMain(VoteFinal as never, { data: voteData(), form: null });
    const summary = screen.getByText("Masquer ce commentaire");
    expect(summary.getAttribute("aria-label")!.startsWith("Masquer ce commentaire")).toBe(true);
  });

  it("résultat : barres lues une seule fois (piste masquée), pas de rôle redondant, titres imbriqués", () => {
    inMain(VoteFinal as never, { data: voteData(), form: null });
    expect(document.querySelector(".bar-track")!.getAttribute("aria-hidden")).toBe("true");
    expect(document.querySelector("[role='img']")).toBeNull();
    expect(document.querySelector("details.fold h2")).toBeTruthy();
  });

  it("vote enregistré : « jusqu'au 16 novembre à 9 h 53 », jamais « jusqu'à le »", async () => {
    const results = { revealed: false, participantCount: 3, ownVote: "POUR", warnLowParticipation: false };
    const deadline = { chip: "Se termine le 16 novembre", until: "le 16 novembre à 9 h 53", upTo: "jusqu'au 16 novembre à 9 h 53" };
    inMain(VoteFinal as never, { data: voteData({ results, deadline, isAdmin: false }), form: { voted: true } });
    expect(await screen.findByText("Votre vote est enregistré. Vous pouvez le modifier jusqu'au 16 novembre à 9 h 53.")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/jusqu'à le /);
    // Le groupe de choix est un fieldset natif (pas de rôle radiogroup redondant).
    const group = document.querySelector("fieldset")!;
    expect(group.getAttribute("role")).toBeNull();
  });

  it("aucun choix : alerte annoncée et reliée au groupe, le focus finit sur le premier choix", async () => {
    const results = { revealed: false, participantCount: 3, ownVote: null, warnLowParticipation: false };
    inMain(VoteFinal as never, { data: voteData({ results, isAdmin: false }), form: { error: "Choisissez Pour, Contre ou Abstention.", field: "valeur", commentaire: "" } });
    expect((await screen.findAllByRole("alert")).some((a) => (a.textContent ?? "").includes("Choisissez Pour, Contre ou Abstention."))).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector('input[name="valeur"]')), { timeout: 1500 });
    expect(document.querySelector("fieldset")!.getAttribute("aria-describedby")).toBe("vote-erreur");
  });
});

const argument = {
  id: "a1", sujetId: "s1", authorUserId: null, orientation: "POUR", text: "Une raison", detail: null, linkedFromArgumentId: null, withdrawnAt: null,
  withdrawnTextCleared: false, createdAt: "", dAccordCount: 24, pasDAccordCount: 0, replyCount: 0, locked: false, precisedByArgumentId: null,
  ownReaction: null, estAnonyme: false, displayAuthorUserId: null, pseudonymeNumero: null, isOwnContribution: false, isMasked: false, maskedReason: null,
};

describe("page d'une raison", () => {
  const raisonData = { sujetId: "s1", sujetTitle: "Un sujet", arg: argument, replies: [], memberNames: [], userId: "u1", canWrite: true, canReport: true };

  it("erreur de signalement : le panneau est OUVERT, l'alerte est annoncée et reçoit le focus, le select n'est pas invalide", async () => {
    inMain(Raison as never, { data: raisonData, form: { error: "Vous avez déjà signalé cette raison.", context: "report" } });
    const details = document.getElementById("motif")!.closest("details") as HTMLDetailsElement;
    expect(details.open).toBe(true);
    expect(document.getElementById("motif")!.getAttribute("aria-invalid")).toBeNull();
    const alert = (await screen.findAllByRole("alert")).find((a) => (a.textContent ?? "").includes("déjà signalé"))!;
    await waitFor(() => expect(document.activeElement).toBe(alert));
  });

  it("« D'accord 24 » : le nom accessible commence par le texte visible", () => {
    inMain(Raison as never, { data: raisonData, form: null });
    const button = screen.getByRole("button", { name: /^D'accord 24/ });
    expect(button.textContent).toContain("D'accord 24");
    expect(button.getAttribute("aria-label")).toBe("D'accord 24, avec : Une raison");
  });
});

describe("focusFirstError : ne revendique que le focus réellement pris", () => {
  it("un fieldset invalide (non focalisable) sans alerte : faux ; avec une alerte : le focus va sur l'alerte", () => {
    document.body.innerHTML = '<main><fieldset aria-invalid="true"><legend>x</legend></fieldset></main>';
    expect(focusFirstError(document.querySelector("main")!)).toBe(false);
    document.body.innerHTML = '<main><fieldset aria-invalid="true"><legend>x</legend></fieldset><p role="alert">Erreur</p></main>';
    expect(focusFirstError(document.querySelector("main")!)).toBe(true);
    expect(document.activeElement).toBe(document.querySelector("[role='alert']"));
  });
  it("un champ focalisable invalide : vrai, focus pris", () => {
    document.body.innerHTML = '<main><input aria-invalid="true" /></main>';
    expect(focusFirstError(document.querySelector("main")!)).toBe(true);
    expect(document.activeElement).toBe(document.querySelector("input"));
  });
});

describe("boutons à bascule et noms accessibles", () => {
  it("avis Pour / Contre / Sans avis : groupe nommé par son titre", () => {
    const host = document.createElement("div");
    host.innerHTML = '<h2 id="h-block">Votre avis pour l\'instant</h2>';
    document.body.append(host);
    render(AvisChoice, { target: host, props: { action: "?/avis", current: "POUR" } });
    const group = screen.getByRole("group", { name: "Votre avis pour l'instant" });
    expect(group.querySelectorAll("button[aria-pressed]")).toHaveLength(3);
  });

  it("balance : titres h3 avec « raisons » lu, « Tout voir et répondre » contient son texte visible, aucun role=status par raison masquée", () => {
    const masked = { ...argument, id: "m", text: null, isMasked: true, maskedReason: "Masquée par un modérateur." };
    const side = (items: unknown[]) => ({ shown: items, remainingCount: 0, totalCount: items.length });
    render(ReasonBalance, { sujetId: "s1", balance: { pour: side([argument, masked]), contre: side([]) } as never, names: new Map(), reactAction: "?/reagir", canReact: true });
    expect(screen.getByRole("heading", { level: 3, name: /^Pour 2\s*raisons$/ })).toBeTruthy();
    expect(document.querySelectorAll("h2")).toHaveLength(0);
    const all = screen.getByRole("link", { name: "Tout voir et répondre, raisons pour" });
    expect(all.textContent).toBe("Tout voir et répondre");
    expect(document.querySelector("[role='status']")).toBeNull();
    expect(screen.getByRole("button", { name: "D'accord 24, avec : Une raison" })).toBeTruthy();
  });
});

describe("boîte d'ajout : « Retour à la liste »", () => {
  it("redonne le focus au titre de la boîte (jamais <body>)", async () => {
    const rows = ["pour", "contre", "question"].map((key) => ({ key, label: `Une ${key}`, href: `/sujets/s1/ajouter?type=${key}` }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ view: "contrib", sujetId: "s1", rows, selected: null, anonymatMode: "MIXTE", members: [] }), { status: 200, headers: { "content-type": "application/json" } })),
    );
    render(ContribDialog);
    const link = document.createElement("a");
    link.href = "/sujets/s1/ajouter";
    link.setAttribute("data-contrib", "");
    link.textContent = "Ajouter";
    document.body.append(link);
    await fireEvent.click(link);
    await fireEvent.click(await screen.findByRole("link", { name: "Une pour" }));
    await screen.findByLabelText("Votre raison pour");
    await fireEvent.click(screen.getByRole("link", { name: "Retour à la liste" }));
    const title = await screen.findByRole("heading", { name: "Que voulez-vous ajouter ?" });
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(document.activeElement).not.toBe(document.body);
  });
});

import Realisation from "../../src/routes/sujets/[sujetId]/realisation/+page.svelte";
import StatusMessage from "../../src/lib/components/StatusMessage.svelte";
import SujetTabs from "../../src/lib/components/SujetTabs.svelte";

describe("réalisation, onglets, confirmations", () => {
  const real = (role: "administrateur" | "moderateur" | "membre") => ({
    forbidden: false, sujet: { id: "s1", title: "Un sujet", status: "REALISATION" }, isActive: true, isAdmin: role === "administrateur",
    isAdminOrModo: role !== "membre", responsables: [], taches: [], memberNames: [], userId: "u1", ownResponsable: null, isResponsable: false,
  });

  it("tâche : le champ en erreur est relié à son message (aria-describedby)", async () => {
    inMain(Realisation as never, { data: real("administrateur"), form: { error: "Le titre de la tâche est obligatoire.", context: "tache" } });
    const field = document.getElementById("tache-titre")!;
    expect(field.getAttribute("aria-invalid")).toBe("true");
    const message = document.getElementById(field.getAttribute("aria-describedby")!)!;
    expect(message.textContent).toContain("Le titre de la tâche est obligatoire.");
    expect(message.getAttribute("role")).toBe("alert");
  });

  it("le modérateur peut créer une tâche (comme l'API et le spec E-3) ; un membre ne le peut pas", () => {
    inMain(Realisation as never, { data: real("moderateur"), form: null });
    expect(document.getElementById("tache-titre")).toBeTruthy();
    cleanup();
    inMain(Realisation as never, { data: real("membre"), form: null });
    expect(document.getElementById("tache-titre")).toBeNull();
  });

  it("une confirmation NON focalisable est annoncée sans arracher le focus au bouton à bascule", async () => {
    const button = document.createElement("button");
    button.textContent = "D'accord 3";
    document.body.append(button);
    button.focus();
    const view = render(StatusMessage, { message: null, tone: "success", focusable: false });
    await view.rerender({ message: "Votre réaction est enregistrée.", tone: "success", focusable: false });
    expect(screen.getByRole("status").textContent).toContain("Votre réaction est enregistrée.");
    expect(document.activeElement).toBe(button);
    button.remove();
  });

  it("liens d'onglet : data-sveltekit-keepfocus (le focus ne repart pas sur <body>)", () => {
    render(SujetTabs, { sujetId: "s1", active: "debat", tabs: [{ key: "debat", label: "Débat", count: 9, name: "Débat 9 contributions" }, { key: "resume", label: "Résumé", count: null, name: "Résumé" }] });
    for (const link of screen.getAllByRole("link")) expect(link.hasAttribute("data-sveltekit-keepfocus")).toBe(true);
  });
});
