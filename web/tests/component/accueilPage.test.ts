// @vitest-environment jsdom
//
// Page d'accueil (/groupes) : rafraîchissement en direct (R-221), ordre appliqué au retour sur
// l'écran seulement (R-222), un seul canal de rechargement, instantanés périmés ignorés.
import "@testing-library/svelte/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import type { HomeGroupResponse } from "@laccord/api/contract";

const invalidateAll = vi.fn(async () => undefined);
vi.mock("$app/navigation", () => ({
  invalidateAll: () => invalidateAll(),
  goto: vi.fn(),
  beforeNavigate: vi.fn(),
  afterNavigate: vi.fn(),
}));

import Page from "../../src/routes/groupes/+page.svelte";
import { lastHomeEvent, unreadCount } from "../../src/lib/notificationsStream";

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

const T0 = "2026-10-18T10:00:00.000Z";
const T1 = "2026-10-18T10:05:00.000Z";
const T2 = "2026-10-18T10:10:00.000Z";

function pageData(groupes: HomeGroupResponse[], generatedAt: string = T0): never {
  return { groupes, generatedAt, loadError: null as string | null } as never;
}

interface FetchCall {
  signal: AbortSignal | undefined;
}
let fetchCalls: FetchCall[] = [];
let nextResponse: { groupes: HomeGroupResponse[]; generatedAt: string } = { groupes: [], generatedAt: T1 };

function stubFetch() {
  fetchCalls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      fetchCalls.push({ signal: init?.signal ?? undefined });
      return new Response(JSON.stringify(nextResponse), { status: 200, headers: { "content-type": "application/json" } });
    }),
  );
}

function names(): string[] {
  return Array.from(document.querySelectorAll("li.block .name")).map((n) => n.textContent?.trim() ?? "");
}

async function emitHomeEvent() {
  await act(async () => {
    lastHomeEvent.set({ receivedAt: Date.now() });
    await vi.advanceTimersByTimeAsync(800);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  invalidateAll.mockClear();
  stubFetch();
  unreadCount.set(0);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("accueil — pas de lien en double", () => {
  it("sans groupe, « Rejoindre avec une invitation » n'apparaît qu'une fois (état vide)", () => {
    render(Page, { props: { data: pageData([]), form: null } });
    expect(screen.getAllByRole("link", { name: "Rejoindre avec une invitation" })).toHaveLength(1);
  });

  it("avec des groupes, le lien reste disponible dans l'en-tête", () => {
    render(Page, { props: { data: pageData([groupe("a")]), form: null } });
    expect(screen.getAllByRole("link", { name: "Rejoindre avec une invitation" })).toHaveLength(1);
  });
});

describe("accueil — confirmation après un départ", () => {
  it("annonce « Vous avez quitté le groupe. » dans la région de statut", () => {
    const data = { groupes: [], generatedAt: T0, loadError: null, departed: true } as never;
    render(Page, { props: { data, form: null } });
    expect(screen.getByRole("status").textContent).toContain("Vous avez quitté le groupe.");
  });

  it("aucun message sans départ", () => {
    render(Page, { props: { data: pageData([]), form: null } });
    expect(screen.getByRole("status").textContent?.trim()).toBe("");
  });
});

describe("accueil — filet de sécurité (sondage espacé)", () => {
  it("recharge toutes les 60 s tant que l'onglet est visible, sans annoncer quand rien ne change", async () => {
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    nextResponse = { groupes: [groupe("a")], generatedAt: T1 };
    render(Page, { props: { data: pageData([groupe("a")]), form: null } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(59_000);
    });
    expect(fetchCalls).toHaveLength(0);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(fetchCalls).toHaveLength(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(fetchCalls).toHaveLength(2);
    expect(screen.queryByText("La liste de vos groupes a été mise à jour.")).toBeNull();
  });

  it("ne sonde pas quand l'onglet est caché, et reprend (avec un rechargement) au retour", async () => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    nextResponse = { groupes: [groupe("a")], generatedAt: T1 };
    render(Page, { props: { data: pageData([groupe("a")]), form: null } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(180_000);
    });
    expect(fetchCalls).toHaveLength(0);
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(fetchCalls).toHaveLength(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(61_000);
    });
    expect(fetchCalls).toHaveLength(2);
  });

  it("le sondage s'arrête quand la page est démontée", async () => {
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    render(Page, { props: { data: pageData([groupe("a")]), form: null } });
    cleanup();
    await vi.advanceTimersByTimeAsync(180_000);
    expect(fetchCalls).toHaveLength(0);
  });

  it("un événement home (action attendue apparue) met à jour l'indicateur en direct", async () => {
    nextResponse = {
      groupes: [groupe("a", { actionsAttendues: 2, indicateur: { type: "ACTION", compte: 2, affichage: "2", texte: "2 actions attendues" } })],
      generatedAt: T1,
    };
    render(Page, {
      props: {
        data: pageData([groupe("a", { actionsAttendues: 1, indicateur: { type: "ACTION", compte: 1, affichage: "1", texte: "1 action attendue" } })]),
        form: null,
      },
    });
    expect(screen.getByText("1 action attendue")).toBeTruthy();
    await emitHomeEvent();
    expect(screen.getByText("2 actions attendues")).toBeTruthy();
  });
});

describe("accueil — mise à jour en direct", () => {
  it("un événement SSE dont le compteur ne change pas recharge quand même les données (réponses regroupées)", async () => {
    nextResponse = {
      groupes: [groupe("a"), groupe("b", { ligneInfo: { type: "EVENEMENT", texte: "3 nouvelles réponses", echeance: null } })],
      generatedAt: T1,
    };
    render(Page, { props: { data: pageData([groupe("a"), groupe("b")]), form: null } });
    await emitHomeEvent();
    expect(fetchCalls).toHaveLength(1);
    expect(screen.getByText("3 nouvelles réponses")).toBeTruthy();
    // Le contenu change tout de suite, sans second canal de rechargement.
    expect(invalidateAll).not.toHaveBeenCalled();
  });

  it("le changement d'ordre n'est proposé que par une bannière « Actualiser la liste » ; l'ordre affiché ne bouge pas", async () => {
    nextResponse = { groupes: [groupe("b"), groupe("a")], generatedAt: T1 };
    render(Page, { props: { data: pageData([groupe("a"), groupe("b")]), form: null } });
    await emitHomeEvent();
    expect(names()).toEqual(["Groupe a", "Groupe b"]);
    const button = screen.getByRole("button", { name: "Actualiser la liste" });
    await fireEvent.click(button);
    expect(names()).toEqual(["Groupe b", "Groupe a"]);
    expect(screen.queryByRole("button", { name: "Actualiser la liste" })).toBeNull();
  });

  it("une bannière d'ordre en attente est supprimée quand de nouvelles données serveur arrivent (invalidateAll / action)", async () => {
    nextResponse = { groupes: [groupe("b"), groupe("a")], generatedAt: T1 };
    const view = render(Page, { props: { data: pageData([groupe("a"), groupe("b")]), form: null } });
    await emitHomeEvent();
    expect(screen.getByRole("button", { name: "Actualiser la liste" })).toBeTruthy();
    // Le serveur renvoie des données plus récentes (ordre [a, b, c]) : l'instantané en attente est périmé.
    await view.rerender({ data: pageData([groupe("a"), groupe("b"), groupe("c")], T2), form: null });
    expect(screen.queryByRole("button", { name: "Actualiser la liste" })).toBeNull();
    expect(names()).toEqual(["Groupe a", "Groupe b", "Groupe c"]);
  });

  it("un instantané plus ancien que les données serveur n'est jamais appliqué", async () => {
    nextResponse = { groupes: [groupe("b"), groupe("a")], generatedAt: T0 }; // plus ancien que T1 ci-dessous
    render(Page, { props: { data: pageData([groupe("a"), groupe("b")], T1), form: null } });
    await emitHomeEvent();
    expect(fetchCalls).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Actualiser la liste" })).toBeNull();
    expect(names()).toEqual(["Groupe a", "Groupe b"]);
  });

  it("au retour sur l'onglet : l'ordre en attente est appliqué et UN SEUL rechargement part (pas d'invalidateAll en plus)", async () => {
    nextResponse = { groupes: [groupe("b"), groupe("a")], generatedAt: T1 };
    render(Page, { props: { data: pageData([groupe("a"), groupe("b")]), form: null } });
    await emitHomeEvent();
    expect(names()).toEqual(["Groupe a", "Groupe b"]);
    fetchCalls.length = 0;
    nextResponse = { groupes: [groupe("b"), groupe("a")], generatedAt: T2 };
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(names()).toEqual(["Groupe b", "Groupe a"]);
    expect(fetchCalls).toHaveLength(1);
    expect(invalidateAll).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Actualiser la liste" })).toBeNull();
  });

  it("un nouvel événement annule la requête précédente encore en vol (AbortController)", async () => {
    let resolveFirst!: () => void;
    const gate = new Promise<void>((resolve) => {
      resolveFirst = resolve;
    });
    let call = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        call += 1;
        fetchCalls.push({ signal: init?.signal ?? undefined });
        if (call === 1) await gate;
        return new Response(JSON.stringify({ groupes: [groupe("a"), groupe("b")], generatedAt: T1 }), { status: 200 });
      }),
    );
    render(Page, { props: { data: pageData([groupe("a"), groupe("b")]), form: null } });
    await emitHomeEvent(); // 1re requête, bloquée
    await emitHomeEvent(); // 2e requête : la 1re doit être annulée
    expect(fetchCalls).toHaveLength(2);
    expect(fetchCalls[0]!.signal?.aborted).toBe(true);
    expect(fetchCalls[1]!.signal?.aborted).toBe(false);
    resolveFirst();
  });

  it("« liste mise à jour » n'est annoncé que si le contenu visible change, pas pour un simple décalage de dernière activité", async () => {
    nextResponse = {
      groupes: [groupe("a", { derniereActiviteAt: "2026-10-18T09:59:00.000Z" }), groupe("b")],
      generatedAt: T1,
    };
    render(Page, { props: { data: pageData([groupe("a"), groupe("b")]), form: null } });
    await emitHomeEvent();
    expect(screen.queryByText("La liste de vos groupes a été mise à jour.")).toBeNull();

    nextResponse = {
      groupes: [groupe("a"), groupe("b", { nouveautes: 2, indicateur: { type: "NOUVEAUTE", compte: 2, affichage: "2", texte: "2 nouveautés" } })],
      generatedAt: T2,
    };
    await emitHomeEvent();
    expect(screen.getByText("La liste de vos groupes a été mise à jour.")).toBeTruthy();
  });
});
