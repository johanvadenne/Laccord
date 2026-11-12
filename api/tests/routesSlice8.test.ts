import { describe, expect, it } from "vitest";
import { buildAppHarness } from "./support/appHarness";

/**
 * Tranche 8 — routes HTTP (statuts, contrat, permissions négatives), sur
 * l'application complète câblée avec des dépôts en mémoire et de vrais
 * cookies de session signés.
 */
async function setup() {
  const harness = buildAppHarness();
  const { groupRepo, projectRepo, sujetRepo } = harness.repos;
  const group = await groupRepo.createGroup({ name: "Village du Lac" });
  await groupRepo.createMembership({ userId: "admin1", groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "member1", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "pending1", groupId: group.id, role: "MEMBRE", status: "EN_ATTENTE" });
  const project = await projectRepo.createProject({ groupId: group.id, name: "Aménagement du lac", createdByUserId: "admin1" });
  const sujet = await sujetRepo.createSujet({
    projectId: project.id,
    groupId: group.id,
    title: "Espace détente",
    description: "d",
    authorUserId: "admin1",
    status: "DEBAT",
  });

  async function call(method: string, path: string, userId: string | null, body?: unknown) {
    const headers: Record<string, string> = {};
    if (userId) headers.cookie = await harness.cookieFor(userId);
    if (body !== undefined) headers["content-type"] = "application/json";
    return harness.app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  }
  return { ...harness, call, group, project, sujet };
}

describe("GET /accueil", () => {
  it("401 sans session", async () => {
    const { call } = await setup();
    expect((await call("GET", "/accueil", null)).status).toBe(401);
  });

  it("renvoie les groupes de l'utilisateur, avec indicateur, ligne d'information et horodatage", async () => {
    const { call, repos, group } = await setup();
    repos.homeRepo.facts.set("member1", {
      memberships: [
        {
          membershipId: "m1",
          groupId: group.id,
          groupName: "Village du Lac",
          groupType: "village",
          role: "MEMBRE",
          status: "ACTIF",
          createdAt: new Date("2026-09-01T10:00:00Z"),
          refuseAt: null,
          refusVuAt: null,
        },
      ],
      suspendedGroupIds: [],
      pins: [{ groupId: group.id, position: 0 }],
      unreadByGroup: [{ groupId: group.id, count: 120 }],
      latestNotificationByGroup: [],
      openVoteInteret: [],
      openVoteFinal: [],
      pendingResponsabilites: [],
      pendingAnnouncements: [],
      pendingEventResponses: [],
      pendingEventProposals: [],
      pendingPolls: [],
      pendingRequestsByGroup: [],
    });
    const res = await call("GET", "/accueil", "member1");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { groupes: Array<Record<string, unknown>>; generatedAt: string };
    expect(body.groupes).toHaveLength(1);
    expect(body.groupes[0]).toMatchObject({
      groupId: group.id,
      name: "Village du Lac",
      epingle: true,
      positionEpingle: 0,
      nouveautes: 120,
      actionsAttendues: 0,
      indicateur: { type: "NOUVEAUTE", compte: 120, affichage: "99+", texte: "120 nouveautés" },
      ligneInfo: { type: "AUCUNE", texte: "Aucune nouveauté", echeance: null },
    });
    expect(Number.isNaN(Date.parse(body.generatedAt))).toBe(false);
  });

  it("un utilisateur sans groupe reçoit une liste vide (jamais les groupes d'un autre)", async () => {
    const { call } = await setup();
    const res = await call("GET", "/accueil", "nouvel-utilisateur");
    expect(res.status).toBe(200);
    expect(((await res.json()) as { groupes: unknown[] }).groupes).toEqual([]);
  });
});

describe("épingles — POST /groups/:id/epingle, /desepingle, /epingle/monter, /epingle/descendre", () => {
  it("401 sans session ; 403 pour un non-membre ou une demande en attente", async () => {
    const { call, group } = await setup();
    expect((await call("POST", `/groups/${group.id}/epingle`, null)).status).toBe(401);
    expect((await call("POST", `/groups/${group.id}/epingle`, "stranger")).status).toBe(403);
    expect((await call("POST", `/groups/${group.id}/epingle`, "pending1")).status).toBe(403);
  });

  it("épingler puis désépingler : 200 et état explicite", async () => {
    const { call, group, repos } = await setup();
    const pinned = await call("POST", `/groups/${group.id}/epingle`, "member1");
    expect(pinned.status).toBe(200);
    expect(await pinned.json()).toEqual({ groupId: group.id, epingle: true });
    expect((await repos.pinRepo.listForUser("member1")).map((p) => p.groupId)).toEqual([group.id]);
    const unpinned = await call("POST", `/groups/${group.id}/desepingle`, "member1");
    expect(await unpinned.json()).toEqual({ groupId: group.id, epingle: false });
    expect(await repos.pinRepo.listForUser("member1")).toEqual([]);
  });

  it("monter/descendre : 409 si le groupe n'est pas épinglé ; moved:false aux bornes", async () => {
    const { call, group } = await setup();
    expect((await call("POST", `/groups/${group.id}/epingle/monter`, "member1")).status).toBe(409);
    await call("POST", `/groups/${group.id}/epingle`, "member1");
    const up = await call("POST", `/groups/${group.id}/epingle/monter`, "member1");
    expect(up.status).toBe(200);
    expect(await up.json()).toEqual({ groupId: group.id, moved: false });
    const down = await call("POST", `/groups/${group.id}/epingle/descendre`, "member1");
    expect(await down.json()).toEqual({ groupId: group.id, moved: false });
  });
});

describe("clôture de projet — routes et lecture seule", () => {
  it("un membre simple ne peut pas clore (403) ; un administrateur le peut (200) ; une seconde clôture est refusée (409)", async () => {
    const { call, project } = await setup();
    expect((await call("POST", `/projects/${project.id}/close`, "member1")).status).toBe(403);
    expect((await call("POST", `/projects/${project.id}/close`, null)).status).toBe(401);
    const closed = await call("POST", `/projects/${project.id}/close`, "admin1");
    expect(closed.status).toBe(200);
    expect(await closed.json()).toMatchObject({ id: project.id, status: "CLOS" });
    expect((await call("POST", `/projects/${project.id}/close`, "admin1")).status).toBe(409);
    expect((await call("POST", `/projects/inconnu/close`, "admin1")).status).toBe(404);
  });

  it("un projet clos refuse toute contribution : 403 avec le code PROJECT_CLOSED, sur plusieurs routes d'écriture", async () => {
    const { call, project, sujet, repos } = await setup();
    const argument = await repos.argumentRepo.createArgument({ sujetId: sujet.id, authorUserId: "admin1", orientation: "POUR", text: "x" });
    await call("POST", `/projects/${project.id}/close`, "admin1");

    const attempts: Array<[string, string, unknown]> = [
      ["POST", `/sujets/${sujet.id}/arguments`, { orientation: "POUR", text: "Une raison" }],
      ["POST", `/arguments/${argument.id}/react`, { type: "D_ACCORD" }],
      ["POST", `/sujets/${sujet.id}/avis`, { valeur: "POUR" }],
      ["POST", `/sujets/${sujet.id}/questions`, { title: "Une question ?" }],
      ["POST", `/projects/${project.id}/sujets`, { title: "Nouveau", description: "d" }],
    ];
    for (const [method, path, body] of attempts) {
      const res = await call(method, path, "member1", body);
      expect(res.status, `${method} ${path}`).toBe(403);
      expect(((await res.json()) as { error: string }).error, path).toBe("PROJECT_CLOSED");
    }
    // Lecture toujours possible, avec l'indicateur de lecture seule.
    const read = await call("GET", `/sujets/${sujet.id}`, "member1");
    expect(read.status).toBe(200);
    expect(((await read.json()) as { projectClosedAt: string | null }).projectClosedAt).not.toBeNull();
  });

  it("rouvrir : admin 200, membre 403, projet déjà ouvert 409 ; après réouverture les contributions repassent", async () => {
    const { call, project, sujet } = await setup();
    expect((await call("POST", `/projects/${project.id}/reopen`, "admin1")).status).toBe(409);
    await call("POST", `/projects/${project.id}/close`, "admin1");
    expect((await call("POST", `/projects/${project.id}/reopen`, "member1")).status).toBe(403);
    expect((await call("POST", `/projects/${project.id}/reopen`, "admin1")).status).toBe(200);
    const res = await call("POST", `/sujets/${sujet.id}/arguments`, "member1", { orientation: "POUR", text: "Une raison" });
    expect(res.status).toBe(201);
  });

  it("GET /groups/:id/projects : statut, résumé et actions attendues de l'utilisateur courant uniquement", async () => {
    const { call, group, project, repos } = await setup();
    repos.homeRepo.actionFacts.set(`member1:${group.id}`, {
      openVoteInteret: [{ groupId: group.id, sujetId: "s1", projectId: project.id, title: "l'espace détente", deadline: null }],
      openVoteFinal: [],
      pendingResponsabilites: [],
      pendingAnnouncements: [],
      pendingEventResponses: [],
      pendingEventProposals: [],
      pendingPolls: [],
    });
    const mine = await call("GET", `/groups/${group.id}/projects`, "member1");
    expect(mine.status).toBe(200);
    const list = (await mine.json()) as Array<Record<string, unknown>>;
    expect(list[0]).toMatchObject({
      id: project.id,
      status: "EN_COURS",
      resume: { enCours: 1, valides: 0, refuses: 0 },
      actionsAttendues: 1,
      ligneAction: "Votre avis : faut-il débattre de l'espace détente ?",
    });
    const other = await call("GET", `/groups/${group.id}/projects`, "admin1");
    expect(((await other.json()) as Array<{ actionsAttendues: number }>)[0]!.actionsAttendues).toBe(0);
    expect((await call("GET", `/groups/${group.id}/projects`, "stranger")).status).toBe(403);
  });
});

describe("quitter un groupe, annuler / refuser une demande", () => {
  it("quitter : 409 LAST_ADMIN pour le dernier administrateur, 200 pour un membre, 404 pour un inconnu, 401 sans session", async () => {
    const { call, group } = await setup();
    expect((await call("POST", `/groups/${group.id}/quitter`, null)).status).toBe(401);
    const last = await call("POST", `/groups/${group.id}/quitter`, "admin1");
    expect(last.status).toBe(409);
    const lastBody = (await last.json()) as { error: string; message: string };
    expect(lastBody.error).toBe("LAST_ADMIN");
    expect(lastBody.message).toMatch(/dernier administrateur/);
    const left = await call("POST", `/groups/${group.id}/quitter`, "member1");
    expect(left.status).toBe(200);
    expect(await left.json()).toEqual({ groupId: group.id, status: "PARTI" });
    expect((await call("POST", `/groups/${group.id}/quitter`, "stranger")).status).toBe(404);
  });

  it("annuler sa demande : 200 en attente, 409 pour un membre actif ; refus par un administrateur uniquement", async () => {
    const { call, group, repos } = await setup();
    expect((await call("POST", `/groups/${group.id}/demande/annuler`, "member1")).status).toBe(409);
    const pending = await repos.groupRepo.findMembership("pending1", group.id, new Date());
    expect((await call("POST", `/groups/${group.id}/members/${pending!.id}/refuse`, "member1")).status).toBe(403);
    expect((await call("POST", `/groups/${group.id}/members/${pending!.id}/refuse`, "admin1")).status).toBe(200);
    expect((await call("POST", `/groups/${group.id}/members/${pending!.id}/refuse`, "admin1")).status).toBe(409);
    expect((await call("POST", `/groups/${group.id}/demande/refus-vu`, "pending1")).status).toBe(200);
    expect((await call("POST", `/groups/${group.id}/demande/refus-vu`, "member1")).status).toBe(404);

    await repos.groupRepo.createMembership({ userId: "pending2", groupId: group.id, role: "MEMBRE", status: "EN_ATTENTE" });
    expect((await call("POST", `/groups/${group.id}/demande/annuler`, "pending2")).status).toBe(200);
    expect((await call("POST", `/groups/${group.id}/demande/annuler`, "pending2")).status).toBe(404);
  });
});

describe("participants et « À faire pour vous »", () => {
  it("GET /groups/:id/participants : actifs avec rôle pour un membre actif ; 403 pour un non-membre ou une demande en attente", async () => {
    const { call, group } = await setup();
    const res = await call("GET", `/groups/${group.id}/participants`, "member1");
    expect(res.status).toBe(200);
    const body = (await res.json()) as Array<{ userId: string; role: string }>;
    expect(body.map((p) => [p.userId, p.role]).sort()).toEqual([
      ["admin1", "ADMINISTRATEUR"],
      ["member1", "MEMBRE"],
    ]);
    expect((await call("GET", `/groups/${group.id}/participants`, "stranger")).status).toBe(403);
    expect((await call("GET", `/groups/${group.id}/participants`, "pending1")).status).toBe(403);
    expect((await call("GET", `/groups/${group.id}/participants`, null)).status).toBe(401);
  });

  it("les listes de participants, de membres et de demandes lisent les utilisateurs en UNE requête (pas de N+1)", async () => {
    const { call, group, repos } = await setup();
    let singleReads = 0;
    let batchReads = 0;
    const originalOne = repos.authRepo.findUserById.bind(repos.authRepo);
    const originalMany = repos.authRepo.findUsersByIds.bind(repos.authRepo);
    repos.authRepo.findUserById = async (id) => {
      singleReads += 1;
      return originalOne(id);
    };
    repos.authRepo.findUsersByIds = async (ids) => {
      batchReads += 1;
      return originalMany(ids);
    };
    for (const path of [`/groups/${group.id}/participants`, `/groups/${group.id}/members/names`]) {
      expect((await call("GET", path, "admin1")).status).toBe(200);
    }
    expect((await call("GET", `/groups/${group.id}/membership-requests`, "admin1")).status).toBe(200);
    expect(singleReads).toBe(0);
    expect(batchReads).toBe(3);
  });

  it("GET /projects/:id/a-faire : actions de l'utilisateur courant, 404 projet inconnu, 403 non-membre", async () => {
    const { call, group, project, repos } = await setup();
    repos.homeRepo.actionFacts.set(`member1:${group.id}`, {
      openVoteInteret: [],
      openVoteFinal: [
        { groupId: group.id, sujetId: "s2", projectId: project.id, title: "zone d'apiculture", deadline: new Date(Date.now() + 36 * 3_600_000) },
      ],
      pendingResponsabilites: [],
      pendingAnnouncements: [],
      pendingEventResponses: [],
      pendingEventProposals: [],
      pendingPolls: [],
    });
    const mine = await call("GET", `/projects/${project.id}/a-faire`, "member1");
    expect(mine.status).toBe(200);
    const actions = (await mine.json()) as Array<{ kind: string; bouton: string; sujetId: string }>;
    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatchObject({ kind: "VOTE_FINAL", bouton: "Voter", sujetId: "s2" });
    const others = await call("GET", `/projects/${project.id}/a-faire`, "admin1");
    expect(await others.json()).toEqual([]);
    expect((await call("GET", "/projects/inconnu/a-faire", "member1")).status).toBe(404);
    expect((await call("GET", `/projects/${project.id}/a-faire`, "stranger")).status).toBe(403);
  });
});
