import { describe, expect, it } from "vitest";
import { computeHome, deriveActions, type HomeFacts } from "../src/domain/homeLifecycle";

/** Tranche 9 (R-1042) : une annonce avec confirmation de lecture non confirmee est une action attendue. */
const now = new Date("2026-10-18T10:00:00Z");

function facts(over: Partial<HomeFacts> = {}): HomeFacts {
  return {
    memberships: [
      {
        membershipId: "m1",
        groupId: "g1",
        groupName: "Village",
        groupType: "village",
        role: "MEMBRE",
        status: "ACTIF",
        createdAt: new Date("2026-09-01T10:00:00Z"),
        refuseAt: null,
        refusVuAt: null,
      },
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

describe("accueil : annonces a confirmer", () => {
  it("une annonce urgente non confirmee : action attendue et ligne « Annonce urgente : ... »", () => {
    const [item] = computeHome(
      facts({ pendingAnnouncements: [{ groupId: "g1", announcementId: "a1", projectId: null, titre: "Coupure d'eau", niveau: "URGENT" }] }),
      now,
    );
    expect(item!.actionsAttendues).toBe(1);
    expect(item!.indicateur).toMatchObject({ type: "ACTION", texte: "1 action attendue" });
    expect(item!.ligneInfo).toMatchObject({ type: "ACTION", texte: "Annonce urgente : Coupure d'eau" });
  });

  it("annonce non urgente : libelle a lire et confirmer", () => {
    const [item] = computeHome(
      facts({ pendingAnnouncements: [{ groupId: "g1", announcementId: "a1", projectId: null, titre: "Reunion", niveau: "IMPORTANT" }] }),
      now,
    );
    expect(item!.ligneInfo.texte).toBe("Annonce à lire et confirmer : Reunion");
  });

  it("l'annonce urgente passe devant un vote final qui se termine bientot", () => {
    const actions = deriveActions(
      facts({
        openVoteFinal: [{ groupId: "g1", sujetId: "s1", projectId: "p1", title: "Parking", deadline: new Date("2026-10-18T12:00:00Z") }],
        pendingAnnouncements: [
          { groupId: "g1", announcementId: "a1", projectId: null, titre: "Info", niveau: "IMPORTANT" },
          { groupId: "g1", announcementId: "a2", projectId: null, titre: "Alerte", niveau: "URGENT" },
        ],
      }),
      now,
    ).get("g1")!;
    expect(actions.map((a) => a.title)).toEqual(["Alerte", "Parking", "Info"]);
  });

  it("jamais d'action pour un membre suspendu ou en attente", () => {
    const pending = [{ groupId: "g1", announcementId: "a1", projectId: null, titre: "X", niveau: "URGENT" as const }];
    expect(deriveActions(facts({ suspendedGroupIds: ["g1"], pendingAnnouncements: pending }), now).size).toBe(0);
    const waiting = facts({ pendingAnnouncements: pending });
    waiting.memberships[0]!.status = "EN_ATTENTE";
    expect(deriveActions(waiting, now).size).toBe(0);
  });
});
