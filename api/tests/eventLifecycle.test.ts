import { describe, expect, it } from "vitest";
import {
  canCreateEvent,
  canDecideEvent,
  canEditEvent,
  canManageEvent,
  canProposeEvent,
  canSeeParticipantNames,
  computeRappelAt,
  defaultVisibility,
  deriveEventStatus,
  detectEventChanges,
  eventEnd,
  isEventVisibleTo,
  itineraryUrl,
  reminderTimeFor,
  responseWindow,
} from "../src/domain/eventLifecycle";
import type { Membership } from "../src/domain/types";
import { event } from "./support/eventFixtures";

const T = (iso: string) => new Date(iso);

function member(role: Membership["role"], userId = "u", status: Membership["status"] = "ACTIF"): Membership {
  return { id: "m", userId, groupId: "g1", role, status, createdAt: T("2026-01-01T00:00:00Z") } as Membership;
}

describe("statut derive de l'evenement (horloge injectee)", () => {
  const e = event();
  it("a venir avant le debut", () => expect(deriveEventStatus(e, T("2026-11-15T10:59:59Z"))).toBe("A_VENIR"));
  it("startsAt == now : deja en cours", () => expect(deriveEventStatus(e, T("2026-11-15T11:00:00Z"))).toBe("EN_COURS"));
  it("en cours juste avant la fin", () => expect(deriveEventStatus(e, T("2026-11-15T13:59:59Z"))).toBe("EN_COURS"));
  it("endsAt == now : termine", () => expect(deriveEventStatus(e, T("2026-11-15T14:00:00Z"))).toBe("TERMINE"));
  it("sans fin : dure 2 h par convention", () => {
    const open = event({ endsAt: null });
    expect(eventEnd(open).toISOString()).toBe("2026-11-15T13:00:00.000Z");
    expect(deriveEventStatus(open, T("2026-11-15T12:59:59Z"))).toBe("EN_COURS");
    expect(deriveEventStatus(open, T("2026-11-15T13:00:00Z"))).toBe("TERMINE");
  });
  it("le statut stocke prime : annule, propose, refuse", () => {
    const now = T("2026-11-20T00:00:00Z");
    expect(deriveEventStatus(event({ status: "ANNULE" }), now)).toBe("ANNULE");
    expect(deriveEventStatus(event({ status: "PROPOSE" }), now)).toBe("EN_ATTENTE_VALIDATION");
    expect(deriveEventStatus(event({ status: "REFUSE" }), now)).toBe("REFUSE");
  });
});

describe("fenetre de reponse", () => {
  const now = T("2026-11-10T10:00:00Z");
  it("ouverte jusqu'au debut", () => {
    expect(responseWindow(event(), now)).toBe("OUVERTE");
    expect(responseWindow(event(), T("2026-11-15T10:59:59.999Z"))).toBe("OUVERTE");
  });
  it("startsAt == now : fermee", () => expect(responseWindow(event(), T("2026-11-15T11:00:00Z"))).toBe("FERMEE"));
  it("date limite : ouverte avant, fermee a repondreAvant == now", () => {
    const e = event({ repondreAvant: T("2026-11-12T12:00:00Z") });
    expect(responseWindow(e, T("2026-11-12T11:59:59Z"))).toBe("OUVERTE");
    expect(responseWindow(e, T("2026-11-12T12:00:00Z"))).toBe("FERMEE");
  });
  it("inscription desactivee, annule, propose", () => {
    expect(responseWindow(event({ inscriptionActive: false }), now)).toBe("SANS_INSCRIPTION");
    expect(responseWindow(event({ status: "ANNULE" }), now)).toBe("NON_PUBLIE");
    expect(responseWindow(event({ status: "PROPOSE" }), now)).toBe("NON_PUBLIE");
  });
});

describe("rappel de la veille (Europe/Paris, DST)", () => {
  it("18 h locales la veille : hiver", () => {
    expect(reminderTimeFor(T("2026-11-15T11:00:00Z")).toISOString()).toBe("2026-11-14T17:00:00.000Z");
  });
  it("18 h locales la veille : ete", () => {
    expect(reminderTimeFor(T("2026-07-15T08:00:00Z")).toISOString()).toBe("2026-07-14T16:00:00.000Z");
  });
  it("evenement le 29 mars (jour de bascule) : la veille 28 mars est encore en hiver (17:00 UTC)", () => {
    expect(reminderTimeFor(T("2026-03-29T10:00:00Z")).toISOString()).toBe("2026-03-28T17:00:00.000Z");
  });
  it("evenement le 26 octobre (lendemain de la bascule d'hiver) : la veille 25 octobre 18 h = 17:00 UTC", () => {
    expect(reminderTimeFor(T("2026-10-26T10:00:00Z")).toISOString()).toBe("2026-10-25T17:00:00.000Z");
  });
  it("evenement le 25 octobre (jour de bascule) : la veille 24 octobre est encore en ete (16:00 UTC)", () => {
    expect(reminderTimeFor(T("2026-10-25T10:00:00Z")).toISOString()).toBe("2026-10-24T16:00:00.000Z");
  });
  it("evenement a 00:30 locales : la veille est le jour civil precedent", () => {
    // 00:30 Paris le 15 novembre = 23:30 UTC le 14 : la veille locale est le 14 novembre, 18 h = 17:00 UTC le 14
    expect(reminderTimeFor(T("2026-11-14T23:30:00Z")).toISOString()).toBe("2026-11-14T17:00:00.000Z");
  });
  it("changement de mois et d'annee", () => {
    expect(reminderTimeFor(T("2027-01-01T10:00:00Z")).toISOString()).toBe("2026-12-31T17:00:00.000Z");
  });
  it("computeRappelAt : null si l'heure de la veille est deja passee (ou egale a now)", () => {
    const start = T("2026-11-15T11:00:00Z");
    expect(computeRappelAt(start, T("2026-11-14T16:59:59Z"))?.toISOString()).toBe("2026-11-14T17:00:00.000Z");
    expect(computeRappelAt(start, T("2026-11-14T17:00:00Z"))).toBeNull();
    expect(computeRappelAt(start, T("2026-11-14T20:00:00Z"))).toBeNull();
  });
});

describe("detail du changement notifie", () => {
  const before = event();
  it("nouvelle heure", () => {
    const after = event({ startsAt: T("2026-11-15T09:00:00Z") });
    expect(detectEventChanges(before, after)).toEqual(["Nouvelle heure : 10 h"]);
  });
  it("nouvelle date", () => {
    const after = event({ startsAt: T("2026-11-16T11:00:00Z"), endsAt: T("2026-11-16T14:00:00Z") });
    expect(detectEventChanges(before, after)).toEqual(["Nouvelle date : lundi 16 novembre"]);
  });
  it("date et heure", () => {
    const after = event({ startsAt: T("2026-11-16T09:30:00Z"), endsAt: T("2026-11-16T14:00:00Z") });
    expect(detectEventChanges(before, after)).toEqual(["Nouvelle date : lundi 16 novembre", "Nouvelle heure : 10 h 30"]);
  });
  it("nouveau lieu, lieu retire", () => {
    expect(detectEventChanges(before, event({ lieu: "Place de l'eglise" }))).toEqual(["Nouveau lieu : Place de l'eglise"]);
    expect(detectEventChanges(before, event({ lieu: null }))).toEqual(["Lieu retiré"]);
  });
  it("fin modifiee, fin ajoutee, fin retiree", () => {
    expect(detectEventChanges(before, event({ endsAt: T("2026-11-15T15:00:00Z") }))).toEqual(["Nouvelle fin : 16 h"]);
    expect(detectEventChanges(event({ endsAt: null }), before)).toEqual(["Nouvelle fin : 15 h"]);
    expect(detectEventChanges(before, event({ endsAt: null }))).toEqual(["Heure de fin retirée"]);
  });
  it("titre, description, places : aucun changement notifiable", () => {
    expect(detectEventChanges(before, event({ titre: "Autre", description: "x", placesMax: 10 }))).toEqual([]);
  });
  it("identique : rien", () => expect(detectEventChanges(before, event())).toEqual([]));
});

describe("droits par role", () => {
  const e = event();
  it("creer : administrateur et moderateur actifs seulement", () => {
    expect(canCreateEvent(member("ADMINISTRATEUR"))).toBe(true);
    expect(canCreateEvent(member("MODERATEUR"))).toBe(true);
    expect(canCreateEvent(member("MEMBRE"))).toBe(false);
    expect(canCreateEvent(member("ADMINISTRATEUR", "u", "EN_ATTENTE"))).toBe(false);
    expect(canCreateEvent(member("MODERATEUR", "u", "SUSPENDU"))).toBe(false);
    expect(canCreateEvent(null)).toBe(false);
  });
  it("proposer : membre simple actif seulement", () => {
    expect(canProposeEvent(member("MEMBRE"))).toBe(true);
    expect(canProposeEvent(member("ADMINISTRATEUR"))).toBe(false);
    expect(canProposeEvent(member("MEMBRE", "u", "EN_ATTENTE"))).toBe(false);
  });
  it("valider / refuser : administrateur ou moderateur", () => {
    expect(canDecideEvent(member("MODERATEUR"))).toBe(true);
    expect(canDecideEvent(member("MEMBRE", "org"))).toBe(false);
  });
  it("gerer : administrateur, moderateur, ou l'organisateur membre actif", () => {
    expect(canManageEvent(member("ADMINISTRATEUR"), e)).toBe(true);
    expect(canManageEvent(member("MODERATEUR"), e)).toBe(true);
    expect(canManageEvent(member("MEMBRE", "org"), e)).toBe(true);
    expect(canManageEvent(member("MEMBRE", "autre"), e)).toBe(false);
    expect(canManageEvent(member("MEMBRE", "org", "SUSPENDU"), e)).toBe(false);
  });
  it("modifier une proposition : son auteur ou un gestionnaire", () => {
    const p = event({ status: "PROPOSE", organizerUserId: "auteur", createdByUserId: "auteur" });
    expect(canEditEvent(member("MEMBRE", "auteur"), p)).toBe(true);
    expect(canEditEvent(member("MEMBRE", "autre"), p)).toBe(false);
    expect(canEditEvent(member("MODERATEUR", "x"), p)).toBe(true);
  });
  it("un evenement annule ou refuse n'est plus modifiable", () => {
    expect(canEditEvent(member("ADMINISTRATEUR"), event({ status: "ANNULE" }))).toBe(false);
    expect(canEditEvent(member("ADMINISTRATEUR"), event({ status: "REFUSE" }))).toBe(false);
  });
});

describe("visibilite", () => {
  it("publie et annule : visibles de tout membre actif ; propose et refuse : auteur et gestionnaires seulement", () => {
    const viewerMember = { userId: "v", isManager: false };
    const manager = { userId: "m", isManager: true };
    expect(isEventVisibleTo(event(), viewerMember)).toBe(true);
    expect(isEventVisibleTo(event({ status: "ANNULE" }), viewerMember)).toBe(true);
    const p = event({ status: "PROPOSE", createdByUserId: "auteur" });
    expect(isEventVisibleTo(p, viewerMember)).toBe(false);
    expect(isEventVisibleTo(p, { userId: "auteur", isManager: false })).toBe(true);
    expect(isEventVisibleTo(p, manager)).toBe(true);
    expect(isEventVisibleTo(event({ status: "REFUSE", createdByUserId: "auteur" }), viewerMember)).toBe(false);
  });
  it("visibilite des participants : NOMBRE ne revele les noms qu'aux organisateurs", () => {
    const liste = event({ visibiliteParticipants: "LISTE" });
    const nombre = event({ visibiliteParticipants: "NOMBRE" });
    expect(canSeeParticipantNames(member("MEMBRE", "x"), liste)).toBe(true);
    expect(canSeeParticipantNames(member("MEMBRE", "x"), nombre)).toBe(false);
    expect(canSeeParticipantNames(member("MEMBRE", "org"), nombre)).toBe(true);
    expect(canSeeParticipantNames(member("MODERATEUR", "x"), nombre)).toBe(true);
    expect(canSeeParticipantNames(member("MEMBRE", "x", "EN_ATTENTE"), liste)).toBe(false);
  });
  it("visibilite par defaut selon la categorie", () => {
    expect(defaultVisibility("FETE")).toBe("LISTE");
    expect(defaultVisibility("SORTIE")).toBe("LISTE");
    expect(defaultVisibility("CHANTIER")).toBe("LISTE");
    expect(defaultVisibility("REUNION")).toBe("NOMBRE");
    expect(defaultVisibility("AUTRE")).toBe("NOMBRE");
  });
});

describe("itineraire", () => {
  it("lien de carte avec l'adresse encodee, null sans lieu", () => {
    expect(itineraryUrl("Parking du lac, 12 rue & co")).toBe("https://www.openstreetmap.org/search?query=Parking%20du%20lac%2C%2012%20rue%20%26%20co");
    expect(itineraryUrl(null)).toBeNull();
    expect(itineraryUrl("   ")).toBeNull();
  });
});
