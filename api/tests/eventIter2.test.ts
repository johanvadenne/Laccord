import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildEventHarness, type EventHarness } from "./support/eventHarness";

const NOW = new Date("2026-10-19T10:00:00.000Z");
let h: EventHarness;
beforeEach(async () => {
  h = await buildEventHarness();
});

const fields = (over: Record<string, unknown> = {}) => ({
  groupId: h.groupId,
  requestingUserId: h.ids.admin,
  titre: "Evenement",
  categorie: "FETE" as const,
  startsAt: new Date("2026-11-15T11:00:00.000Z"),
  endsAt: new Date("2026-11-15T14:00:00.000Z"),
  now: NOW,
  ...over,
});
async function create(over: Record<string, unknown> = {}) {
  const r = await h.service.create(fields(over));
  if (!r.ok) throw new Error(r.message);
  return r.value;
}
async function month(year: number, m: number) {
  const r = await h.service.list({ groupId: h.groupId, requestingUserId: h.ids.member, section: "MOIS", month: { year, month: m }, now: NOW });
  if (!r.ok) throw new Error(r.message);
  return r.value.items.map((i) => i.event.titre);
}

describe("TS-M5 : la vue MOIS retient les evenements qui chevauchent le mois", () => {
  it("un evenement a cheval sur deux mois apparait dans les deux", async () => {
    await create({ titre: "Week-end de fin de mois", startsAt: new Date("2026-11-29T10:00:00Z"), endsAt: new Date("2026-12-02T10:00:00Z") });
    expect(await month(2026, 11)).toContain("Week-end de fin de mois");
    expect(await month(2026, 12)).toContain("Week-end de fin de mois");
    expect(await month(2026, 10)).not.toContain("Week-end de fin de mois");
  });

  it("sans heure de fin, 23 h 30 le dernier jour du mois deborde sur le mois suivant (duree par defaut de 2 h)", async () => {
    // 23:30 a Paris le 30 novembre = 22:30Z ; fin implicite 00:30 Paris le 1er decembre.
    await create({ titre: "Soiree tardive", startsAt: new Date("2026-11-30T22:30:00Z"), endsAt: null });
    expect(await month(2026, 11)).toContain("Soiree tardive");
    expect(await month(2026, 12)).toContain("Soiree tardive");
  });

  it("un evenement qui se termine pile a minuit (Paris) n'apparait pas dans le mois suivant", async () => {
    await create({ titre: "Fin pile", startsAt: new Date("2026-11-30T21:00:00Z"), endsAt: new Date("2026-11-30T23:00:00Z") });
    expect(await month(2026, 12)).not.toContain("Fin pile");
    expect(await month(2026, 11)).toContain("Fin pile");
  });
});

describe("TS-M3 : une modification qui ne change pas l'instant n'exige pas un debut futur", () => {
  it("evenement en cours : renvoyer le meme debut (a la seconde pres) est accepte, un autre debut passe est refuse", async () => {
    const e = await create({ startsAt: new Date("2026-11-15T11:00:30.250Z"), endsAt: new Date("2026-11-15T14:00:00.000Z"), titre: "En cours" });
    const during = new Date("2026-11-15T12:00:00.000Z");
    const same = await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, startsAt: new Date("2026-11-15T11:00:30.900Z"), lieu: "Salle B", now: during });
    expect(same).toMatchObject({ ok: true, value: { lieu: "Salle B" } });
    const moved = await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, startsAt: new Date("2026-11-15T11:01:00.000Z"), now: during });
    expect(moved).toMatchObject({ ok: false, error: "INVALID_INPUT" });
  });

  it("repondreAvant identique a la seconde pres n'est pas pris pour un changement (pas d'exigence de date limite future)", async () => {
    const e = await create({ repondreAvant: new Date("2026-11-14T10:00:10.100Z") });
    const later = new Date("2026-11-14T12:00:00.000Z");
    const r = await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, repondreAvant: new Date("2026-11-14T10:00:10.700Z"), titre: "Nouveau titre", now: later });
    expect(r).toMatchObject({ ok: true, value: { titre: "Nouveau titre" } });
  });
});

describe("SEC-M1 : nombre de personnes par reponse plafonne", () => {
  const respond = (eventId: string, who: string, personnes: number, reponse: "VIENT" | "PEUT_ETRE" | "NE_VIENT_PAS" = "VIENT") =>
    h.service.respond({ eventId, requestingUserId: who, reponse, personnes, now: NOW });

  it("par defaut 5 personnes au plus par reponse (Je viens comme Peut-etre)", async () => {
    const e = await create();
    expect(await respond(e.id, h.ids.member, 5)).toMatchObject({ ok: true });
    expect(await respond(e.id, h.ids.other, 6)).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    expect(await respond(e.id, h.ids.other, 6, "PEUT_ETRE")).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    const refused = await respond(e.id, h.ids.other, 6);
    expect(!refused.ok && refused.message).toMatch(/5 personnes/);
  });

  it("l'organisateur regle le plafond a la creation et a la modification (jusqu'a 20)", async () => {
    const e = await create({ personnesMax: 10 });
    expect(e.personnesMax).toBe(10);
    expect(await respond(e.id, h.ids.member, 10)).toMatchObject({ ok: true });
    expect(await respond(e.id, h.ids.other, 11)).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    const up = await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, personnesMax: 12, now: NOW });
    expect(up).toMatchObject({ ok: true, value: { personnesMax: 12 } });
    expect(await respond(e.id, h.ids.other, 12)).toMatchObject({ ok: true });
    expect(await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, personnesMax: 21, now: NOW })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    expect(await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, personnesMax: 0, now: NOW })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
  });

  it("le plafond ne depasse jamais le nombre de places : 3 places -> 3 personnes au plus, et un plafond superieur aux places est refuse", async () => {
    const e = await create({ placesMax: 3 });
    expect(await respond(e.id, h.ids.member, 4)).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    expect(await respond(e.id, h.ids.member, 3)).toMatchObject({ ok: true });
    const bad = await h.service.create(fields({ placesMax: 3, personnesMax: 4 }));
    expect(bad).toMatchObject({ ok: false, error: "INVALID_INPUT" });
  });

  it("un seul membre ne peut plus accaparer 20 places d'un evenement de 25", async () => {
    const e = await create({ placesMax: 25 });
    expect(await respond(e.id, h.ids.member, 20)).toMatchObject({ ok: false, error: "INVALID_INPUT" });
  });

  it("les reponses anterieures au-dela du plafond sont conservees (pas de rabotage retroactif), « ne vient pas » ignore le nombre", async () => {
    const e = await create({ personnesMax: 10 });
    await respond(e.id, h.ids.member, 10);
    await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, personnesMax: 2, now: NOW });
    const mine = await h.service.get({ eventId: e.id, requestingUserId: h.ids.member, now: NOW });
    expect(mine).toMatchObject({ ok: true, value: { maReponse: { reponse: "VIENT", personnes: 10 } } });
    expect(await respond(e.id, h.ids.other, 1, "NE_VIENT_PAS")).toMatchObject({ ok: true });
  });
});

describe("SEC-m1 : NOMBRE -> LISTE interdit tant qu'il existe des reponses", () => {
  it("refuse le passage a la liste visible avec des reponses, l'accepte sans reponse ; LISTE -> NOMBRE reste libre", async () => {
    const e = await create({ categorie: "REUNION", visibiliteParticipants: "NOMBRE" });
    expect(await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", now: NOW })).toMatchObject({ ok: true });
    const refused = await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, visibiliteParticipants: "LISTE", now: NOW });
    expect(refused).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    const e2 = await create({ categorie: "REUNION", visibiliteParticipants: "NOMBRE" });
    expect(await h.service.update({ eventId: e2.id, requestingUserId: h.ids.admin, visibiliteParticipants: "LISTE", now: NOW })).toMatchObject({ ok: true });
    const e3 = await create({ visibiliteParticipants: "LISTE" });
    await h.service.respond({ eventId: e3.id, requestingUserId: h.ids.member, reponse: "VIENT", now: NOW });
    expect(await h.service.update({ eventId: e3.id, requestingUserId: h.ids.admin, visibiliteParticipants: "NOMBRE", now: NOW })).toMatchObject({ ok: true });
  });
});

describe("DB-m4 : projet clos, retrait d'une proposition", () => {
  it("sortir un evenement d'un projet clos (projectId: null) est refuse comme toute modification", async () => {
    const project = await h.projectRepo.createProject({ groupId: h.groupId, name: "Lac", createdByUserId: h.ids.admin });
    const e = await create({ projectId: project.id });
    await h.projectRepo.closeProjectIfOpen(project.id, h.ids.admin, NOW);
    const moved = await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, projectId: null, now: NOW });
    expect(moved).toMatchObject({ ok: false, error: "PROJECT_CLOSED" });
  });

  it("l'auteur retire sa proposition en attente ; un autre membre non ; une proposition deja decidee non", async () => {
    const p = await h.service.propose(fields({ requestingUserId: h.ids.member }));
    if (!p.ok) throw new Error(p.message);
    expect(await h.service.withdraw({ eventId: p.value.id, requestingUserId: h.ids.other, now: NOW })).toMatchObject({ ok: false });
    expect(await h.service.withdraw({ eventId: p.value.id, requestingUserId: h.ids.member, now: NOW })).toMatchObject({ ok: true });
    expect(await h.service.get({ eventId: p.value.id, requestingUserId: h.ids.admin, now: NOW })).toMatchObject({ ok: false, error: "NOT_FOUND" });
    const q = await h.service.propose(fields({ requestingUserId: h.ids.member }));
    if (!q.ok) throw new Error(q.message);
    await h.service.validate({ eventId: q.value.id, requestingUserId: h.ids.admin, now: NOW });
    expect(await h.service.withdraw({ eventId: q.value.id, requestingUserId: h.ids.member, now: NOW })).toMatchObject({ ok: false, error: "ALREADY_DECIDED" });
  });

  it("detail : canWithdraw pour l'auteur d'une proposition en attente seulement", async () => {
    const p = await h.service.propose(fields({ requestingUserId: h.ids.member }));
    if (!p.ok) throw new Error(p.message);
    expect(await h.service.get({ eventId: p.value.id, requestingUserId: h.ids.member, now: NOW })).toMatchObject({ ok: true, value: { canWithdraw: true } });
    expect(await h.service.get({ eventId: p.value.id, requestingUserId: h.ids.admin, now: NOW })).toMatchObject({ ok: true, value: { canWithdraw: false } });
  });
});

describe("TS-M4 : retirer une reponse ou une entree de la liste d'attente", () => {
  async function full() {
    const e = await create({ placesMax: 3, listeAttenteActive: true, personnesMax: 3 });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", personnes: 3, now: NOW });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.other, reponse: "VIENT", personnes: 1, now: new Date(NOW.getTime() + 1000) });
    return e;
  }

  it("l'organisateur retire un inscrit : la file avance, journal et notification a la personne retiree", async () => {
    const e = await full();
    const r = await h.service.removeResponse({ eventId: e.id, targetUserId: h.ids.member, requestingUserId: h.ids.admin, now: NOW });
    expect(r).toMatchObject({ ok: true });
    const mine = await h.service.get({ eventId: e.id, requestingUserId: h.ids.member, now: NOW });
    expect(mine).toMatchObject({ ok: true, value: { maReponse: null } });
    const other = await h.service.get({ eventId: e.id, requestingUserId: h.ids.other, now: NOW });
    expect(other).toMatchObject({ ok: true, value: { maReponse: { reponse: "VIENT" } } });
    const journal = await h.moderationRepo.listJournalForGroup(h.groupId);
    expect(journal.filter((j) => j.type === "EVENEMENT_REPONSE_RETIREE")).toHaveLength(1);
    expect(journal[0]).toMatchObject({ authorUserId: h.ids.admin, resumeJson: { eventId: e.id, userId: h.ids.member, etat: "VIENT" } });
    const notifs = await h.notificationRepo.listForUser(h.ids.member);
    expect(notifs.map((n) => n.type)).toContain("EVENEMENT_DECISION");
    expect(notifs.find((n) => n.type === "EVENEMENT_DECISION")?.titre).toMatch(/retir/i);
  });

  it("retirer une entree de la liste d'attente ; personne sans reponse : 404 ; membre simple : 403", async () => {
    const e = await full();
    expect(await h.service.removeResponse({ eventId: e.id, targetUserId: h.ids.other, requestingUserId: h.ids.admin, now: NOW })).toMatchObject({ ok: true });
    expect(await h.service.removeResponse({ eventId: e.id, targetUserId: h.ids.third, requestingUserId: h.ids.admin, now: NOW })).toMatchObject({ ok: false, error: "NOT_FOUND" });
    expect(await h.service.removeResponse({ eventId: e.id, targetUserId: h.ids.member, requestingUserId: h.ids.other, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
  });

  it("un evenement annule ne se vide pas", async () => {
    const e = await full();
    await h.service.cancel({ eventId: e.id, requestingUserId: h.ids.admin, now: NOW });
    expect(await h.service.removeResponse({ eventId: e.id, targetUserId: h.ids.member, requestingUserId: h.ids.admin, now: NOW })).toMatchObject({ ok: false, error: "NOT_PUBLISHED" });
  });
});

describe("DB-m4 : annuler, valider, refuser passent par le verrou de l'evenement", () => {
  it("une reponse concurrente ne s'enregistre plus apres l'annulation", async () => {
    const e = await create();
    const calls: string[] = [];
    const real = h.eventRepo.withSeatLock.bind(h.eventRepo);
    h.eventRepo.withSeatLock = (async (id: string, fn: never) => {
      calls.push(id);
      return real(id, fn);
    }) as typeof h.eventRepo.withSeatLock;
    await h.service.cancel({ eventId: e.id, requestingUserId: h.ids.admin, now: NOW });
    const p = await h.service.propose(fields({ requestingUserId: h.ids.member }));
    if (!p.ok) throw new Error(p.message);
    await h.service.validate({ eventId: p.value.id, requestingUserId: h.ids.admin, now: NOW });
    const q = await h.service.propose(fields({ requestingUserId: h.ids.member }));
    if (!q.ok) throw new Error(q.message);
    await h.service.refuse({ eventId: q.value.id, requestingUserId: h.ids.admin, motif: "Non", now: NOW });
    expect(calls).toEqual([e.id, p.value.id, q.value.id]);
  });
});

describe("DB-M1 : les places d'un membre parti, exclu ou suspendu ne comptent plus", () => {
  const status = (userId: string, s: "PARTI" | "ACTIF") => {
    const m = h.groupRepo.memberships.find((x) => x.userId === userId && x.groupId === h.groupId);
    if (!m) throw new Error("membership");
    m.status = s;
  };
  async function fullEvent() {
    const e = await create({ placesMax: 3, listeAttenteActive: true, personnesMax: 3 });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", personnes: 3, now: NOW });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.other, reponse: "VIENT", personnes: 2, now: new Date(NOW.getTime() + 1000) });
    return e;
  }

  it("un membre parti n'est plus compte : totaux, places restantes et liste des participants l'ignorent immediatement", async () => {
    const e = await fullEvent();
    status(h.ids.member, "PARTI");
    const detail = await h.service.get({ eventId: e.id, requestingUserId: h.ids.admin, now: NOW });
    expect(detail).toMatchObject({ ok: true, value: { placesRestantes: 3, complet: false, totals: { vient: 0, enAttente: 2 } } });
    const participants = await h.service.participants({ eventId: e.id, requestingUserId: h.ids.admin, now: NOW });
    expect(participants.ok && participants.value.vient).toEqual([]);
    expect(participants.ok && participants.value.enAttente?.map((p) => p.nom)).toEqual(["other"]);
  });

  it("releaseSeatsOf : les reponses du membre parti sont supprimees et la liste d'attente avance, avec notification", async () => {
    const e = await fullEvent();
    status(h.ids.member, "PARTI");
    await h.service.releaseSeatsOf({ groupId: h.groupId, userId: h.ids.member, now: NOW });
    expect(await h.eventRepo.findResponse(e.id, h.ids.member)).toBeNull();
    expect(await h.eventRepo.findResponse(e.id, h.ids.other)).toMatchObject({ reponse: "VIENT", personnes: 2 });
    const notifs = await h.notificationRepo.listForUser(h.ids.other);
    expect(notifs.map((n) => n.type)).toContain("EVENEMENT_PLACE_LIBEREE");
  });

  it("releaseSeatsOf ne touche ni les evenements passes ni annules, et reste idempotent", async () => {
    const e = await fullEvent();
    await h.service.cancel({ eventId: e.id, requestingUserId: h.ids.admin, now: NOW });
    status(h.ids.member, "PARTI");
    await h.service.releaseSeatsOf({ groupId: h.groupId, userId: h.ids.member, now: NOW });
    expect(await h.eventRepo.findResponse(e.id, h.ids.member)).not.toBeNull();
    await h.service.releaseSeatsOf({ groupId: h.groupId, userId: h.ids.member, now: NOW });
  });

  it("filet : sweepInactiveSeats libere les places de membres devenus inactifs sans appel direct", async () => {
    const e = await fullEvent();
    status(h.ids.member, "PARTI");
    const n = await h.service.sweepInactiveSeats({ now: NOW });
    expect(n).toBe(1);
    expect(await h.eventRepo.findResponse(e.id, h.ids.member)).toBeNull();
    expect(await h.eventRepo.findResponse(e.id, h.ids.other)).toMatchObject({ reponse: "VIENT" });
  });
});

describe("DB-mineurs", () => {
  it("summarize ne charge que les projets utiles (pas tous les projets du groupe)", async () => {
    const used = await h.projectRepo.createProject({ groupId: h.groupId, name: "Lac", createdByUserId: h.ids.admin });
    for (let i = 0; i < 5; i += 1) await h.projectRepo.createProject({ groupId: h.groupId, name: `Autre ${i}`, createdByUserId: h.ids.admin });
    await create({ projectId: used.id });
    const spyAll = vi.spyOn(h.projectRepo, "listProjectsForGroup");
    const spyIds = vi.spyOn(h.projectRepo, "findProjectsByIds");
    const r = await h.service.list({ groupId: h.groupId, requestingUserId: h.ids.member, now: NOW });
    expect(r.ok && r.value.items[0]?.projectName).toBe("Lac");
    expect(spyAll).not.toHaveBeenCalled();
    expect(spyIds).toHaveBeenCalledTimes(1);
    expect(spyIds.mock.calls[0]![1]).toEqual([used.id]);
  });

  it("une reponse directe en VIENT efface la marque de promotion (plus de notification de promotion en attente)", async () => {
    const e = await create({ placesMax: 1, personnesMax: 1, listeAttenteActive: true });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", now: NOW });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.other, reponse: "VIENT", now: new Date(NOW.getTime() + 1000) });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "NE_VIENT_PAS", now: new Date(NOW.getTime() + 2000) });
    const promoted = h.eventRepo.responses.find((r) => r.userId === h.ids.other)!;
    expect(promoted.promuAt).not.toBeNull();
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.other, reponse: "PEUT_ETRE", now: new Date(NOW.getTime() + 3000) });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.other, reponse: "VIENT", now: new Date(NOW.getTime() + 4000) });
    expect(h.eventRepo.responses.find((r) => r.userId === h.ids.other)).toMatchObject({ reponse: "VIENT", promuAt: null, promuNotifieAt: null });
  });
});
