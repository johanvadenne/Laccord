// @vitest-environment jsdom
//
// Page du groupe : les nouveautés sont marquées lues côté navigateur (R-232) à l'affichage, et de
// nouveau quand SEUL l'identifiant du groupe change (groupe A -> B, sans remontage du composant).
import "@testing-library/svelte/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/svelte";

import Page from "../../src/routes/groupes/[id]/+page.svelte";
import { unreadCount } from "../../src/lib/notificationsStream";
import { get } from "svelte/store";

function actif(id: string, over: Record<string, unknown> = {}) {
  return {
    state: "actif" as const,
    group: { id, name: `Groupe ${id}` },
    breadcrumb: [],
    tab: "projets" as const,
    q: "",
    role: "MEMBRE" as const,
    isAdmin: false,
    isAdminOrModo: false,
    open: [],
    closed: [],
    closedTotal: 0,
    highlights: [],
    participants: [],
    requests: [],
    userId: "u1",
    ...over,
  };
}

let calls: Array<{ url: string; signal: AbortSignal | undefined }> = [];

beforeEach(() => {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, signal: init?.signal ?? undefined });
      return new Response(JSON.stringify({ unreadCount: 4 }), { status: 200, headers: { "content-type": "application/json" } });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("groupes/[id] — marquage « lu » à l'affichage", () => {
  it("poste /groupes/{id}/lu une fois à l'affichage et aligne le compteur de la cloche", async () => {
    render(Page, { props: { data: actif("g1") as never, form: null } });
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]!.url).toBe("/groupes/g1/lu");
    await waitFor(() => expect(get(unreadCount)).toBe(4));
  });

  it("quand seul l'identifiant change (A -> B), un second POST part pour B et la requête de A est annulée", async () => {
    const view = render(Page, { props: { data: actif("gA") as never, form: null } });
    await waitFor(() => expect(calls).toHaveLength(1));
    await view.rerender({ data: actif("gB") as never, form: null });
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]!.url).toBe("/groupes/gB/lu");
    expect(calls[0]!.signal?.aborted).toBe(true);
    expect(calls[1]!.signal?.aborted).toBe(false);
  });

  it("un rechargement des données du MÊME groupe ne reposte pas", async () => {
    const view = render(Page, { props: { data: actif("gA") as never, form: null } });
    await waitFor(() => expect(calls).toHaveLength(1));
    await view.rerender({ data: actif("gA", { open: [{ id: "p1", name: "P", status: "EN_COURS", actionsAttendues: 0, createdAt: "2026-10-01T00:00:00.000Z", ligneAction: null, resume: { enCours: 0, valides: 0, refuses: 0 } }] }) as never, form: null });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(calls).toHaveLength(1);
  });

  it("aucun POST pour un groupe en attente (rien à marquer, 403 évité ; suspendu et inconnu sont des pages d'erreur)", async () => {
    for (const state of ["attente"] as const) {
      cleanup();
      render(Page, { props: { data: { state, group: { id: "g1", name: "G" }, breadcrumb: [], tab: "projets", q: "" } as never, form: null } });
    }
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(calls).toHaveLength(0);
  });
});
