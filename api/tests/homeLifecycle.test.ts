import { describe, expect, it } from "vitest";
import {
  buildIndicator,
  computeHome,
  describeDeadline,
  type HomeFacts,
  type HomeMembershipFact,
} from "../src/domain/homeLifecycle";

/**
 * Tranche 8 : calcul de l'écran d'accueil (R-210/R-211, R-220, R-230/R-231,
 * actions attendues dérivées, ligne d'information). Horloge injectée, aucune
 * base : fonctions pures sur des « faits » lus par le dépôt.
 */
const now = new Date("2026-10-15T10:00:00Z"); // jeudi 15 octobre, midi à Paris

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

describe("describeDeadline — « se termine demain » (horloge injectée, jour calendaire à Paris)", () => {
  it("aujourd'hui, demain, dans N jours, puis date", () => {
    expect(describeDeadline(new Date("2026-10-15T16:00:00Z"), now)).toBe("se termine aujourd'hui");
    expect(describeDeadline(new Date("2026-10-16T08:00:00Z"), now)).toBe("se termine demain");
    expect(describeDeadline(new Date("2026-10-18T08:00:00Z"), now)).toBe("se termine dans 3 jours");
    expect(describeDeadline(new Date("2026-10-30T08:00:00Z"), now)).toBe("se termine le 30 octobre");
  });

  it("se base sur le jour calendaire à Paris, pas sur 24 h glissantes", () => {
    // 22h30 UTC le 15 = minuit 30 le 16 à Paris (heure d'été) : « demain » même à 2 h d'écart.
    const lateEvening = new Date("2026-10-15T20:30:00Z");
    expect(describeDeadline(new Date("2026-10-15T22:30:00Z"), lateEvening)).toBe("se termine demain");
  });
});

describe("buildIndicator — R-230 et R-231", () => {
  it("aucune action, aucune nouveauté : pas d'indicateur", () => {
    expect(buildIndicator(0, 0)).toEqual({ type: "AUCUN", compte: 0, affichage: "", texte: "" });
  });

  it("nouveautés seules : bulle de nouveautés avec libellé texte", () => {
    expect(buildIndicator(0, 5)).toEqual({ type: "NOUVEAUTE", compte: 5, affichage: "5", texte: "5 nouveautés" });
    expect(buildIndicator(0, 1).texte).toBe("1 nouveauté");
  });

  it("actions seules : bulle d'action avec libellé texte", () => {
    expect(buildIndicator(2, 0)).toEqual({ type: "ACTION", compte: 2, affichage: "2", texte: "2 actions attendues" });
    expect(buildIndicator(1, 0).texte).toBe("1 action attendue");
  });

  it("R-230 : actions ET nouveautés -> seul l'indicateur d'action est affiché", () => {
    const indicator = buildIndicator(2, 7);
    expect(indicator.type).toBe("ACTION");
    expect(indicator.compte).toBe(2);
  });

  it("R-231 : au-delà de 99, la bulle affiche « 99+ » (le texte accessible garde le nombre exact)", () => {
    expect(buildIndicator(0, 99).affichage).toBe("99");
    expect(buildIndicator(0, 100).affichage).toBe("99+");
    expect(buildIndicator(150, 0).affichage).toBe("99+");
    expect(buildIndicator(150, 0).texte).toBe("150 actions attendues");
  });
});

describe("computeHome — actions attendues et ligne d'information", () => {
  it("aucune action ni nouveauté : « Aucune nouveauté »", () => {
    const home = computeHome(facts({ memberships: [membership({ groupId: "g1" })] }), now);
    expect(home).toHaveLength(1);
    expect(home[0]!.actionsAttendues).toBe(0);
    expect(home[0]!.nouveautes).toBe(0);
    expect(home[0]!.ligneInfo).toMatchObject({ type: "AUCUNE", texte: "Aucune nouveauté" });
    expect(home[0]!.indicateur.type).toBe("AUCUN");
  });

  it("vote d'intérêt ouvert non voté : ligne « Votre avis : faut-il débattre de … ? »", () => {
    const home = computeHome(
      facts({
        memberships: [membership({ groupId: "g1" })],
        openVoteInteret: [
          { groupId: "g1", sujetId: "s1", projectId: "p1", title: "l'espace détente", deadline: new Date("2026-10-20T10:00:00Z") },
        ],
      }),
      now,
    );
    expect(home[0]!.actionsAttendues).toBe(1);
    expect(home[0]!.ligneInfo.texte).toBe("Votre avis : faut-il débattre de l'espace détente ?");
    expect(home[0]!.ligneInfo.type).toBe("ACTION");
    expect(home[0]!.indicateur).toMatchObject({ type: "ACTION", compte: 1 });
  });

  it("vote final qui se termine demain : « Vote : …, se termine demain »", () => {
    const home = computeHome(
      facts({
        memberships: [membership({ groupId: "g1" })],
        openVoteFinal: [
          { groupId: "g1", sujetId: "s2", projectId: "p1", title: "zone d'apiculture", deadline: new Date("2026-10-16T16:00:00Z") },
        ],
      }),
      now,
    );
    expect(home[0]!.ligneInfo.texte).toBe("Vote : zone d'apiculture, se termine demain");
    expect(home[0]!.ligneInfo.echeance).toEqual(new Date("2026-10-16T16:00:00Z"));
  });

  it("R-211 : plusieurs actions -> la ligne affiche la plus urgente (échéance la plus proche), le compteur le total", () => {
    const home = computeHome(
      facts({
        memberships: [membership({ groupId: "g1" })],
        openVoteInteret: [{ groupId: "g1", sujetId: "s1", projectId: "p1", title: "A", deadline: new Date("2026-10-25T10:00:00Z") }],
        openVoteFinal: [
          { groupId: "g1", sujetId: "s2", projectId: "p1", title: "B", deadline: new Date("2026-10-17T10:00:00Z") },
          { groupId: "g1", sujetId: "s3", projectId: "p2", title: "C", deadline: new Date("2026-10-30T10:00:00Z") },
        ],
      }),
      now,
    );
    expect(home[0]!.actionsAttendues).toBe(3);
    expect(home[0]!.ligneInfo.texte).toBe("Vote : B, se termine dans 2 jours");
    expect(home[0]!.indicateur).toMatchObject({ type: "ACTION", compte: 3, texte: "3 actions attendues" });
  });

  it("une action avec échéance passe avant une action sans échéance (désignation de responsable)", () => {
    const home = computeHome(
      facts({
        memberships: [membership({ groupId: "g1" })],
        pendingResponsabilites: [{ groupId: "g1", sujetId: "s9", projectId: "p9", title: "aménagement du lac" }],
        openVoteInteret: [{ groupId: "g1", sujetId: "s1", projectId: "p1", title: "A", deadline: new Date("2026-10-25T10:00:00Z") }],
      }),
      now,
    );
    expect(home[0]!.actionsAttendues).toBe(2);
    expect(home[0]!.ligneInfo.texte).toContain("Votre avis");
  });

  it("désignation de responsable en attente : « Vous êtes proposé comme responsable : … »", () => {
    const home = computeHome(
      facts({
        memberships: [membership({ groupId: "g1" })],
        pendingResponsabilites: [{ groupId: "g1", sujetId: "s9", projectId: "p9", title: "aménagement du lac" }],
      }),
      now,
    );
    expect(home[0]!.ligneInfo.texte).toBe("Vous êtes proposé comme responsable : aménagement du lac");
  });

  it("demandes d'adhésion à valider : comptées pour un administrateur actif uniquement", () => {
    const home = computeHome(
      facts({
        memberships: [membership({ groupId: "g1", role: "ADMINISTRATEUR" }), membership({ groupId: "g2", role: "MODERATEUR" })],
        pendingRequestsByGroup: [
          { groupId: "g1", count: 3 },
          { groupId: "g2", count: 2 },
        ],
      }),
      now,
    );
    const g1 = home.find((h) => h.groupId === "g1")!;
    const g2 = home.find((h) => h.groupId === "g2")!;
    expect(g1.actionsAttendues).toBe(3);
    expect(g1.ligneInfo.texte).toBe("3 demandes d'adhésion à valider");
    expect(g2.actionsAttendues).toBe(0);
  });

  it("une échéance dépassée n'est plus une action attendue (R-233 : « tant que l'échéance n'est pas passée »)", () => {
    const home = computeHome(
      facts({
        memberships: [membership({ groupId: "g1" })],
        openVoteFinal: [{ groupId: "g1", sujetId: "s2", projectId: "p1", title: "B", deadline: new Date("2026-10-15T09:00:00Z") }],
      }),
      now,
    );
    expect(home[0]!.actionsAttendues).toBe(0);
  });

  it("sans action, la ligne reprend le dernier événement connu ; les nouveautés restent comptées", () => {
    const home = computeHome(
      facts({
        memberships: [membership({ groupId: "g1" })],
        unreadByGroup: [{ groupId: "g1", count: 5 }],
        latestNotificationByGroup: [{ groupId: "g1", titre: "Nouvelle réponse dans « Parcours du dimanche »", createdAt: new Date("2026-10-14T10:00:00Z") }],
      }),
      now,
    );
    expect(home[0]!.nouveautes).toBe(5);
    expect(home[0]!.ligneInfo).toMatchObject({ type: "EVENEMENT", texte: "Nouvelle réponse dans « Parcours du dimanche »" });
    expect(home[0]!.indicateur).toMatchObject({ type: "NOUVEAUTE", compte: 5 });
  });

  it("R-230 : un groupe avec actions et nouveautés n'affiche que l'indicateur d'action, mais conserve les deux compteurs", () => {
    const home = computeHome(
      facts({
        memberships: [membership({ groupId: "g1" })],
        unreadByGroup: [{ groupId: "g1", count: 5 }],
        openVoteInteret: [{ groupId: "g1", sujetId: "s1", projectId: "p1", title: "A", deadline: null }],
      }),
      now,
    );
    expect(home[0]!.indicateur.type).toBe("ACTION");
    expect(home[0]!.nouveautes).toBe(5);
    expect(home[0]!.actionsAttendues).toBe(1);
  });

  it("un membre suspendu ne reçoit aucune action (il ne peut pas agir) et son bloc l'indique", () => {
    const home = computeHome(
      facts({
        memberships: [membership({ groupId: "g1" })],
        suspendedGroupIds: ["g1"],
        openVoteFinal: [{ groupId: "g1", sujetId: "s2", projectId: "p1", title: "B", deadline: new Date("2026-10-16T16:00:00Z") }],
      }),
      now,
    );
    expect(home[0]!.status).toBe("SUSPENDU");
    expect(home[0]!.actionsAttendues).toBe(0);
    expect(home[0]!.ligneInfo.type).toBe("SUSPENSION");
  });

  it("SEC-6 : un membre suspendu n'a ni indicateur de nouveautés (il ne peut pas les marquer lues) ni épingle affichée", () => {
    const home = computeHome(
      facts({
        memberships: [membership({ groupId: "g1" })],
        suspendedGroupIds: ["g1"],
        unreadByGroup: [{ groupId: "g1", count: 7 }],
        pins: [{ groupId: "g1", position: 0 }],
      }),
      now,
    );
    expect(home[0]!.status).toBe("SUSPENDU");
    expect(home[0]!.nouveautes).toBe(0);
    expect(home[0]!.indicateur.type).toBe("AUCUN");
    expect(home[0]!.epingle).toBe(false);
    expect(home[0]!.positionEpingle).toBeNull();
  });

  it("aucun contenu de vote n'est exposé : la sortie ne contient que titres, compteurs et échéances", () => {
    const home = computeHome(
      facts({
        memberships: [membership({ groupId: "g1" })],
        openVoteFinal: [{ groupId: "g1", sujetId: "s2", projectId: "p1", title: "B", deadline: new Date("2026-10-16T16:00:00Z") }],
      }),
      now,
    );
    expect(JSON.stringify(home)).not.toMatch(/POUR|CONTRE|ABSTENTION|valeur/);
  });
});

describe("computeHome — états particuliers", () => {
  it("demande en attente : bloc « En attente de validation par l'administrateur », sans action ni nouveauté", () => {
    const home = computeHome(
      facts({
        memberships: [membership({ groupId: "g1", status: "EN_ATTENTE" })],
        unreadByGroup: [{ groupId: "g1", count: 4 }],
      }),
      now,
    );
    expect(home[0]!.status).toBe("EN_ATTENTE");
    expect(home[0]!.ligneInfo.texte).toBe("En attente de validation par l'administrateur");
    expect(home[0]!.nouveautes).toBe(0);
    expect(home[0]!.actionsAttendues).toBe(0);
  });

  it("demande refusée non encore vue : un seul message ; une fois acquittée ou après départ volontaire, le bloc disparaît", () => {
    const refused = membership({ groupId: "g1", status: "PARTI", refuseAt: new Date("2026-10-14T10:00:00Z") });
    const seen = membership({ groupId: "g2", status: "PARTI", refuseAt: new Date("2026-10-10T10:00:00Z"), refusVuAt: new Date("2026-10-11T10:00:00Z") });
    const left = membership({ groupId: "g3", status: "PARTI" });
    const home = computeHome(facts({ memberships: [refused, seen, left] }), now);
    expect(home.map((h) => h.groupId)).toEqual(["g1"]);
    expect(home[0]!.status).toBe("REFUSE");
    expect(home[0]!.ligneInfo.texte).toContain("refusée");
  });

  it("une invitation (statut INVITE) n'est pas un groupe de l'accueil", () => {
    const home = computeHome(facts({ memberships: [membership({ groupId: "g1", status: "INVITE" })] }), now);
    expect(home).toHaveLength(0);
  });
});

describe("computeHome — tri (R-220 et section 4 de la fiche)", () => {
  it("épinglés d'abord (par position), puis groupes avec action (échéance la plus proche), puis autres par activité récente, puis demandes en attente", () => {
    const home = computeHome(
      facts({
        memberships: [
          membership({ groupId: "calme-ancien" }),
          membership({ groupId: "calme-recent" }),
          membership({ groupId: "action-tard" }),
          membership({ groupId: "action-tot" }),
          membership({ groupId: "pin-1" }),
          membership({ groupId: "pin-0" }),
          membership({ groupId: "attente", status: "EN_ATTENTE" }),
        ],
        pins: [
          { groupId: "pin-0", position: 0 },
          { groupId: "pin-1", position: 1 },
        ],
        openVoteFinal: [
          { groupId: "action-tard", sujetId: "s1", projectId: "p", title: "T", deadline: new Date("2026-10-30T10:00:00Z") },
          { groupId: "action-tot", sujetId: "s2", projectId: "p", title: "T", deadline: new Date("2026-10-16T10:00:00Z") },
        ],
        latestNotificationByGroup: [
          { groupId: "calme-ancien", titre: "x", createdAt: new Date("2026-10-01T10:00:00Z") },
          { groupId: "calme-recent", titre: "y", createdAt: new Date("2026-10-14T10:00:00Z") },
        ],
      }),
      now,
    );
    expect(home.map((h) => h.groupId)).toEqual(["pin-0", "pin-1", "action-tot", "action-tard", "calme-recent", "calme-ancien", "attente"]);
    expect(home[0]).toMatchObject({ epingle: true, positionEpingle: 0 });
    expect(home[2]).toMatchObject({ epingle: false, positionEpingle: null });
  });

  it("R-220 : un groupe épinglé reste en haut même sans action, et son indicateur d'action reste visible", () => {
    const home = computeHome(
      facts({
        memberships: [membership({ groupId: "a" }), membership({ groupId: "pinned" })],
        pins: [{ groupId: "pinned", position: 0 }],
        openVoteFinal: [{ groupId: "a", sujetId: "s", projectId: "p", title: "T", deadline: new Date("2026-10-16T10:00:00Z") }],
      }),
      now,
    );
    expect(home[0]!.groupId).toBe("pinned");
    expect(home[1]!.indicateur.type).toBe("ACTION");
  });

  it("une épingle orpheline (groupe absent des adhésions) est ignorée", () => {
    const home = computeHome(facts({ memberships: [membership({ groupId: "a" })], pins: [{ groupId: "fantome", position: 0 }] }), now);
    expect(home.map((h) => h.groupId)).toEqual(["a"]);
  });

  it("ne mélange jamais les données de groupes différents (compteurs et actions rattachés au bon groupe)", () => {
    const home = computeHome(
      facts({
        memberships: [membership({ groupId: "g1" }), membership({ groupId: "g2" })],
        unreadByGroup: [{ groupId: "g2", count: 3 }],
        openVoteFinal: [{ groupId: "g1", sujetId: "s", projectId: "p", title: "T", deadline: null }],
      }),
      now,
    );
    expect(home.find((h) => h.groupId === "g1")).toMatchObject({ actionsAttendues: 1, nouveautes: 0 });
    expect(home.find((h) => h.groupId === "g2")).toMatchObject({ actionsAttendues: 0, nouveautes: 3 });
  });
});
