import { describe, expect, it } from "vitest";
import { computeHome, deriveActions, type HomeFacts } from "../src/domain/homeLifecycle";

/** Tranche 10 : date limite de reponse non repondue (R-1058) et propositions a valider (R-1088) = actions attendues. */
const now = new Date("2026-10-19T10:00:00Z");

function facts(role: "MEMBRE" | "MODERATEUR" | "ADMINISTRATEUR", over: Partial<HomeFacts> = {}): HomeFacts {
  return {
    memberships: [
      { membershipId: "m1", groupId: "g1", groupName: "Village", groupType: "village", role, status: "ACTIF", createdAt: new Date("2026-09-01T10:00:00Z"), refuseAt: null, refusVuAt: null },
    ],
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

const fact = (deadline: Date) => ({ groupId: "g1", eventId: "e1", projectId: null, titre: "Repas des anciens", deadline });

describe("accueil : evenement avec date limite de reponse", () => {
  it("action attendue tant que la date limite n'est pas atteinte, avec la ligne d'information", () => {
    const [item] = computeHome(facts("MEMBRE", { pendingEventResponses: [fact(new Date("2026-10-20T10:00:00Z"))] }), now);
    expect(item!.actionsAttendues).toBe(1);
    expect(item!.indicateur).toMatchObject({ type: "ACTION", texte: "1 action attendue" });
    expect(item!.ligneInfo).toMatchObject({ type: "ACTION", texte: "Événement : répondez à « Repas des anciens », se termine demain" });
  });

  it("repondreAvant == now : plus une action ; 1 ms avant : encore une action", () => {
    expect(deriveActions(facts("MEMBRE", { pendingEventResponses: [fact(now)] }), now).size).toBe(0);
    expect(deriveActions(facts("MEMBRE", { pendingEventResponses: [fact(new Date(now.getTime() + 1))] }), now).get("g1")).toHaveLength(1);
    expect(deriveActions(facts("MEMBRE", { pendingEventResponses: [fact(new Date(now.getTime() - 1))] }), now).size).toBe(0);
  });

  it("jamais pour un membre suspendu ou en attente", () => {
    const pending = fact(new Date("2026-10-20T10:00:00Z"));
    expect(deriveActions(facts("MEMBRE", { suspendedGroupIds: ["g1"], pendingEventResponses: [pending] }), now).size).toBe(0);
    const waiting = facts("MEMBRE", { pendingEventResponses: [pending] });
    waiting.memberships[0]!.status = "EN_ATTENTE";
    expect(deriveActions(waiting, now).size).toBe(0);
  });

  it("l'echeance la plus proche passe devant ; un vote plus urgent passe devant l'evenement", () => {
    const f = facts("MEMBRE", {
      pendingEventResponses: [fact(new Date("2026-10-25T10:00:00Z"))],
      openVoteFinal: [{ groupId: "g1", sujetId: "s1", projectId: "p1", title: "Vote", deadline: new Date("2026-10-21T10:00:00Z") }],
    });
    expect(deriveActions(f, now).get("g1")!.map((a) => a.kind)).toEqual(["VOTE_FINAL", "EVENEMENT_REPONSE"]);
  });
});

describe("accueil : propositions d'evenement a valider", () => {
  const proposals = { pendingEventProposals: [{ groupId: "g1", count: 2 }] };
  it("action pour un administrateur et pour un moderateur", () => {
    for (const role of ["ADMINISTRATEUR", "MODERATEUR"] as const) {
      const [item] = computeHome(facts(role, proposals), now);
      expect(item!.actionsAttendues).toBe(2);
      expect(item!.ligneInfo.texte).toBe("2 événements proposés à valider");
    }
    const [one] = computeHome(facts("ADMINISTRATEUR", { pendingEventProposals: [{ groupId: "g1", count: 1 }] }), now);
    expect(one!.ligneInfo.texte).toBe("1 événement proposé à valider");
  });
  it("jamais pour un membre simple", () => {
    expect(deriveActions(facts("MEMBRE", proposals), now).size).toBe(0);
  });
});
