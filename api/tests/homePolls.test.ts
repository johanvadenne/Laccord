import { describe, expect, it } from "vitest";
import { computeHome, deriveActions, type HomeFacts } from "../src/domain/homeLifecycle";

/** Tranche 11 (R-1097) : un sondage en cours non repondu est une action attendue. */
const now = new Date("2026-10-20T10:00:00Z");

function facts(over: Partial<HomeFacts> = {}, role: "MEMBRE" | "ADMINISTRATEUR" = "MEMBRE", status: "ACTIF" | "EN_ATTENTE" | "SUSPENDU" = "ACTIF"): HomeFacts {
  return {
    memberships: [{ membershipId: "m1", groupId: "g1", groupName: "Village", groupType: "village", role, status, createdAt: new Date("2026-09-01T10:00:00Z"), refuseAt: null, refusVuAt: null }],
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

const poll = (deadline: Date, over: Record<string, unknown> = {}) => ({ groupId: "g1", pollId: "p1", projectId: null, question: "Quel theme ?", deadline, ...over });

describe("accueil : sondage en cours non repondu", () => {
  it("action attendue avec la ligne d'information « Sondage : ... »", () => {
    const [item] = computeHome(facts({ pendingPolls: [poll(new Date("2026-10-21T10:00:00Z"))] }), now);
    expect(item!.actionsAttendues).toBe(1);
    expect(item!.indicateur).toMatchObject({ type: "ACTION", texte: "1 action attendue" });
    expect(item!.ligneInfo).toMatchObject({ type: "ACTION", texte: "Sondage : répondez à « Quel theme ? », se termine demain" });
  });

  it("l'action porte l'identifiant du sondage", () => {
    const actions = deriveActions(facts({ pendingPolls: [poll(new Date("2026-10-23T10:00:00Z"))] }), now).get("g1");
    expect(actions).toMatchObject([{ kind: "SONDAGE_REPONSE", pollId: "p1", projectId: null }]);
  });

  it("fin == now : plus une action ; 1 ms avant : encore une action", () => {
    expect(deriveActions(facts({ pendingPolls: [poll(now)] }), now).size).toBe(0);
    expect(deriveActions(facts({ pendingPolls: [poll(new Date(now.getTime() + 1))] }), now).get("g1")).toHaveLength(1);
    expect(deriveActions(facts({ pendingPolls: [poll(new Date(now.getTime() - 1))] }), now).size).toBe(0);
  });

  it("jamais pour un membre en attente ou suspendu", () => {
    expect(deriveActions(facts({ pendingPolls: [poll(new Date("2026-10-23T10:00:00Z"))] }, "MEMBRE", "EN_ATTENTE"), now).size).toBe(0);
    expect(deriveActions(facts({ pendingPolls: [poll(new Date("2026-10-23T10:00:00Z"))], suspendedGroupIds: ["g1"] }), now).size).toBe(0);
    expect(deriveActions(facts({ pendingPolls: [poll(new Date("2026-10-23T10:00:00Z"), { groupId: "autre" })] }), now).size).toBe(0);
  });

  it("l'echeance la plus proche passe devant, et plusieurs sondages se comptent", () => {
    const actions = deriveActions(
      facts({ pendingPolls: [poll(new Date("2026-10-25T10:00:00Z"), { pollId: "tard", question: "Tard" }), poll(new Date("2026-10-22T10:00:00Z"), { pollId: "tot", question: "Tot" })] }),
      now,
    ).get("g1");
    expect(actions?.map((a) => a.pollId)).toEqual(["tot", "tard"]);
    const [item] = computeHome(facts({ pendingPolls: [poll(new Date("2026-10-25T10:00:00Z"), { pollId: "a" }), poll(new Date("2026-10-22T10:00:00Z"), { pollId: "b" })] }), now);
    expect(item!.actionsAttendues).toBe(2);
  });
});
