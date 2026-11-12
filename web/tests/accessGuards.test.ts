import { beforeEach, describe, expect, it, vi } from "vitest";

const getProjectOnce = vi.fn();
const getSujetOnce = vi.fn();
const listProjects = vi.fn();
const listSujets = vi.fn();
vi.mock("$lib/server/requestCache", () => ({
  getProjectOnce: (...a: unknown[]) => getProjectOnce(...a),
  getSujetOnce: (...a: unknown[]) => getSujetOnce(...a),
}));
vi.mock("$lib/server/api", () => ({
  api: {
    listProjects: (...a: unknown[]) => listProjects(...a),
    listSujets: (...a: unknown[]) => listSujets(...a),
    listGroups: vi.fn(async () => []),
    listMembershipRequests: vi.fn(async () => []),
    listActiveInvitations: vi.fn(async () => []),
  },
}));

import { ApiError } from "../src/lib/server/apiClient";
import { load as groupLayout } from "../src/routes/groupes/[id]/+layout.server";
import { load as groupPage } from "../src/routes/groupes/[id]/+page.server";
import { load as invitePage } from "../src/routes/groupes/[id]/inviter/+page.server";
import { load as membersPage } from "../src/routes/groupes/[id]/membres/+page.server";
import { load as moderationPage } from "../src/routes/groupes/[id]/moderation/+page.server";
import { load as newProjectPage } from "../src/routes/groupes/[id]/projets/nouveau/+page.server";
import { load as projectLayout } from "../src/routes/projets/[projectId]/+layout.server";
import { load as closePage } from "../src/routes/projets/[projectId]/cloturer/+page.server";
import { load as sujetLayout } from "../src/routes/sujets/[sujetId]/+layout.server";

type Role = "ADMINISTRATEUR" | "MODERATEUR" | "MEMBRE";
type Status = "ACTIF" | "EN_ATTENTE" | "SUSPENDU" | "PARTI" | "INVITE";

function userWith(memberships: Array<{ groupId: string; role: Role; status: Status }>) {
  return {
    id: "u1",
    email: "u@example.org",
    name: "U",
    memberships: memberships.map((m, i) => ({ membershipId: `m${i}`, groupName: "Les Tilleuls", ...m })),
  };
}

function ev(user: ReturnType<typeof userWith> | null, params: Record<string, string>, path = "/") {
  return {
    parent: async () => ({ user, project: null, forbidden: false, apiDown: false }),
    params,
    url: new URL(`http://localhost${path}`),
    route: { id: "x" },
    request: new Request(`http://localhost${path}`),
    cookies: {},
    setHeaders: () => undefined,
  } as never;
}

async function status(run: () => unknown): Promise<number | "ok"> {
  try {
    await run();
    return "ok";
  } catch (err) {
    const e = err as { status?: number; body?: { message?: string } };
    return typeof e.status === "number" && e.status >= 400 ? e.status : (() => { throw err; })();
  }
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("pages d'un groupe — statuts HTTP des pages refusées", () => {
  const G = "g1";
  it("non-membre ou ancien membre : 404 (l'existence du groupe n'est pas révélée), message neutre", async () => {
    for (const user of [userWith([]), userWith([{ groupId: G, role: "MEMBRE", status: "PARTI" }]), userWith([{ groupId: G, role: "MEMBRE", status: "INVITE" }])]) {
      for (const path of [`/groupes/${G}`, `/groupes/${G}/parametres`, `/groupes/${G}/quitter`, `/groupes/${G}/membres`]) {
        expect(await status(() => groupLayout(ev(user, { id: G }, path)))).toBe(404);
      }
    }
    await expect(groupLayout(ev(userWith([]), { id: G }, `/groupes/${G}`))).rejects.toMatchObject({
      body: { message: expect.not.stringContaining("Tilleuls") },
    });
  });

  it("demande en attente : la page du groupe reste accessible (c'est son propre état), le reste est 403", async () => {
    const user = userWith([{ groupId: G, role: "MEMBRE", status: "EN_ATTENTE" }]);
    expect(await status(() => groupLayout(ev(user, { id: G }, `/groupes/${G}`)))).toBe("ok");
    expect(await status(() => groupLayout(ev(user, { id: G }, `/groupes/${G}/parametres`)))).toBe(403);
  });

  it("membre suspendu : 403, sauf pour consulter ses sanctions et quitter", async () => {
    const user = userWith([{ groupId: G, role: "MEMBRE", status: "SUSPENDU" }]);
    expect(await status(() => groupLayout(ev(user, { id: G }, `/groupes/${G}`)))).toBe(403);
    expect(await status(() => groupLayout(ev(user, { id: G }, `/groupes/${G}/membres`)))).toBe(403);
    expect(await status(() => groupLayout(ev(user, { id: G }, `/groupes/${G}/mes-sanctions`)))).toBe("ok");
    expect(await status(() => groupLayout(ev(user, { id: G }, `/groupes/${G}/quitter`)))).toBe("ok");
  });

  it("membre actif : accès normal", async () => {
    const user = userWith([{ groupId: G, role: "MEMBRE", status: "ACTIF" }]);
    expect(await status(() => groupLayout(ev(user, { id: G }, `/groupes/${G}/parametres`)))).toBe("ok");
  });

  it("suspendu par sanction (statut stocké Actif) : la page du groupe répond 403 quand l'API refuse", async () => {
    listProjects.mockRejectedValue(new ApiError(403, { error: "FORBIDDEN", message: "Suspendu." }));
    const user = userWith([{ groupId: G, role: "MEMBRE", status: "ACTIF" }]);
    expect(await status(() => groupPage(ev(user, { id: G }, `/groupes/${G}`)))).toBe(403);
  });

  it("membre simple : inviter, membres, nouveau projet et modération sont 403", async () => {
    const user = userWith([{ groupId: G, role: "MEMBRE", status: "ACTIF" }]);
    expect(await status(() => invitePage(ev(user, { id: G })))).toBe(403);
    expect(await status(() => membersPage(ev(user, { id: G })))).toBe(403);
    expect(await status(() => newProjectPage(ev(user, { id: G })))).toBe(403);
    expect(await status(() => moderationPage(ev(user, { id: G })))).toBe(403);
  });

  it("administrateur : ces pages restent accessibles", async () => {
    const user = userWith([{ groupId: G, role: "ADMINISTRATEUR", status: "ACTIF" }]);
    expect(await status(() => invitePage(ev(user, { id: G })))).toBe("ok");
    expect(await status(() => newProjectPage(ev(user, { id: G })))).toBe("ok");
    expect(await status(() => membersPage(ev(user, { id: G })))).toBe("ok");
  });
});

describe("pages d'un projet et d'un sujet", () => {
  const user = userWith([{ groupId: "g1", role: "MEMBRE", status: "ACTIF" }]);

  it("projet inaccessible (non-membre, suspendu ou inconnu) : 404 neutre", async () => {
    getProjectOnce.mockRejectedValue(new ApiError(403, { error: "FORBIDDEN", message: "x" }));
    expect(await status(() => projectLayout(ev(user, { projectId: "p1" }, "/projets/p1")))).toBe(404);
    getProjectOnce.mockRejectedValue(new ApiError(404, { error: "NOT_FOUND", message: "x" }));
    expect(await status(() => projectLayout(ev(user, { projectId: "p1" }, "/projets/p1")))).toBe(404);
  });

  it("sujet inaccessible : 404 neutre", async () => {
    getSujetOnce.mockRejectedValue(new ApiError(403, { error: "FORBIDDEN", message: "x" }));
    expect(await status(() => sujetLayout(ev(user, { sujetId: "s1" }, "/sujets/s1")))).toBe(404);
  });

  it("une autre erreur de l'API n'est pas déguisée en 404", async () => {
    getProjectOnce.mockRejectedValue(new ApiError(500, { error: "X", message: "boom" }));
    await expect(projectLayout(ev(user, { projectId: "p1" }, "/projets/p1"))).rejects.toBeInstanceOf(ApiError);
  });

  it("clôturer un projet : 403 pour un membre simple", async () => {
    const project = { id: "p1", groupId: "g1", name: "P", status: "EN_COURS" };
    const event = {
      ...(ev(user, { projectId: "p1" }) as object),
      parent: async () => ({ user, project, forbidden: false }),
    } as never;
    expect(await status(() => closePage(event))).toBe(403);
  });
});
