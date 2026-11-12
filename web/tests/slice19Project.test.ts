import { beforeEach, describe, expect, it, vi } from "vitest";

/** Tranche 19 : page du projet allégée (groupes d'états, « Terminés » replié, compteurs des annonces / événements / sondages, projet clos). */
const state = vi.hoisted(() => ({ calls: [] as string[], sujets: [] as Array<Record<string, unknown>>, actions: [] as Array<Record<string, unknown>>, totals: { annonces: 0, evenements: 0, sondages: 0 } }));

vi.mock("$lib/server/api", () => ({
  api: {
    listSujets: async () => state.sujets,
    listProjectActions: async () => {
      state.calls.push("listProjectActions");
      return state.actions;
    },
    listAnnouncements: async (_e: unknown, _g: string, q: { limit: number }) => ({ items: [], total: state.totals.annonces, limit: q.limit, offset: 0 }),
    listEvents: async (_e: unknown, _g: string, q: { limit: number }) => ({ items: [], total: state.totals.evenements, limit: q.limit, offset: 0 }),
    listPolls: async (_e: unknown, _g: string, q: { limit: number }) => ({ items: [], total: state.totals.sondages, limit: q.limit, offset: 0 }),
  },
}));

import { load } from "../src/routes/projets/[projectId]/+page.server";

const sujet = (id: string, status: string) => ({ id, title: `Sujet ${id}`, status, createdAt: "2026-10-01T00:00:00.000Z", voteInteretDeadlineAt: null, debatDeadlineAt: null, relectureDeadline: null, voteFinalDeadline: null });
const project = (over: Record<string, unknown> = {}) => ({ id: "p1", groupId: "g1", name: "Fête", status: "EN_COURS", createdAt: "2026-09-01T00:00:00.000Z", closedAt: null, ...over });
function run(role: string | null, proj: Record<string, unknown> = project(), query = "") {
  return load({
    url: new URL(`http://localhost/projets/p1${query}`),
    parent: async () => ({
      user: { id: "u1", name: "C", memberships: role ? [{ groupId: "g1", groupName: "Amis", role, status: "ACTIF" }] : [] },
      project: proj,
      forbidden: false,
      group: { id: "g1", name: "Amis" },
    }),
  } as never) as Promise<Record<string, unknown>>;
}

beforeEach(() => {
  state.calls.length = 0;
  state.actions = [];
  state.totals = { annonces: 0, evenements: 0, sondages: 0 };
  state.sujets = [sujet("1", "VOTE_FINAL"), sujet("2", "DEBAT"), sujet("3", "TERMINE"), sujet("4", "REFUSE")];
});

describe("projets/[projectId] : sujets groupés", () => {
  it("À décider, En débat, Terminés (replié) ; contexte du groupe ; fil d'Ariane remplacé par le bouton retour", async () => {
    const data = await run("MEMBRE");
    const groups = data.groups as Array<{ title: string; collapsed: boolean; sujets: unknown[] }>;
    expect(groups.map((g) => g.title)).toEqual(["À décider", "En débat", "Terminés"]);
    expect(groups.map((g) => g.collapsed)).toEqual([false, false, true]);
    expect(groups[2]!.sujets).toHaveLength(2);
    expect(data).toMatchObject({ groupId: "g1", groupName: "Amis", hideBreadcrumb: true });
  });

  it("les sujets avec une action attendue passent d'abord", async () => {
    state.sujets = [sujet("a", "DEBAT"), sujet("b", "DEBAT")];
    state.actions = [{ sujetId: "b", kind: "VOTE_INTERET" }];
    const data = await run("MEMBRE");
    expect(((data.groups as Array<{ sujets: Array<{ id: string }> }>)[0]!.sujets[0]!.id)).toBe("b");
  });

  it("recherche proposée à partir de 6 sujets en cours seulement", async () => {
    expect((await run("MEMBRE")).showSearch).toBe(false);
    state.sujets = Array.from({ length: 6 }, (_, i) => sujet(String(i), "DEBAT"));
    expect((await run("MEMBRE")).showSearch).toBe(true);
  });

  it("annonces, événements et sondages : un seul total par rubrique (aucune liste de 5 sur la page)", async () => {
    state.totals = { annonces: 2, evenements: 1, sondages: 3 };
    const data = await run("MEMBRE");
    expect(data).toMatchObject({ annoncesTotal: 2, evenementsTotal: 1, sondagesTotal: 3 });
    expect(data).not.toHaveProperty("annonces");
    expect(data).not.toHaveProperty("sondages");
  });

  it("rôles : droit d'ajout et menu (clore / rouvrir) pour l'administrateur et le modérateur seulement", async () => {
    expect((await run("ADMINISTRATEUR")).isAdminOrModo).toBe(true);
    expect((await run("MODERATEUR")).isAdminOrModo).toBe(true);
    expect((await run("MEMBRE")).isAdminOrModo).toBe(false);
    expect((await run(null)).isAdminOrModo).toBe(false);
  });

  it("projet clos : pas d'action attendue lue, bilan conservé", async () => {
    const data = await run("MEMBRE", project({ status: "CLOS", closedAt: "2026-10-10T00:00:00.000Z" }));
    expect(data.closed).toBe(true);
    expect(state.calls).not.toContain("listProjectActions");
    expect((data.accomplished as unknown[]).length).toBe(1);
  });
});
