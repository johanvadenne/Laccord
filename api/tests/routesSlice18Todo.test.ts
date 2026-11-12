import { describe, expect, it } from "vitest";
import type { HomeFacts } from "../src/domain/homeLifecycle";
import { buildAppHarness } from "./support/appHarness";

/**
 * Tranche 18 : GET /accueil/a-faire sur l'application complète (dépôts en
 * mémoire, vrais cookies de session). Contrat, 401, cohérence avec /accueil,
 * absence de fuite entre utilisateurs, noms de projet lus en UNE fois.
 */
const NOW = Date.now();
const soon = (hours: number) => new Date(NOW + hours * 3_600_000);

function emptyFacts(over: Partial<HomeFacts>): HomeFacts {
  return {
    memberships: [],
    suspendedGroupIds: [],
    pins: [],
    unreadByGroup: [],
    latestNotificationByGroup: [],
    openVoteInteret: [],
    openVoteFinal: [],
    pendingResponsabilites: [],
    pendingAnnouncements: [],
    pendingEventResponses: [],
    pendingEventProposals: [],
    pendingPolls: [],
    pendingRequestsByGroup: [],
    ...over,
  };
}

function member(groupId: string, over: Partial<HomeFacts["memberships"][number]> = {}): HomeFacts["memberships"][number] {
  return {
    membershipId: `m-${groupId}`,
    groupId,
    groupName: `Groupe ${groupId}`,
    groupType: "village",
    role: "MEMBRE",
    status: "ACTIF",
    createdAt: new Date("2026-09-01T10:00:00Z"),
    refuseAt: null,
    refusVuAt: null,
    ...over,
  };
}

function setup() {
  const harness = buildAppHarness();
  async function call(path: string, userId: string | null) {
    const headers: Record<string, string> = {};
    if (userId) headers.cookie = await harness.cookieFor(userId);
    return harness.app.request(path, { method: "GET", headers });
  }
  return { ...harness, call };
}

type TodoBody = {
  actions: Array<{ id: string; kind: string; groupId: string; groupName: string; projectId: string | null; projectName: string | null; title: string; echeance: string | null; count: number }>;
  total: number;
  nouveautes: Array<{ groupId: string; groupName: string; count: number }>;
  generatedAt: string;
};
type HomeBody = { groupes: Array<{ actionsAttendues: number }> };

describe("GET /accueil/a-faire", () => {
  it("401 sans session, avec un corps d'erreur typé", async () => {
    const { call } = setup();
    const res = await call("/accueil/a-faire", null);
    expect(res.status).toBe(401);
    expect(await res.json()).toHaveProperty("error");
  });

  it("liste vide pour une personne sans groupe", async () => {
    const { call } = setup();
    const res = await call("/accueil/a-faire", "nouveau");
    expect(res.status).toBe(200);
    const body = (await res.json()) as TodoBody;
    expect(body).toMatchObject({ actions: [], total: 0, nouveautes: [] });
    expect(Number.isNaN(Date.parse(body.generatedAt))).toBe(false);
  });

  it("renvoie les actions triées avec nom de groupe et de projet, et total = somme des actionsAttendues de /accueil", async () => {
    const { call, repos } = setup();
    repos.homeRepo.projectNames.set("p1", "Fête du village");
    repos.homeRepo.facts.set(
      "u1",
      emptyFacts({
        memberships: [member("g1", { role: "ADMINISTRATEUR" }), member("g2")],
        unreadByGroup: [{ groupId: "g2", count: 3 }],
        openVoteFinal: [{ groupId: "g1", sujetId: "s1", projectId: "p1", title: "Fermer la rue", deadline: soon(30) }],
        pendingEventResponses: [{ groupId: "g2", eventId: "e1", projectId: null, titre: "Apéro", deadline: soon(60) }],
        pendingRequestsByGroup: [{ groupId: "g1", count: 2 }],
      }),
    );
    const res = await call("/accueil/a-faire", "u1");
    expect(res.status).toBe(200);
    const body = (await res.json()) as TodoBody;
    expect(body.actions.map((a) => a.id)).toEqual(["VOTE_FINAL:s1", "EVENEMENT_REPONSE:e1", "ADHESION:g1"]);
    expect(body.actions[0]).toMatchObject({ groupName: "Groupe g1", projectId: "p1", projectName: "Fête du village", title: "Fermer la rue" });
    expect(body.actions[1]).toMatchObject({ projectId: null, projectName: null });
    expect(typeof body.actions[0]?.echeance).toBe("string");
    expect(body.actions[2]?.echeance).toBeNull();
    expect(body.nouveautes).toEqual([{ groupId: "g2", groupName: "Groupe g2", count: 3 }]);

    const home = (await (await call("/accueil", "u1")).json()) as HomeBody;
    expect(body.total).toBe(home.groupes.reduce((s, g) => s + g.actionsAttendues, 0));
    expect(body.total).toBe(4);
  });

  it("aucune fuite : un utilisateur ne reçoit jamais les actions, groupes ou projets d'un autre", async () => {
    const { call, repos } = setup();
    repos.homeRepo.projectNames.set("pA", "Projet secret A");
    repos.homeRepo.projectNames.set("pB", "Projet B");
    repos.homeRepo.facts.set(
      "alice",
      emptyFacts({ memberships: [member("gA")], openVoteFinal: [{ groupId: "gA", sujetId: "sA", projectId: "pA", title: "Sujet d'Alice", deadline: soon(10) }] }),
    );
    repos.homeRepo.facts.set(
      "bob",
      emptyFacts({ memberships: [member("gB")], openVoteFinal: [{ groupId: "gB", sujetId: "sB", projectId: "pB", title: "Sujet de Bob", deadline: soon(10) }] }),
    );
    const alice = await (await call("/accueil/a-faire", "alice")).text();
    const bob = await (await call("/accueil/a-faire", "bob")).text();
    expect(alice).toContain("Sujet d'Alice");
    expect(alice).not.toMatch(/Bob|gB|sB|pB/);
    expect(bob).toContain("Sujet de Bob");
    expect(bob).not.toMatch(/Alice|gA|sA|pA|secret/);
  });

  it("un groupe où la personne est en attente, parti ou suspendue ne donne aucune carte ni nouveauté", async () => {
    const { call, repos } = setup();
    repos.homeRepo.facts.set(
      "u1",
      emptyFacts({
        memberships: [member("gW", { status: "EN_ATTENTE" }), member("gP", { status: "PARTI" }), member("gS")],
        suspendedGroupIds: ["gS"],
        unreadByGroup: [{ groupId: "gS", count: 5 }],
        openVoteFinal: ["gW", "gP", "gS"].map((g) => ({ groupId: g, sujetId: `s-${g}`, projectId: "p", title: `T-${g}`, deadline: soon(5) })),
      }),
    );
    const body = (await (await call("/accueil/a-faire", "u1")).json()) as TodoBody;
    expect(body).toMatchObject({ actions: [], total: 0, nouveautes: [] });
  });

  it("les noms de projet sont lus en UNE seule fois, quel que soit le nombre de groupes et d'actions", async () => {
    const { call, repos } = setup();
    const groups = Array.from({ length: 10 }, (_, i) => `g${i}`);
    repos.homeRepo.facts.set(
      "u1",
      emptyFacts({
        memberships: groups.map((g) => member(g)),
        openVoteFinal: groups.map((g, i) => ({ groupId: g, sujetId: `s${i}`, projectId: `p${i}`, title: `T${i}`, deadline: soon(i + 1) })),
      }),
    );
    repos.homeRepo.projectNameReads = 0;
    const body = (await (await call("/accueil/a-faire", "u1")).json()) as TodoBody;
    expect(body.actions).toHaveLength(10);
    expect(repos.homeRepo.projectNameReads).toBe(1);
  });

  it("ne modifie rien : deux appels successifs donnent la même liste", async () => {
    const { call, repos } = setup();
    repos.homeRepo.facts.set("u1", emptyFacts({ memberships: [member("g1")], pendingPolls: [{ groupId: "g1", pollId: "q", projectId: null, question: "Quand ?", deadline: soon(48) }] }));
    const a = (await (await call("/accueil/a-faire", "u1")).json()) as TodoBody;
    const b = (await (await call("/accueil/a-faire", "u1")).json()) as TodoBody;
    expect(a.actions).toEqual(b.actions);
  });

  it("ne répond qu'à GET (les autres méthodes ne sont pas déclarées)", async () => {
    const { harness } = { harness: setup() };
    const headers = { cookie: await harness.cookieFor("u1") };
    const res = await harness.app.request("/accueil/a-faire", { method: "POST", headers });
    expect([404, 405]).toContain(res.status);
  });
});
