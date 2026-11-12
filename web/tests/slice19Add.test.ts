import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tranche 19 : données de la boîte « Ajouter » et de la page de repli `/ajouter`. Le contexte (`?groupe=`, `?projet=`) est validé côté
 * serveur : appartenance active, projet ouvert du bon groupe, groupe non suspendu. Contexte sans droit = ignoré, sans erreur ni fuite.
 */
const state = vi.hoisted(() => ({
  projects: new Map<string, Array<Record<string, unknown>>>(),
  suspended: new Set<string>(),
  projectById: new Map<string, Record<string, unknown>>(),
  invitations: new Map<string, Array<{ id: string; url: string; expiresAt: string | null; createdAt: string }>>(),
  invitationsError: null as unknown,
  calls: [] as string[],
  me: { memberships: [] as unknown[] },
}));

vi.mock("$lib/server/api", async () => {
  const { ApiError } = await import("../src/lib/server/apiClient");
  return {
    api: {
      me: async () => state.me,
      listProjects: async (_e: unknown, groupId: string) => {
        state.calls.push(`listProjects:${groupId}`);
        if (state.suspended.has(groupId)) throw new ApiError(403, { error: "FORBIDDEN", message: "suspendu" });
        return state.projects.get(groupId) ?? [];
      },
      listActiveInvitations: async (_e: unknown, groupId: string) => {
        state.calls.push(`listActiveInvitations:${groupId}`);
        if (state.invitationsError) throw state.invitationsError;
        return state.invitations.get(groupId) ?? [];
      },
      createInvitation: async () => {
        state.calls.push("createInvitation");
        throw new Error("jamais appelé en lecture");
      },
    },
  };
});
vi.mock("$lib/server/requestCache", async () => {
  const { ApiError } = await import("../src/lib/server/apiClient");
  return {
    getProjectOnce: async (_e: unknown, id: string) => {
      const project = state.projectById.get(id);
      if (!project) throw new ApiError(404, { error: "NOT_FOUND", message: "introuvable" });
      return project;
    },
  };
});

import { isProjectClosed } from "../src/lib/addOptions";
import { dialogPayload, listPayload, paramsOf, type MembershipLike } from "../src/lib/server/addData";
import { load } from "../src/routes/ajouter/+page.server";

const m = (groupId: string, role: MembershipLike["role"], status: MembershipLike["status"] = "ACTIF"): MembershipLike => ({ groupId, groupName: `Groupe ${groupId}`, role, status });
const project = (id: string, groupId: string, status = "EN_COURS", over: Record<string, unknown> = {}) => ({
  id,
  groupId,
  name: `Projet ${id}`,
  status,
  actionsAttendues: 0,
  createdAt: "2026-10-01T00:00:00.000Z",
  ...over,
});
const event = {} as never;
const params = (query: string) => paramsOf(new URL(`http://localhost/ajouter${query}`));
const keys = async (memberships: MembershipLike[], query: string) => {
  const payload = await listPayload(event, memberships, params(query));
  return payload.view === "liste" ? payload.rows.map((r) => r.key) : [];
};

beforeEach(() => {
  state.projects.clear();
  state.suspended.clear();
  state.projectById.clear();
  state.invitations.clear();
  state.invitationsError = null;
  state.calls.length = 0;
  state.projects.set("g1", [project("p1", "g1"), project("p2", "g1", "EN_COURS", { actionsAttendues: 2 }), project("p3", "g1", "CLOS")]);
  state.projectById.set("p1", project("p1", "g1"));
  // Un projet clos a toujours sa date de clôture (la condition « clos » est la même pour la boîte et la page de repli).
  state.projectById.set("p3", project("p3", "g1", "CLOS", { closedAt: "2026-10-10T00:00:00.000Z" }));
  state.projectById.set("px", project("px", "gx"));
});

describe("/ajouter : lignes par rôle (absentes du rendu serveur pour qui n'y a pas droit)", () => {
  it("sans contexte : seulement « Un groupe » et « Rejoindre un groupe », aucun appel à l'API", async () => {
    expect(await keys([m("g1", "ADMINISTRATEUR")], "")).toEqual(["groupe", "rejoindre"]);
    expect(state.calls).toEqual([]);
  });

  it("administrateur et modérateur dans le groupe : projet, annonce, événement, sondage, sujet", async () => {
    for (const role of ["ADMINISTRATEUR", "MODERATEUR"] as const) {
      expect(await keys([m("g1", role)], "?groupe=g1")).toEqual(["sujet", "projet", "annonce", "evenement", "sondage", "groupe", "rejoindre"]);
    }
  });

  it("membre simple : sujet et « Proposer un événement » seulement", async () => {
    expect(await keys([m("g1", "MEMBRE")], "?groupe=g1")).toEqual(["sujet", "evenement", "groupe", "rejoindre"]);
  });

  it("en attente, parti, invité : contexte ignoré, sans erreur ni appel (aucune fuite d'existence)", async () => {
    for (const status of ["EN_ATTENTE", "PARTI", "INVITE", "SUSPENDU"] as const) {
      state.calls.length = 0;
      expect(await keys([m("g1", "ADMINISTRATEUR", status)], "?groupe=g1")).toEqual(["groupe", "rejoindre"]);
      expect(state.calls).toEqual([]);
    }
  });

  it("personne suspendue (403 de l'API) : contexte ignoré, sans erreur", async () => {
    state.suspended.add("g1");
    expect(await keys([m("g1", "ADMINISTRATEUR")], "?groupe=g1")).toEqual(["groupe", "rejoindre"]);
  });

  it("groupe d'un autre : contexte ignoré, identique à un groupe inconnu", async () => {
    const other = await keys([m("g1", "ADMINISTRATEUR")], "?groupe=g-autre");
    const unknown = await keys([m("g1", "ADMINISTRATEUR")], "?groupe=n-importe-quoi");
    expect(other).toEqual(unknown);
    expect(other).toEqual(["groupe", "rejoindre"]);
  });

  it("identifiant hostile : ignoré sans appel à l'API", async () => {
    expect(await keys([m("g1", "ADMINISTRATEUR")], "?groupe=../x%23")).toEqual(["groupe", "rejoindre"]);
    expect(await keys([m("g1", "ADMINISTRATEUR")], "?projet=a/b")).toEqual(["groupe", "rejoindre"]);
    expect(state.calls).toEqual([]);
  });

  it("?projet= d'un projet ouvert : contexte projet, « Un sujet » présélectionne ce projet", async () => {
    const payload = await listPayload(event, [m("g1", "MEMBRE")], params("?projet=p1"));
    if (payload.view !== "liste") throw new Error("liste attendue");
    expect(payload.rows.find((r) => r.key === "sujet")?.href).toBe("/projets/p1/sujets/nouveau");
    expect(payload.sujet?.defaultProjectId).toBe("p1");
  });

  it("?projet= d'un projet CLOS ou d'un groupe où l'on n'est pas membre actif : ignoré", async () => {
    expect(await keys([m("g1", "ADMINISTRATEUR")], "?projet=p3")).toEqual(["groupe", "rejoindre"]);
    expect(await keys([m("g1", "ADMINISTRATEUR")], "?projet=px")).toEqual(["groupe", "rejoindre"]);
    expect(await keys([m("g1", "ADMINISTRATEUR")], "?projet=inconnu")).toEqual(["groupe", "rejoindre"]);
  });

  it("le rôle ne vient JAMAIS de l'adresse : ?role=ADMINISTRATEUR ne change rien pour un membre", async () => {
    expect(await keys([m("g1", "MEMBRE")], "?groupe=g1&role=ADMINISTRATEUR&admin=1")).toEqual(["sujet", "evenement", "groupe", "rejoindre"]);
  });

  it("projets ouverts : un sujet d'office sur le projet qui a une action attendue, la liste ne contient que les projets ouverts", async () => {
    const payload = await listPayload(event, [m("g1", "MEMBRE")], params("?groupe=g1"));
    if (payload.view !== "liste") throw new Error("liste attendue");
    expect(payload.sujet?.projects.map((p) => p.id).sort()).toEqual(["p1", "p2"]);
    expect(payload.sujet?.defaultProjectId).toBe("p2");
    expect(payload.sujet?.needsValidation).toBe(true);
    expect(payload.rows.find((r) => r.key === "sujet")).toMatchObject({ chooseProject: true, href: "/ajouter?groupe=g1&choisir=sujet" });
  });

  it("un administrateur n'a pas la phrase de validation ; sans projet ouvert, pas de ligne « Un sujet »", async () => {
    const admin = await listPayload(event, [m("g1", "ADMINISTRATEUR")], params("?groupe=g1"));
    if (admin.view !== "liste") throw new Error("liste attendue");
    expect(admin.sujet?.needsValidation).toBe(false);
    state.projects.set("g1", [project("p3", "g1", "CLOS")]);
    expect(await keys([m("g1", "MEMBRE")], "?groupe=g1")).toEqual(["evenement", "groupe", "rejoindre"]);
  });

  it("?choisir=sujet : la page de repli liste les projets ouverts en liens", async () => {
    const payload = await listPayload(event, [m("g1", "MEMBRE")], params("?groupe=g1&choisir=sujet"));
    if (payload.view !== "liste") throw new Error("liste attendue");
    expect(payload.choose?.map((p) => p.id).sort()).toEqual(["p1", "p2"]);
  });

  it("load de la page : redirige sans session, renvoie les lignes, le fil d'Ariane et le groupe validé", async () => {
    await expect(load({ parent: async () => ({ user: null }), url: new URL("http://localhost/ajouter") } as never)).rejects.toMatchObject({ status: 303, location: "/connexion" });
    const data = (await load({
      parent: async () => ({ user: { name: "Camille", memberships: [m("g1", "ADMINISTRATEUR")] } }),
      url: new URL("http://localhost/ajouter?groupe=g1"),
    } as never)) as { rows: Array<{ key: string }>; breadcrumb: Array<{ label: string }>; group: { id: string } | null };
    expect(data.rows.map((r) => r.key)).toContain("projet");
    expect(data.group?.id).toBe("g1");
    expect(data.breadcrumb.map((c) => c.label)).toEqual(["Accueil", "Groupe g1", "Ajouter"]);
  });
});

describe("boîtes : mêmes contrôles que les pages de repli", () => {
  it("projet : refusé (message, pas d'erreur) pour un membre simple, une personne en attente et un étranger", async () => {
    for (const memberships of [[m("g1", "MEMBRE")], [m("g1", "ADMINISTRATEUR", "EN_ATTENTE")], [m("g2", "ADMINISTRATEUR")]]) {
      const payload = await dialogPayload(event, memberships, params("?vue=projet&groupe=g1"));
      expect(payload.view).toBe("refus");
    }
    expect((await dialogPayload(event, [m("g1", "MODERATEUR")], params("?vue=projet&groupe=g1"))).view).toBe("projet");
  });

  it("sujet : projet clos signalé, projet d'un autre groupe refusé, membre simple averti de la validation", async () => {
    const closed = await dialogPayload(event, [m("g1", "ADMINISTRATEUR")], params("?vue=sujet&projet=p3"));
    expect(closed).toMatchObject({ view: "sujet", closed: true });
    expect((await dialogPayload(event, [m("g2", "ADMINISTRATEUR")], params("?vue=sujet&projet=p1"))).view).toBe("refus");
    expect((await dialogPayload(event, [m("g1", "MEMBRE")], params("?vue=sujet&projet=inconnu"))).view).toBe("refus");
    expect(await dialogPayload(event, [m("g1", "MEMBRE")], params("?vue=sujet&projet=p1"))).toMatchObject({ view: "sujet", needsValidation: true });
    expect(await dialogPayload(event, [m("g1", "MODERATEUR")], params("?vue=sujet&projet=p1"))).toMatchObject({ view: "sujet", needsValidation: false });
  });

  it("inviter : administrateur actif seulement ; lecture seule (aucun lien créé) ; le lien actif est renvoyé", async () => {
    state.invitations.set("g1", [{ id: "i1", url: "https://app.test/rejoindre/tok", expiresAt: null, createdAt: "2026-11-01T10:00:00.000Z" }]);
    for (const memberships of [[m("g1", "MODERATEUR")], [m("g1", "MEMBRE")], [m("g1", "ADMINISTRATEUR", "EN_ATTENTE")], [m("g1", "ADMINISTRATEUR", "SUSPENDU")], []]) {
      const refused = await dialogPayload(event, memberships, params("?vue=inviter&groupe=g1"));
      expect(refused.view).toBe("refus");
      expect(JSON.stringify(refused)).not.toContain("tok");
    }
    state.calls.length = 0;
    for (let i = 0; i < 10; i++) {
      expect(await dialogPayload(event, [m("g1", "ADMINISTRATEUR")], params("?vue=inviter&groupe=g1"))).toMatchObject({
        view: "inviter",
        invitations: [{ id: "i1", url: "https://app.test/rejoindre/tok" }],
      });
    }
    expect(state.calls).not.toContain("createInvitation");
    expect(state.calls.every((c) => c.startsWith("listActiveInvitations"))).toBe(true);
  });

  it("inviter sans lien actif : liste vide (la boîte propose « Créer un lien »)", async () => {
    expect(await dialogPayload(event, [m("g1", "ADMINISTRATEUR")], params("?vue=inviter&groupe=g1"))).toMatchObject({ view: "inviter", invitations: [], listFailed: false });
  });

  it("inviter : TOUS les liens actifs sont renvoyés (aucun lien valable n'est invisible), du plus récent au plus ancien", async () => {
    state.invitations.set("g1", [
      { id: "i2", url: "https://app.test/rejoindre/b", expiresAt: null, createdAt: "2026-11-02T10:00:00.000Z" },
      { id: "i1", url: "https://app.test/rejoindre/a", expiresAt: "2026-12-01T00:00:00.000Z", createdAt: "2026-11-01T10:00:00.000Z" },
    ]);
    const payload = await dialogPayload(event, [m("g1", "ADMINISTRATEUR")], params("?vue=inviter&groupe=g1"));
    if (payload.view !== "inviter") throw new Error("inviter attendu");
    expect(payload.invitations.map((l) => l.id)).toEqual(["i2", "i1"]);
    expect(payload.invitations[1]).toMatchObject({ expiresAt: "2026-12-01T00:00:00.000Z", createdAt: "2026-11-01T10:00:00.000Z" });
  });

  it("inviter : un 403 de l'API (administrateur rétrogradé) est un REFUS clair, pas « liens illisibles » ; une panne 5xx reste un avertissement", async () => {
    const { ApiError } = await import("../src/lib/server/apiClient");
    state.invitationsError = new ApiError(403, { error: "FORBIDDEN", message: "non" });
    const denied = await dialogPayload(event, [m("g1", "ADMINISTRATEUR")], params("?vue=inviter&groupe=g1"));
    expect(denied).toMatchObject({ view: "refus", message: "Seul un administrateur actif de ce groupe peut inviter." });
    state.invitationsError = new ApiError(503, { error: "UNAVAILABLE", message: "indisponible" });
    expect(await dialogPayload(event, [m("g1", "ADMINISTRATEUR")], params("?vue=inviter&groupe=g1"))).toMatchObject({ view: "inviter", invitations: [], listFailed: true });
  });

  it("sujet : MÊME condition « projet clos » que la page de repli (statut CLOS ET closedAt)", async () => {
    state.projectById.set("pc1", project("pc1", "g1", "CLOS", { closedAt: "2026-10-20T00:00:00.000Z" }));
    state.projectById.set("pc2", project("pc2", "g1", "CLOS"));
    expect(await dialogPayload(event, [m("g1", "ADMINISTRATEUR")], params("?vue=sujet&projet=pc1"))).toMatchObject({ view: "sujet", closed: true });
    // Sans date de clôture, la page de repli affiche le formulaire : la boîte aussi.
    expect(await dialogPayload(event, [m("g1", "ADMINISTRATEUR")], params("?vue=sujet&projet=pc2"))).toMatchObject({ view: "sujet", closed: false });
    expect(isProjectClosed({ status: "CLOS", closedAt: "2026-10-20T00:00:00.000Z" })).toBe(true);
    expect(isProjectClosed({ status: "CLOS", closedAt: null })).toBe(false);
    expect(isProjectClosed({ status: "EN_COURS", closedAt: "2026-10-20T00:00:00.000Z" })).toBe(false);
  });

  it("contexte = page d'un projet, plusieurs projets ouverts : la boîte va droit au formulaire de CE projet (comme la page de repli), sans liste", async () => {
    const withContext = await listPayload(event, [m("g1", "MEMBRE")], params("?projet=p1"));
    if (withContext.view !== "liste") throw new Error("liste attendue");
    expect(withContext.sujet?.projects.map((p) => p.id)).toEqual(["p1"]);
    expect(withContext.sujet?.defaultProjectId).toBe("p1");
    expect(withContext.rows.find((r) => r.key === "sujet")?.href).toBe("/projets/p1/sujets/nouveau");
    // Sans contexte de projet (page du groupe) : la liste des projets ouverts reste proposée.
    const group = await listPayload(event, [m("g1", "MEMBRE")], params("?groupe=g1"));
    if (group.view !== "liste") throw new Error("liste attendue");
    expect(group.sujet?.projects.map((p) => p.id).sort()).toEqual(["p1", "p2"]);
  });

  it("groupe : toujours disponible", async () => {
    expect((await dialogPayload(event, [], params("?vue=groupe"))).view).toBe("groupe");
  });
});
