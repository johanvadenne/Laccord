import { describe, expect, it } from "vitest";
import { computeHome, type HomeFacts, type HomeMembershipFact } from "../src/domain/homeLifecycle";
import { buildTodoList, todoActionId } from "../src/domain/todoList";

/**
 * Tranche 18 : liste « À faire maintenant ». Fonction pure, horloge injectée.
 * Un jeu de faits par type d'action, ordre, égalités, exclusions (suspendu, en
 * attente, refusé, parti, projet clos et échéance passée sont filtrés en amont
 * ou par `deriveActions`), cohérence avec les pastilles de l'accueil.
 */
const now = new Date("2026-10-15T10:00:00Z");
const day = (n: number, hour = 10) => new Date(Date.UTC(2026, 9, 15 + n, hour));

function membership(over: Partial<HomeMembershipFact> & { groupId: string }): HomeMembershipFact {
  return {
    membershipId: `m-${over.groupId}`,
    groupName: `Groupe ${over.groupId}`,
    groupType: "village",
    role: "MEMBRE",
    status: "ACTIF",
    createdAt: new Date("2026-09-01T10:00:00Z"),
    refuseAt: null,
    refusVuAt: null,
    ...over,
  };
}

function facts(over: Partial<HomeFacts> = {}): HomeFacts {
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

function sumOfPastilles(f: HomeFacts): number {
  return computeHome(f, now).reduce((sum, g) => sum + g.actionsAttendues, 0);
}

describe("buildTodoList : un jeu de faits par type d'action", () => {
  const all = facts({
    memberships: [membership({ groupId: "g1", role: "ADMINISTRATEUR" })],
    openVoteFinal: [{ groupId: "g1", sujetId: "s1", projectId: "p1", title: "Fermer la rue", deadline: day(1, 16) }],
    openVoteInteret: [{ groupId: "g1", sujetId: "s2", projectId: "p1", title: "Bal", deadline: day(3) }],
    pendingResponsabilites: [{ groupId: "g1", sujetId: "s3", projectId: "p2", title: "Buvette" }],
    pendingRequestsByGroup: [{ groupId: "g1", count: 2 }],
    pendingAnnouncements: [{ groupId: "g1", announcementId: "a1", projectId: null, titre: "Réunion", niveau: "IMPORTANT" }],
    pendingEventResponses: [{ groupId: "g1", eventId: "e1", projectId: "p1", titre: "Apéro", deadline: day(2) }],
    pendingEventProposals: [{ groupId: "g1", count: 3 }],
    pendingPolls: [{ groupId: "g1", pollId: "q1", projectId: null, question: "Quelle date ?", deadline: day(5) }],
  });
  const list = buildTodoList(all, now);

  it("contient les huit types, avec les bons identifiants d'objet", () => {
    const byKind = Object.fromEntries(list.actions.map((a) => [a.kind, a]));
    expect(Object.keys(byKind).sort()).toEqual(
      ["ADHESION", "ANNONCE_LECTURE", "EVENEMENT_REPONSE", "EVENEMENT_VALIDATION", "RESPONSABLE", "SONDAGE_REPONSE", "VOTE_FINAL", "VOTE_INTERET"].sort(),
    );
    expect(byKind.VOTE_FINAL).toMatchObject({ id: "VOTE_FINAL:s1", sujetId: "s1", projectId: "p1", groupName: "Groupe g1", count: 1, announcementId: null, eventId: null, pollId: null });
    expect(byKind.ANNONCE_LECTURE).toMatchObject({ id: "ANNONCE_LECTURE:a1", announcementId: "a1", sujetId: null, projectId: null });
    expect(byKind.EVENEMENT_REPONSE).toMatchObject({ id: "EVENEMENT_REPONSE:e1", eventId: "e1" });
    expect(byKind.SONDAGE_REPONSE).toMatchObject({ id: "SONDAGE_REPONSE:q1", pollId: "q1", title: "Quelle date ?" });
    expect(byKind.ADHESION).toMatchObject({ id: "ADHESION:g1", count: 2, title: "", libelle: "2 demandes d'adhésion à valider" });
    expect(byKind.EVENEMENT_VALIDATION).toMatchObject({ id: "EVENEMENT_VALIDATION:g1", count: 3, libelle: "3 événements proposés à valider" });
    expect(byKind.RESPONSABLE).toMatchObject({ sujetId: "s3", echeance: null });
  });

  it("trie du plus urgent au moins urgent : échéance la plus proche, puis sans échéance", () => {
    expect(list.actions.map((a) => a.id)).toEqual([
      "VOTE_FINAL:s1",
      "EVENEMENT_REPONSE:e1",
      "VOTE_INTERET:s2",
      "SONDAGE_REPONSE:q1",
      "RESPONSABLE:s3",
      "ADHESION:g1",
      "ANNONCE_LECTURE:a1",
      "EVENEMENT_VALIDATION:g1",
    ]);
  });

  it("total = somme des count = somme des pastilles de l'accueil", () => {
    expect(list.total).toBe(1 + 1 + 1 + 2 + 1 + 1 + 3 + 1);
    expect(list.total).toBe(list.actions.reduce((s, a) => s + a.count, 0));
    expect(list.total).toBe(sumOfPastilles(all));
  });

  it("le libellé vient de describeAction", () => {
    expect(list.actions[0]?.libelle).toBe("Vote : Fermer la rue, se termine demain");
  });
});

describe("buildTodoList : ordre entre groupes et égalités", () => {
  const two = (over: Partial<HomeFacts> = {}) =>
    facts({
      memberships: [membership({ groupId: "gA", groupName: "Alpha" }), membership({ groupId: "gB", groupName: "Bravo" })],
      ...over,
    });

  it("à échéance égale, le groupe épinglé passe d'abord, puis l'ordre de l'accueil", () => {
    const f = two({
      pendingPolls: [
        { groupId: "gA", pollId: "qa", projectId: null, question: "Zèbre", deadline: day(2) },
        { groupId: "gB", pollId: "qb", projectId: null, question: "Abeille", deadline: day(2) },
      ],
      pins: [{ groupId: "gB", position: 0 }],
    });
    // Sans l'épingle, « Abeille » (titre) ne devrait pas décider : le rang du groupe prime sur le titre.
    expect(buildTodoList(f, now).actions.map((a) => a.id)).toEqual(["SONDAGE_REPONSE:qb", "SONDAGE_REPONSE:qa"]);
    const unpinned = buildTodoList({ ...f, pins: [] }, now).actions.map((a) => a.id);
    const homeOrder = computeHome({ ...f, pins: [] }, now).map((g) => g.groupId);
    expect(unpinned).toEqual(homeOrder.map((g) => (g === "gA" ? "SONDAGE_REPONSE:qa" : "SONDAGE_REPONSE:qb")));
  });

  it("une échéance plus proche l'emporte sur l'épingle", () => {
    const f = two({
      pendingPolls: [
        { groupId: "gA", pollId: "qa", projectId: null, question: "A", deadline: day(1) },
        { groupId: "gB", pollId: "qb", projectId: null, question: "B", deadline: day(4) },
      ],
      pins: [{ groupId: "gB", position: 0 }],
    });
    expect(buildTodoList(f, now).actions.map((a) => a.id)).toEqual(["SONDAGE_REPONSE:qa", "SONDAGE_REPONSE:qb"]);
  });

  it("une annonce urgente passe devant toute autre action, même avec une échéance proche", () => {
    const f = two({
      openVoteFinal: [{ groupId: "gA", sujetId: "s1", projectId: "p1", title: "Vote", deadline: day(0, 11) }],
      pendingAnnouncements: [{ groupId: "gB", announcementId: "a1", projectId: null, titre: "Alerte", niveau: "URGENT" }],
    });
    const list = buildTodoList(f, now);
    expect(list.actions.map((a) => a.id)).toEqual(["ANNONCE_LECTURE:a1", "VOTE_FINAL:s1"]);
    expect(list.actions.map((a) => a.urgent)).toEqual([true, false]);
  });

  it("à tout égal (groupe, échéance, type), le titre départage, puis l'identifiant : ordre total stable", () => {
    const f = two({
      pendingResponsabilites: [
        { groupId: "gA", sujetId: "s2", projectId: "p1", title: "Même titre" },
        { groupId: "gA", sujetId: "s1", projectId: "p1", title: "Même titre" },
        { groupId: "gA", sujetId: "s0", projectId: "p1", title: "Avant" },
      ],
    });
    const ids = buildTodoList(f, now).actions.map((a) => a.id);
    expect(ids).toEqual(["RESPONSABLE:s0", "RESPONSABLE:s1", "RESPONSABLE:s2"]);
    // Même résultat quel que soit l'ordre d'entrée.
    const reversed = buildTodoList({ ...f, pendingResponsabilites: [...f.pendingResponsabilites].reverse() }, now).actions.map((a) => a.id);
    expect(reversed).toEqual(ids);
  });
});

describe("buildTodoList : exclusions", () => {
  const action = { sujetId: "s1", projectId: "p1", title: "Vote", deadline: day(2) };

  it.each([
    ["en attente", { status: "EN_ATTENTE" as const }],
    ["parti", { status: "PARTI" as const }],
    ["suspendu (statut)", { status: "SUSPENDU" as const }],
  ])("aucune action d'un groupe où la personne est %s", (_label, over) => {
    const f = facts({
      memberships: [membership({ groupId: "g1", ...over })],
      openVoteFinal: [{ groupId: "g1", ...action }],
      pendingPolls: [{ groupId: "g1", pollId: "q", projectId: null, question: "?", deadline: day(2) }],
      pendingRequestsByGroup: [{ groupId: "g1", count: 4 }],
    });
    const list = buildTodoList(f, now);
    expect(list.actions).toEqual([]);
    expect(list.total).toBe(0);
    expect(sumOfPastilles(f)).toBe(0);
  });

  it("aucune action d'un groupe où une sanction de suspension est active", () => {
    const f = facts({
      memberships: [membership({ groupId: "g1", role: "ADMINISTRATEUR" })],
      suspendedGroupIds: ["g1"],
      openVoteFinal: [{ groupId: "g1", ...action }],
      pendingRequestsByGroup: [{ groupId: "g1", count: 1 }],
    });
    expect(buildTodoList(f, now).actions).toEqual([]);
  });

  it("aucune action d'un groupe sans adhésion (faits d'un autre groupe ignorés)", () => {
    const f = facts({ memberships: [membership({ groupId: "g1" })], openVoteFinal: [{ groupId: "inconnu", ...action }] });
    expect(buildTodoList(f, now).actions).toEqual([]);
  });

  it("les demandes d'adhésion exigent un administrateur, les propositions un administrateur ou un modérateur", () => {
    const f = (role: "MEMBRE" | "MODERATEUR" | "ADMINISTRATEUR") =>
      facts({
        memberships: [membership({ groupId: "g1", role })],
        pendingRequestsByGroup: [{ groupId: "g1", count: 2 }],
        pendingEventProposals: [{ groupId: "g1", count: 1 }],
      });
    expect(buildTodoList(f("MEMBRE"), now).actions).toEqual([]);
    expect(buildTodoList(f("MODERATEUR"), now).actions.map((a) => a.kind)).toEqual(["EVENEMENT_VALIDATION"]);
    expect(buildTodoList(f("ADMINISTRATEUR"), now).actions.map((a) => a.kind).sort()).toEqual(["ADHESION", "EVENEMENT_VALIDATION"]);
  });

  it("une échéance passée ou égale à maintenant n'est plus une action", () => {
    const f = facts({
      memberships: [membership({ groupId: "g1" })],
      openVoteFinal: [
        { groupId: "g1", sujetId: "passe", projectId: "p1", title: "Passé", deadline: new Date(now.getTime() - 1) },
        { groupId: "g1", sujetId: "pile", projectId: "p1", title: "Pile", deadline: now },
        { groupId: "g1", sujetId: "futur", projectId: "p1", title: "Futur", deadline: new Date(now.getTime() + 1) },
      ],
      pendingEventResponses: [{ groupId: "g1", eventId: "e", projectId: null, titre: "Fini", deadline: now }],
    });
    expect(buildTodoList(f, now).actions.map((a) => a.id)).toEqual(["VOTE_FINAL:futur"]);
  });

  it("liste vide : total 0, aucune nouveauté", () => {
    expect(buildTodoList(facts(), now)).toEqual({ actions: [], total: 0, nouveautes: [] });
  });
});

describe("buildTodoList : nouveautés", () => {
  it("un groupe actif avec des nouveautés, dans l'ordre de l'accueil ; aucune pour un groupe suspendu ou en attente", () => {
    const f = facts({
      memberships: [
        membership({ groupId: "gA", groupName: "Alpha" }),
        membership({ groupId: "gB", groupName: "Bravo" }),
        membership({ groupId: "gS", groupName: "Suspendu" }),
        membership({ groupId: "gW", groupName: "Attente", status: "EN_ATTENTE" }),
      ],
      suspendedGroupIds: ["gS"],
      unreadByGroup: [
        { groupId: "gA", count: 4 },
        { groupId: "gB", count: 0 },
        { groupId: "gS", count: 9 },
        { groupId: "gW", count: 2 },
      ],
      pins: [],
    });
    expect(buildTodoList(f, now).nouveautes).toEqual([{ groupId: "gA", groupName: "Alpha", count: 4 }]);
  });
});

describe("todoActionId", () => {
  it("est dérivé du type et de l'objet, jamais d'un contenu", () => {
    expect(todoActionId({ kind: "VOTE_FINAL", groupId: "g", sujetId: "s", projectId: "p", title: "t", deadline: null, count: 1 })).toBe("VOTE_FINAL:s");
    expect(todoActionId({ kind: "ADHESION", groupId: "g", sujetId: null, projectId: null, title: "", deadline: null, count: 2 })).toBe("ADHESION:g");
  });
});
