import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tranche 19 : chargement de la page du groupe par rôle et par onglet (administrateur, modérateur, membre, en attente, suspendu, non
 * membre). L'administration est ABSENTE des données pour qui n'y a pas droit (les demandes ne sont même pas lues) ; les anciennes
 * adresses `?onglet=clos` et `?onglet=participants` restent valables ; la carte « À faire ici » vient de la liste « À faire ».
 */
const state = vi.hoisted(() => ({
  calls: [] as string[],
  suspended: false,
  projects: [] as Array<Record<string, unknown>>,
  todo: [] as Array<Record<string, unknown>>,
  todoFails: false as false | "api" | "bug",
  requestsError: null as unknown,
  /** Quand renseigné : appelé au début de chaque lecture (preuve des lectures lancées ensemble). */
  onStart: null as null | ((name: string) => Promise<void>),
}));

vi.mock("$lib/server/api", async () => {
  const { ApiError } = await import("../src/lib/server/apiClient");
  const rec = <T,>(name: string, value: T) => async () => {
    state.calls.push(name);
    await state.onStart?.(name);
    return value;
  };
  return {
    api: {
      listProjects: async () => {
        state.calls.push("listProjects");
        if (state.suspended) throw new ApiError(403, { error: "FORBIDDEN", message: "suspendu" });
        return state.projects;
      },
      listAnnouncements: rec("listAnnouncements", { items: [], total: 0 }),
      listEvents: rec("listEvents", { items: [], total: 0 }),
      listPolls: rec("listPolls", { items: [], total: 0 }),
      listMembershipRequests: async () => {
        state.calls.push("listMembershipRequests");
        await state.onStart?.("listMembershipRequests");
        if (state.requestsError) throw state.requestsError;
        return [{ membershipId: "m1", userName: "Luc Petit" }, { membershipId: "m2", userName: "Jean" }];
      },
      listParticipants: rec("listParticipants", [{ userId: "u1", name: "Camille", role: "ADMINISTRATEUR" }]),
      getCreatorSteps: rec("getCreatorSteps", { visible: true, steps: [] }),
    },
  };
});
vi.mock("$lib/server/requestCache", () => ({
  getTodoOnce: async () => {
    state.calls.push("getTodo");
    await state.onStart?.("getTodo");
    if (state.todoFails === "api") {
      const { ApiError } = await import("../src/lib/server/apiClient");
      throw new ApiError(503, { error: "UNAVAILABLE", message: "API injoignable" });
    }
    if (state.todoFails === "bug") throw new TypeError("erreur de programmation");
    return { actions: state.todo, total: state.todo.length, nouveautes: [], generatedAt: "2026-11-05T10:00:00.000Z" };
  },
}));

import { load } from "../src/routes/groupes/[id]/+page.server";

type Role = "ADMINISTRATEUR" | "MODERATEUR" | "MEMBRE";
const membership = (role: Role, status = "ACTIF") => ({ groupId: "g1", groupName: "Amis", role, status });
function run(memberships: unknown[], query = "") {
  return load({
    params: { id: "g1" },
    url: new URL(`http://localhost/groupes/g1${query}`),
    parent: async () => ({ user: { id: "u1", name: "Camille", memberships } }),
  } as never) as Promise<Record<string, unknown>>;
}
const todoAction = (id: string, groupId = "g1") => ({ id, kind: "VOTE_FINAL", groupId, groupName: "Amis", projectId: "p1", projectName: "Fête", sujetId: id, title: id, count: 1, urgent: false });

beforeEach(() => {
  state.calls.length = 0;
  state.suspended = false;
  state.todoFails = false;
  state.requestsError = null;
  state.onStart = null;
  state.todo = [];
  state.projects = [
    { id: "p-old", name: "Ancien", status: "CLOS", actionsAttendues: 0, createdAt: "2026-01-01T00:00:00.000Z", closedAt: "2026-02-01T00:00:00.000Z" },
    { id: "p-b", name: "B", status: "EN_COURS", actionsAttendues: 0, createdAt: "2026-10-02T00:00:00.000Z" },
    { id: "p-a", name: "A", status: "EN_COURS", actionsAttendues: 2, createdAt: "2026-09-01T00:00:00.000Z" },
    { id: "p-c", name: "C", status: "EN_COURS", actionsAttendues: 0, createdAt: "2026-10-05T00:00:00.000Z" },
  ];
});

describe("groupes/[id] : accès par statut", () => {
  it("non membre, ancien membre, invité : 404 identique (aucune fuite d'existence), aucun appel API", async () => {
    const results: string[] = [];
    for (const memberships of [[], [membership("MEMBRE", "PARTI")], [membership("MEMBRE", "INVITE")]]) {
      const err = await run(memberships).catch((e: { status: number; body: { message: string } }) => e);
      expect((err as { status: number }).status).toBe(404);
      results.push((err as { body: { message: string } }).body.message);
    }
    expect(new Set(results).size).toBe(1);
    expect(state.calls).toEqual([]);
  });

  it("en attente : état « attente » sans rien du groupe (aucun appel API)", async () => {
    const data = await run([membership("MEMBRE", "EN_ATTENTE")]);
    expect(data.state).toBe("attente");
    expect(data).not.toHaveProperty("open");
    expect(data).not.toHaveProperty("requests");
    expect(state.calls).toEqual([]);
  });

  it("suspendu (403 de l'API) : 403 avec le lien « Mes sanctions », même pour un administrateur", async () => {
    state.suspended = true;
    const err = (await run([membership("ADMINISTRATEUR")]).catch((e) => e)) as { status: number; body: { sanctionsHref: string } };
    expect(err.status).toBe(403);
    expect(err.body.sanctionsHref).toBe("/groupes/g1/mes-sanctions");
    expect(state.calls).not.toContain("listMembershipRequests");
  });
});

describe("groupes/[id] : permissions par rôle (administration absente des données)", () => {
  it("administrateur : demandes d'adhésion lues, isAdmin", async () => {
    const data = await run([membership("ADMINISTRATEUR")]);
    expect(data).toMatchObject({ state: "actif", role: "ADMINISTRATEUR", isAdmin: true, isAdminOrModo: true });
    expect(state.calls).toContain("listMembershipRequests");
    expect((data.requests as unknown[]).length).toBe(2);
    expect(state.calls).toContain("getCreatorSteps");
  });

  for (const role of ["MODERATEUR", "MEMBRE"] as const) {
    it(`${role} : les demandes ne sont ni lues ni renvoyées, pas de « Prochaines étapes »`, async () => {
      for (const query of ["", "?onglet=membres", "?onglet=participants"]) {
        state.calls.length = 0;
        const data = await run([membership(role)], query);
        expect(data.isAdmin).toBe(false);
        expect(data.requests).toEqual([]);
        expect(data.steps).toBeNull();
        expect(state.calls).not.toContain("listMembershipRequests");
        expect(state.calls).not.toContain("getCreatorSteps");
      }
    });
  }

  it("modérateur : droits d'ajout mais pas d'administration", async () => {
    expect(await run([membership("MODERATEUR")])).toMatchObject({ isAdmin: false, isAdminOrModo: true });
  });

  it("un paramètre d'adresse ne donne aucun droit (?role=, ?admin=, ?groupe=)", async () => {
    const data = await run([membership("MEMBRE")], "?role=ADMINISTRATEUR&admin=1&groupe=autre&onglet=membres");
    expect(data).toMatchObject({ role: "MEMBRE", isAdmin: false, isAdminOrModo: false, requests: [] });
  });
});

describe("groupes/[id] : onglets et anciennes adresses", () => {
  it("sans paramètre : Projets, En cours ; ordre inchangé (action attendue d'abord, puis les plus récents) ; fil d'Ariane masqué", async () => {
    const data = await run([membership("MEMBRE")]);
    expect(data).toMatchObject({ tab: "projets", filter: "en-cours", hideBreadcrumb: true });
    expect((data.open as Array<{ id: string }>).map((p) => p.id)).toEqual(["p-a", "p-c", "p-b"]);
  });

  it("?onglet=clos (ancien lien) : Projets, filtre Clos", async () => {
    const data = await run([membership("MEMBRE")], "?onglet=clos");
    expect(data).toMatchObject({ tab: "projets", filter: "clos", closedTotal: 1 });
    expect((data.closed as Array<{ id: string }>).map((p) => p.id)).toEqual(["p-old"]);
  });

  it("?filtre=clos&q= : la recherche filtre les projets clos", async () => {
    expect(((await run([membership("MEMBRE")], "?filtre=clos&q=zzz")).closed as unknown[]).length).toBe(0);
    expect(((await run([membership("MEMBRE")], "?filtre=clos&q=anc")).closed as unknown[]).length).toBe(1);
  });

  it("?onglet=participants (ancien lien) et ?onglet=membres : onglet Membres, liste lue", async () => {
    for (const query of ["?onglet=participants", "?onglet=membres"]) {
      state.calls.length = 0;
      const data = await run([membership("MEMBRE")], query);
      expect(data.tab).toBe("membres");
      expect(state.calls).toContain("listParticipants");
      expect((data.participants as unknown[]).length).toBe(1);
    }
  });

  it("valeur d'onglet inconnue : Projets, sans erreur", async () => {
    expect((await run([membership("MEMBRE")], "?onglet=%3Cscript%3E")).tab).toBe("projets");
  });

  it("chaque onglet ne lit que ce qu'il affiche (Annonces : liste des annonces ; Agenda : événements ; Agenda, vue Sondages : sondages ; Projets : liste À faire)", async () => {
    state.calls.length = 0;
    await run([membership("MEMBRE")], "?onglet=annonces");
    expect(state.calls).toEqual(expect.arrayContaining(["listProjects", "listAnnouncements"]));
    expect(state.calls).not.toContain("listEvents");
    expect(state.calls).not.toContain("getTodo");
    state.calls.length = 0;
    await run([membership("MEMBRE")], "?onglet=agenda");
    expect(state.calls).toEqual(expect.arrayContaining(["listEvents"]));
    expect(state.calls).not.toContain("listAnnouncements");
    expect(state.calls).not.toContain("listPolls");
    state.calls.length = 0;
    await run([membership("MEMBRE")], "?onglet=agenda&vue=sondages");
    expect(state.calls).toContain("listPolls");
    expect(state.calls).not.toContain("listEvents");
    state.calls.length = 0;
    await run([membership("MEMBRE")]);
    expect(state.calls).toContain("getTodo");
    expect(state.calls).not.toContain("listAnnouncements");
    expect(state.calls).not.toContain("listParticipants");
  });
});

describe("groupes/[id] : carte « À faire ici »", () => {
  it("n'affiche que les actions du groupe courant ; lignes + autres = actions du groupe dans la liste", async () => {
    state.todo = [todoAction("a"), todoAction("x", "g2"), todoAction("b"), todoAction("c"), todoAction("d"), todoAction("e")];
    const data = await run([membership("MEMBRE")]);
    const todo = data.todo as { lines: Array<{ id: string }>; others: number };
    expect(todo.lines.map((l) => l.id)).toEqual(["a", "b", "c"]);
    expect(todo.others).toBe(2);
    expect(todo.lines.length + todo.others).toBe(state.todo.filter((a) => a.groupId === "g1").length);
  });

  it("aucune action : pas de carte ; la liste « À faire » en panne n'empêche pas d'afficher le groupe", async () => {
    expect((await run([membership("MEMBRE")])).todo).toBeNull();
    state.todoFails = "api";
    const data = await run([membership("MEMBRE")]);
    expect(data.todo).toBeNull();
    expect(data.state).toBe("actif");
  });

  it("une erreur de programmation n'est PAS avalée en silence (seule une réponse d'erreur de l'API dégrade la carte)", async () => {
    state.todoFails = "bug";
    await expect(run([membership("MEMBRE")])).rejects.toThrow("erreur de programmation");
  });
});

describe("groupes/[id] : demandes en panne et lectures indépendantes", () => {
  it("panne de l'API (5xx) sur les demandes : état d'erreur (requestsFailed), PAS « aucune demande »", async () => {
    const { ApiError } = await import("../src/lib/server/apiClient");
    state.requestsError = new ApiError(503, { error: "UNAVAILABLE", message: "indisponible" });
    const data = await run([membership("ADMINISTRATEUR")]);
    expect(data.requestsFailed).toBe(true);
    expect(data.requests).toEqual([]);
  });

  it("403 et 404 attendus (accès retiré, suspension) : aucune demande, sans état d'erreur", async () => {
    const { ApiError } = await import("../src/lib/server/apiClient");
    for (const status of [403, 404]) {
      state.requestsError = new ApiError(status, { error: "X", message: "refusé" });
      const data = await run([membership("ADMINISTRATEUR")]);
      expect(data.requestsFailed).toBe(false);
      expect(data.requests).toEqual([]);
    }
  });

  it("une erreur de programmation sur les demandes n'est pas avalée", async () => {
    state.requestsError = new TypeError("bug");
    await expect(run([membership("ADMINISTRATEUR")])).rejects.toThrow("bug");
  });

  it("les lectures indépendantes (demandes, À faire, étapes) sont lancées TOUTES avant qu'aucune ne soit terminée", async () => {
    const started: string[] = [];
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    state.onStart = async (name) => {
      started.push(name);
      // Aucune lecture ne se termine tant que les trois ne sont pas parties : en série, la deuxième ne partirait jamais.
      if (started.length >= 3) release();
      await gate;
    };
    await run([membership("ADMINISTRATEUR")]);
    expect(started.sort()).toEqual(["getCreatorSteps", "getTodo", "listMembershipRequests"]);
  });
});
