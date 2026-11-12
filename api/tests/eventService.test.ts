import { beforeEach, describe, expect, it } from "vitest";
import { EVENTS_MAX_PER_AUTHOR_PER_HOUR, PROPOSALS_MAX_PER_AUTHOR_PER_HOUR } from "../src/domain/eventService";
import { buildEventHarness, type EventHarness } from "./support/eventHarness";

const NOW = new Date("2026-10-19T10:00:00.000Z");
const START = new Date("2026-11-15T11:00:00.000Z");
const END = new Date("2026-11-15T14:00:00.000Z");
const hours = (n: number) => new Date(NOW.getTime() + n * 3_600_000);

let h: EventHarness;

beforeEach(async () => {
  h = await buildEventHarness();
});

const fields = (over: Record<string, unknown> = {}) => ({
  groupId: h.groupId,
  requestingUserId: h.ids.admin,
  titre: "Repas des anciens",
  categorie: "FETE" as const,
  startsAt: START,
  endsAt: END,
  lieu: "Salle des fetes",
  now: NOW,
  ...over,
});

async function createPublished(over: Record<string, unknown> = {}) {
  const r = await h.service.create(fields(over));
  if (!r.ok) throw new Error(`creation refusee : ${r.message}`);
  return r.value;
}

describe("creation : droits", () => {
  it("administrateur et moderateur actifs publient directement", async () => {
    const a = await h.service.create(fields());
    expect(a).toMatchObject({ ok: true, value: { status: "PUBLIE", organizerUserId: h.ids.admin, createdByUserId: h.ids.admin } });
    const m = await h.service.create(fields({ requestingUserId: h.ids.mod }));
    expect(m).toMatchObject({ ok: true, value: { status: "PUBLIE", organizerUserId: h.ids.mod } });
  });

  it("un membre simple ne cree pas : 403, mais il peut proposer", async () => {
    expect(await h.service.create(fields({ requestingUserId: h.ids.member }))).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await h.service.propose(fields({ requestingUserId: h.ids.member }))).toMatchObject({ ok: true, value: { status: "PROPOSE" } });
  });

  it("un administrateur ne « propose » pas : il publie", async () => {
    expect(await h.service.propose(fields())).toMatchObject({ ok: false, error: "FORBIDDEN" });
  });

  it("non-membre, membre en attente et suspendu sont refuses (creation et proposition)", async () => {
    for (const who of [h.ids.outsider, h.ids.pending]) {
      expect(await h.service.create(fields({ requestingUserId: who }))).toMatchObject({ ok: false, error: "FORBIDDEN" });
      expect(await h.service.propose(fields({ requestingUserId: who }))).toMatchObject({ ok: false, error: "FORBIDDEN" });
    }
    await h.moderationRepo.createSanction({ groupId: h.groupId, userId: h.ids.mod, niveau: "SUSPENSION", motif: "t", dureeJours: 7, sujetId: null, expireAt: new Date(NOW.getTime() + 7 * 86_400_000) } as never);
    expect(await h.service.create(fields({ requestingUserId: h.ids.mod }))).toMatchObject({ ok: false, error: "FORBIDDEN" });
    await h.moderationRepo.createSanction({ groupId: h.groupId, userId: h.ids.member, niveau: "SUSPENSION", motif: "t", dureeJours: 7, sujetId: null, expireAt: new Date(NOW.getTime() + 7 * 86_400_000) } as never);
    expect(await h.service.propose(fields({ requestingUserId: h.ids.member }))).toMatchObject({ ok: false, error: "FORBIDDEN" });
  });
});

describe("creation : valeurs par defaut et validation", () => {
  it("par defaut : inscription active, places illimitees, visibilite selon la categorie", async () => {
    const fete = await createPublished();
    expect(fete).toMatchObject({ inscriptionActive: true, placesMax: null, listeAttenteActive: false, visibiliteParticipants: "LISTE" });
    const reunion = await createPublished({ categorie: "REUNION" });
    expect(reunion.visibiliteParticipants).toBe("NOMBRE");
    const explicite = await createPublished({ categorie: "REUNION", visibiliteParticipants: "LISTE" });
    expect(explicite.visibiliteParticipants).toBe("LISTE");
  });

  it("refuse les entrees invalides avec INVALID_INPUT typee (jamais une exception)", async () => {
    const bad: Array<Record<string, unknown>> = [
      { titre: "   " },
      { titre: "a".repeat(121) },
      { titre: "a\u0000b" },
      { titre: "a\ud800" },
      { titre: "a\nATTENDEE:x" },
      { lieu: "x".repeat(201) },
      { lieu: "a\u0000" },
      { description: "a\u0000" },
      { description: "x".repeat(5001) },
      { startsAt: NOW },
      { startsAt: new Date(NOW.getTime() - 1) },
      { endsAt: START },
      { endsAt: new Date(START.getTime() - 1) },
      { placesMax: 0 },
      { placesMax: -1 },
      { repondreAvant: new Date(START.getTime() + 1) },
      { repondreAvant: NOW },
      { listeAttenteActive: true },
      { inscriptionActive: false, placesMax: 5 },
      { categorie: "BAL" },
      { visibiliteParticipants: "TOUS" },
      { startsAt: new Date("nope") },
    ];
    for (const over of bad) {
      const r = await h.service.create(fields(over));
      expect(r, JSON.stringify(over)).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    }
    expect(h.eventRepo.events).toHaveLength(0);
  });

  it("le titre est nettoye (espaces), le lieu vide devient null", async () => {
    const e = await createPublished({ titre: "  Repas  ", lieu: "   " });
    expect(e.titre).toBe("Repas");
    expect(e.lieu).toBeNull();
  });

  it("projet : d'un autre groupe ou inconnu -> NOT_FOUND ; clos -> PROJECT_CLOSED ; ouvert -> rattache", async () => {
    const other = await h.groupRepo.createGroup({ name: "Autre" });
    const foreign = await h.projectRepo.createProject({ groupId: other.id, name: "P", createdByUserId: h.ids.admin });
    expect(await h.service.create(fields({ projectId: foreign.id }))).toMatchObject({ ok: false, error: "NOT_FOUND" });
    expect(await h.service.create(fields({ projectId: "inconnu" }))).toMatchObject({ ok: false, error: "NOT_FOUND" });
    const project = await h.projectRepo.createProject({ groupId: h.groupId, name: "Lac", createdByUserId: h.ids.admin });
    expect(await h.service.create(fields({ projectId: project.id }))).toMatchObject({ ok: true, value: { projectId: project.id } });
    await h.projectRepo.closeProjectIfOpen(project.id, h.ids.admin, NOW);
    expect(await h.service.create(fields({ projectId: project.id }))).toMatchObject({ ok: false, error: "PROJECT_CLOSED" });
    expect(await h.service.propose(fields({ requestingUserId: h.ids.member, projectId: project.id }))).toMatchObject({ ok: false, error: "PROJECT_CLOSED" });
  });

  it("plafond de debit : creations par auteur et par heure (fenetre glissante), propositions plus strictes", async () => {
    for (let i = 0; i < EVENTS_MAX_PER_AUTHOR_PER_HOUR; i++) await createPublished();
    expect(await h.service.create(fields())).toMatchObject({ ok: false, error: "TOO_MANY_EVENTS" });
    // une heure plus tard, la fenetre est vide
    expect(await h.service.create(fields({ now: hours(1.01), startsAt: new Date(START.getTime() + 86_400_000), endsAt: null }))).toMatchObject({ ok: true });
    for (let i = 0; i < PROPOSALS_MAX_PER_AUTHOR_PER_HOUR; i++) {
      expect(await h.service.propose(fields({ requestingUserId: h.ids.member }))).toMatchObject({ ok: true });
    }
    expect(await h.service.propose(fields({ requestingUserId: h.ids.member }))).toMatchObject({ ok: false, error: "TOO_MANY_EVENTS" });
    // un autre auteur n'est pas touche
    expect(await h.service.propose(fields({ requestingUserId: h.ids.other }))).toMatchObject({ ok: true });
  });
});

describe("propositions : visibilite, validation, refus (R-1087 a R-1089)", () => {
  async function proposed() {
    const r = await h.service.propose(fields({ requestingUserId: h.ids.member, titre: "Marche de Noel" }));
    if (!r.ok) throw new Error(r.message);
    return r.value;
  }

  it("visible de son auteur et des gestionnaires seulement (get et listes)", async () => {
    const p = await proposed();
    for (const who of [h.ids.member, h.ids.admin, h.ids.mod]) {
      expect(await h.service.get({ eventId: p.id, requestingUserId: who, now: NOW })).toMatchObject({ ok: true, value: { status: "EN_ATTENTE_VALIDATION" } });
    }
    expect(await h.service.get({ eventId: p.id, requestingUserId: h.ids.other, now: NOW })).toMatchObject({ ok: false, error: "NOT_FOUND" });
    const props = async (who: string) => (await h.service.list({ groupId: h.groupId, requestingUserId: who, section: "PROPOSITIONS", now: NOW }));
    expect((await props(h.ids.admin)).ok && (await props(h.ids.admin)).ok).toBe(true);
    const listOf = async (who: string) => {
      const r = await props(who);
      return r.ok ? r.value.items.map((i) => i.event.id) : null;
    };
    expect(await listOf(h.ids.admin)).toEqual([p.id]);
    expect(await listOf(h.ids.member)).toEqual([p.id]);
    expect(await listOf(h.ids.other)).toEqual([]);
    // pas dans l'agenda public tant qu'elle n'est pas validee
    const agenda = await h.service.list({ groupId: h.groupId, requestingUserId: h.ids.admin, now: NOW });
    expect(agenda.ok && agenda.value.items).toEqual([]);
    expect(await h.service.nextForUne({ groupId: h.groupId, requestingUserId: h.ids.admin, now: NOW })).toMatchObject({ ok: true, value: null });
  });

  it("valider : l'evenement est publie et le proposant en devient l'organisateur ; seuls admin/mod valident", async () => {
    const p = await proposed();
    expect(await h.service.validate({ eventId: p.id, requestingUserId: h.ids.member, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await h.service.validate({ eventId: p.id, requestingUserId: h.ids.other, now: NOW })).toMatchObject({ ok: false, error: "NOT_FOUND" });
    const ok = await h.service.validate({ eventId: p.id, requestingUserId: h.ids.mod, now: NOW });
    expect(ok).toMatchObject({ ok: true, value: { status: "PUBLIE", organizerUserId: h.ids.member, createdByUserId: h.ids.member } });
    // devient visible de tous
    expect(await h.service.get({ eventId: p.id, requestingUserId: h.ids.other, now: NOW })).toMatchObject({ ok: true });
    // l'organisateur peut desormais gerer le sien
    expect(await h.service.cancel({ eventId: p.id, requestingUserId: h.ids.member, motif: "Pluie", now: NOW })).toMatchObject({ ok: true });
    // double decision
    expect(await h.service.validate({ eventId: p.id, requestingUserId: h.ids.admin, now: NOW })).toMatchObject({ ok: false, error: "ALREADY_DECIDED" });
  });

  it("refuser : motif obligatoire, la proposition reste visible de son auteur avec le motif", async () => {
    const p = await proposed();
    expect(await h.service.refuse({ eventId: p.id, requestingUserId: h.ids.admin, motif: "   ", now: NOW })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    expect(await h.service.refuse({ eventId: p.id, requestingUserId: h.ids.admin, motif: "x".repeat(501), now: NOW })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    expect(await h.service.refuse({ eventId: p.id, requestingUserId: h.ids.member, motif: "non", now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await h.service.refuse({ eventId: p.id, requestingUserId: h.ids.admin, motif: "Date deja prise", now: NOW })).toMatchObject({
      ok: true,
      value: { status: "REFUSE", motifRefus: "Date deja prise" },
    });
    expect(await h.service.get({ eventId: p.id, requestingUserId: h.ids.member, now: NOW })).toMatchObject({ ok: true, value: { status: "REFUSE" } });
    expect(await h.service.get({ eventId: p.id, requestingUserId: h.ids.other, now: NOW })).toMatchObject({ ok: false, error: "NOT_FOUND" });
    expect(await h.service.validate({ eventId: p.id, requestingUserId: h.ids.admin, now: NOW })).toMatchObject({ ok: false, error: "ALREADY_DECIDED" });
  });

  it("on ne valide pas une proposition deja passee ; le proposant parti n'est pas fait organisateur", async () => {
    const p = await proposed();
    expect(await h.service.validate({ eventId: p.id, requestingUserId: h.ids.admin, now: new Date(END.getTime() + 1000) })).toMatchObject({ ok: false, error: "NOT_EDITABLE" });
    await h.groupRepo.updateMembershipStatus((await h.groupRepo.findMembership(h.ids.member, h.groupId, NOW))!.id, "PARTI");
    const ok = await h.service.validate({ eventId: p.id, requestingUserId: h.ids.admin, now: NOW });
    expect(ok).toMatchObject({ ok: true, value: { organizerUserId: h.ids.admin } });
  });

  it("l'auteur peut corriger sa proposition en attente, pas celle des autres", async () => {
    const p = await proposed();
    expect(await h.service.update({ eventId: p.id, requestingUserId: h.ids.member, titre: "Marche de Noel 2026", now: NOW })).toMatchObject({ ok: true, value: { titre: "Marche de Noel 2026" } });
    expect(await h.service.update({ eventId: p.id, requestingUserId: h.ids.other, titre: "x", now: NOW })).toMatchObject({ ok: false, error: "NOT_FOUND" });
  });
});

describe("modification et annulation", () => {
  it("droits : admin, moderateur, organisateur ; pas un autre membre", async () => {
    const e = await createPublished({ requestingUserId: h.ids.mod });
    expect(await h.service.update({ eventId: e.id, requestingUserId: h.ids.member, titre: "x", now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, titre: "Nouveau", now: NOW })).toMatchObject({ ok: true });
    expect(await h.service.update({ eventId: e.id, requestingUserId: h.ids.mod, titre: "Encore", now: NOW })).toMatchObject({ ok: true });
    expect(await h.service.cancel({ eventId: e.id, requestingUserId: h.ids.member, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await h.service.update({ eventId: e.id, requestingUserId: h.ids.outsider, titre: "x", now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
  });

  it("modifier sans rien changer ne touche pas a l'evenement (pas de revision, pas de notification)", async () => {
    const e = await createPublished();
    const r = await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, titre: e.titre, startsAt: e.startsAt, lieu: e.lieu, now: hours(1) });
    expect(r).toMatchObject({ ok: true, value: { noticeRevision: 1 } });
    expect(h.eventRepo.events[0]!.updatedAt).toEqual(NOW);
  });

  it("date, heure ou lieu : revision +1 avec le detail ; titre ou description : aucune revision", async () => {
    const e = await createPublished();
    await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, titre: "Autre titre", description: "d", placesMax: 50, now: hours(1) });
    expect(h.eventRepo.events[0]!.noticeRevision).toBe(1);
    await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, startsAt: new Date("2026-11-15T09:00:00Z"), endsAt: END, now: hours(2) });
    expect(h.eventRepo.events[0]).toMatchObject({ noticeRevision: 2, noticeKind: "MODIFIE", noticeDetail: { changes: ["Nouvelle heure : 10 h"], actorUserId: h.ids.admin } });
  });

  it("deplacer l'evenement replanifie le rappel sur la nouvelle date", async () => {
    const e = await createPublished();
    expect(h.eventRepo.events[0]!.rappelAt).toEqual(new Date("2026-11-14T17:00:00.000Z"));
    await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, startsAt: new Date("2026-11-20T11:00:00Z"), endsAt: new Date("2026-11-20T13:00:00Z"), now: hours(1) });
    expect(h.eventRepo.events[0]!.rappelAt).toEqual(new Date("2026-11-19T17:00:00.000Z"));
    expect(h.scheduler.reminders.at(-1)).toEqual({ eventId: e.id, at: new Date("2026-11-19T17:00:00.000Z") });
  });

  it("validation a la modification : fin avant debut, limite sous le nombre d'inscrits, debut dans le passe", async () => {
    const e = await createPublished({ placesMax: 5 });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", personnes: 3, now: NOW });
    const upd = (over: Record<string, unknown>) => h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, now: hours(1), ...over });
    expect(await upd({ endsAt: new Date(START.getTime() - 1) })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    expect(await upd({ placesMax: 2 })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    expect(await upd({ placesMax: 3 })).toMatchObject({ ok: true });
    expect(await upd({ startsAt: NOW, endsAt: null })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    expect(await upd({ inscriptionActive: false, placesMax: null })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
  });

  it("un evenement termine ou annule ne se modifie plus ; projet clos refuse la modification", async () => {
    const e = await createPublished();
    expect(await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, titre: "x", now: new Date(END.getTime()) })).toMatchObject({ ok: false, error: "NOT_EDITABLE" });
    await h.service.cancel({ eventId: e.id, requestingUserId: h.ids.admin, now: NOW });
    expect(await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, titre: "x", now: NOW })).toMatchObject({ ok: false, error: "NOT_EDITABLE" });
    const project = await h.projectRepo.createProject({ groupId: h.groupId, name: "Lac", createdByUserId: h.ids.admin });
    const inProject = await createPublished({ projectId: project.id });
    await h.projectRepo.closeProjectIfOpen(project.id, h.ids.admin, NOW);
    expect(await h.service.update({ eventId: inProject.id, requestingUserId: h.ids.admin, titre: "x", now: NOW })).toMatchObject({ ok: false, error: "PROJECT_CLOSED" });
  });

  it("annuler : motif facultatif, reste visible « Annule », plus de reponses, plus de rappel ; deux fois -> 409", async () => {
    const e = await createPublished();
    expect(await h.service.cancel({ eventId: e.id, requestingUserId: h.ids.admin, motif: "x".repeat(501), now: NOW })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    const c = await h.service.cancel({ eventId: e.id, requestingUserId: h.ids.admin, motif: "Orage", now: NOW });
    expect(c).toMatchObject({ ok: true, value: { status: "ANNULE", motifAnnulation: "Orage", annuleAt: NOW, rappelAt: null } });
    expect(await h.service.get({ eventId: e.id, requestingUserId: h.ids.other, now: NOW })).toMatchObject({ ok: true, value: { status: "ANNULE", canRespond: false } });
    expect(await h.service.respond({ eventId: e.id, requestingUserId: h.ids.other, reponse: "VIENT", now: NOW })).toMatchObject({ ok: false, error: "NOT_PUBLISHED" });
    expect(await h.service.cancel({ eventId: e.id, requestingUserId: h.ids.admin, now: NOW })).toMatchObject({ ok: false, error: "ALREADY_CANCELLED" });
    const agenda = await h.service.list({ groupId: h.groupId, requestingUserId: h.ids.other, now: NOW });
    expect(agenda.ok && agenda.value.items.map((i) => i.status)).toEqual(["ANNULE"]);
    expect(await h.service.nextForUne({ groupId: h.groupId, requestingUserId: h.ids.other, now: NOW })).toMatchObject({ ok: true, value: null });
  });

  it("on n'annule pas un evenement termine", async () => {
    const e = await createPublished();
    expect(await h.service.cancel({ eventId: e.id, requestingUserId: h.ids.admin, now: END })).toMatchObject({ ok: false, error: "NOT_EDITABLE" });
  });
});

describe("reponses : droits et fenetre (R-1055, R-1059)", () => {
  it("un membre actif repond, la reponse est modifiable ; non-membre, en attente, suspendu refuses", async () => {
    const e = await createPublished();
    expect(await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", personnes: 2, now: NOW })).toMatchObject({
      ok: true,
      value: { maReponse: { reponse: "VIENT", personnes: 2 }, totals: { vient: 2 } },
    });
    expect(await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "PEUT_ETRE", now: hours(1) })).toMatchObject({
      ok: true,
      value: { maReponse: { reponse: "PEUT_ETRE", personnes: 1 }, totals: { vient: 0, peutEtre: 1 } },
    });
    expect(h.eventRepo.responses.filter((r) => r.userId === h.ids.member)).toHaveLength(1);
    for (const who of [h.ids.outsider, h.ids.pending]) {
      expect(await h.service.respond({ eventId: e.id, requestingUserId: who, reponse: "VIENT", now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    }
    await h.moderationRepo.createSanction({ groupId: h.groupId, userId: h.ids.other, niveau: "SUSPENSION", motif: "t", dureeJours: 7, sujetId: null, expireAt: new Date(NOW.getTime() + 7 * 86_400_000) } as never);
    expect(await h.service.respond({ eventId: e.id, requestingUserId: h.ids.other, reponse: "VIENT", now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
  });

  it("nombre de personnes : 1 par defaut, 1 a 20, sinon INVALID_INPUT", async () => {
    const e = await createPublished();
    const r = await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", now: NOW });
    expect(r).toMatchObject({ ok: true, value: { maReponse: { personnes: 1 } } });
    for (const bad of [0, 21, -1, 1.5, Number.NaN]) {
      expect(await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", personnes: bad, now: NOW })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    }
    expect(await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "BOF" as never, now: NOW })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
  });

  it("jusqu'au debut : startsAt - 1 ms accepte, startsAt == now refuse", async () => {
    const e = await createPublished();
    const before = await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", now: new Date(START.getTime() - 1) });
    expect(before.ok).toBe(true);
    expect(await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "NE_VIENT_PAS", now: START })).toMatchObject({ ok: false, error: "RESPONSES_CLOSED" });
  });

  it("avec une date limite : repondreAvant - 1 ms accepte, repondreAvant == now refuse", async () => {
    const limit = new Date("2026-11-10T12:00:00.000Z");
    const e = await createPublished({ repondreAvant: limit });
    expect((await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", now: new Date(limit.getTime() - 1) })).ok).toBe(true);
    expect(await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "PEUT_ETRE", now: limit })).toMatchObject({ ok: false, error: "RESPONSES_CLOSED" });
    expect(h.eventRepo.responses[0]!.reponse).toBe("VIENT");
  });

  it("sans inscription : REGISTRATION_DISABLED", async () => {
    const e = await createPublished({ inscriptionActive: false });
    expect(await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", now: NOW })).toMatchObject({ ok: false, error: "REGISTRATION_DISABLED" });
  });

  it("une proposition ne recoit pas de reponse (invisible pour les autres, NOT_PUBLISHED pour l'auteur)", async () => {
    const p = await h.service.propose(fields({ requestingUserId: h.ids.member }));
    if (!p.ok) throw new Error();
    expect(await h.service.respond({ eventId: p.value.id, requestingUserId: h.ids.other, reponse: "VIENT", now: NOW })).toMatchObject({ ok: false, error: "NOT_FOUND" });
    expect(await h.service.respond({ eventId: p.value.id, requestingUserId: h.ids.member, reponse: "VIENT", now: NOW })).toMatchObject({ ok: false, error: "NOT_PUBLISHED" });
  });
});

describe("places et liste d'attente (service)", () => {
  it("complet sans liste d'attente : EVENT_FULL ; avec : liste d'attente puis promotion et notification au desistement", async () => {
    const full = await createPublished({ placesMax: 2 });
    await h.service.respond({ eventId: full.id, requestingUserId: h.ids.member, reponse: "VIENT", personnes: 2, now: NOW });
    expect(await h.service.respond({ eventId: full.id, requestingUserId: h.ids.other, reponse: "VIENT", now: NOW })).toMatchObject({ ok: false, error: "EVENT_FULL" });

    const e = await createPublished({ placesMax: 2, listeAttenteActive: true });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", personnes: 2, now: NOW });
    const waiting = await h.service.respond({ eventId: e.id, requestingUserId: h.ids.other, reponse: "VIENT", personnes: 2, now: hours(1) });
    expect(waiting).toMatchObject({ ok: true, value: { maReponse: { reponse: "EN_ATTENTE", positionAttente: 1 }, complet: true } });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.third, reponse: "VIENT", now: hours(2) });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "NE_VIENT_PAS", now: hours(3) });
    const rows = h.eventRepo.responses.filter((r) => r.eventId === e.id);
    expect(rows.find((r) => r.userId === h.ids.other)).toMatchObject({ reponse: "VIENT", promuAt: hours(3) });
    expect(rows.find((r) => r.userId === h.ids.third)).toMatchObject({ reponse: "EN_ATTENTE" });
    const typesOf = async (id: string) => (await h.notificationRepo.listForUser(id)).map((n) => n.type);
    expect(await typesOf(h.ids.other)).toContain("EVENEMENT_PLACE_LIBEREE");
    expect(await typesOf(h.ids.third)).not.toContain("EVENEMENT_PLACE_LIBEREE");
  });

  it("hausse de limite : la file avance et les promus sont notifies", async () => {
    const e = await createPublished({ placesMax: 1, listeAttenteActive: true });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", now: NOW });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.other, reponse: "VIENT", now: hours(1) });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.third, reponse: "VIENT", now: hours(2) });
    await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, placesMax: 3, now: hours(3) });
    const rows = h.eventRepo.responses.filter((r) => r.eventId === e.id);
    expect(rows.map((r) => r.reponse)).toEqual(["VIENT", "VIENT", "VIENT"]);
    for (const who of [h.ids.other, h.ids.third]) {
      expect((await h.notificationRepo.listForUser(who)).filter((n) => n.type === "EVENEMENT_PLACE_LIBEREE")).toHaveLength(1);
    }
  });

  it("reduction du nombre de personnes d'un inscrit : promotion", async () => {
    const e = await createPublished({ placesMax: 3, listeAttenteActive: true });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", personnes: 3, now: NOW });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.other, reponse: "VIENT", personnes: 2, now: hours(1) });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", personnes: 1, now: hours(2) });
    expect(h.eventRepo.responses.find((r) => r.userId === h.ids.other)).toMatchObject({ reponse: "VIENT", personnes: 2 });
  });

  it("une personne qui ne tiendra jamais est refusee, la liste d'attente ne se desactive pas tant qu'elle est occupee", async () => {
    const e = await createPublished({ placesMax: 2, listeAttenteActive: true });
    expect(await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", personnes: 3, now: NOW })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", personnes: 2, now: NOW });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.other, reponse: "VIENT", now: hours(1) });
    expect(await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, listeAttenteActive: false, now: hours(2) })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
  });

  it("places restantes calculees (et jamais negatives)", async () => {
    const e = await createPublished({ placesMax: 5 });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", personnes: 3, now: NOW });
    expect(await h.service.get({ eventId: e.id, requestingUserId: h.ids.other, now: NOW })).toMatchObject({ ok: true, value: { placesRestantes: 2, complet: false } });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.other, reponse: "VIENT", personnes: 2, now: NOW });
    expect(await h.service.get({ eventId: e.id, requestingUserId: h.ids.other, now: NOW })).toMatchObject({ ok: true, value: { placesRestantes: 0, complet: true } });
  });
});

describe("visibilite des participants", () => {
  async function withResponses(visibilite: "LISTE" | "NOMBRE") {
    const e = await createPublished({ visibiliteParticipants: visibilite, placesMax: 10 });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", personnes: 2, now: NOW });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.other, reponse: "PEUT_ETRE", now: NOW });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.third, reponse: "NE_VIENT_PAS", now: NOW });
    return e;
  }

  it("LISTE : un membre voit les noms des « Je viens » et « Peut-etre », pas les « Non » ni la file", async () => {
    const e = await withResponses("LISTE");
    const r = await h.service.participants({ eventId: e.id, requestingUserId: h.ids.third, now: NOW });
    expect(r).toMatchObject({
      ok: true,
      value: { vient: [{ nom: "member", personnes: 2 }], peutEtre: [{ nom: "other" }], enAttente: null, neVientPas: null, totals: { vient: 2, peutEtre: 1 } },
    });
  });

  it("NOMBRE : un simple membre ne recoit AUCUN nom (ni dans la reponse, ni dans le JSON serialise) ; les organisateurs voient tout", async () => {
    const e = await withResponses("NOMBRE");
    const r = await h.service.participants({ eventId: e.id, requestingUserId: h.ids.other, now: NOW });
    expect(r).toMatchObject({ ok: true, value: { vient: null, peutEtre: null, enAttente: null, neVientPas: null, totals: { vient: 2, peutEtre: 1 } } });
    const json = JSON.stringify(r);
    for (const secret of ["member", "third", h.ids.member, h.ids.third]) expect(json).not.toContain(secret);
    const detail = await h.service.get({ eventId: e.id, requestingUserId: h.ids.other, now: NOW });
    expect(JSON.stringify(detail)).not.toContain(h.ids.member);
    const admin = await h.service.participants({ eventId: e.id, requestingUserId: h.ids.admin, now: NOW });
    expect(admin).toMatchObject({ ok: true, value: { vient: [{ nom: "member" }], peutEtre: [{ nom: "other" }], neVientPas: [{ nom: "third" }], enAttente: [] } });
  });

  it("NOMBRE : l'organisateur membre simple voit les noms de son evenement", async () => {
    const p = await h.service.propose(fields({ requestingUserId: h.ids.member, categorie: "REUNION" }));
    if (!p.ok) throw new Error();
    await h.service.validate({ eventId: p.value.id, requestingUserId: h.ids.admin, now: NOW });
    await h.service.respond({ eventId: p.value.id, requestingUserId: h.ids.other, reponse: "VIENT", now: NOW });
    expect(await h.service.participants({ eventId: p.value.id, requestingUserId: h.ids.member, now: NOW })).toMatchObject({ ok: true, value: { vient: [{ nom: "other" }] } });
    expect(await h.service.participants({ eventId: p.value.id, requestingUserId: h.ids.third, now: NOW })).toMatchObject({ ok: true, value: { vient: null } });
  });

  it("non-membre et membre en attente refuses", async () => {
    const e = await withResponses("LISTE");
    for (const who of [h.ids.outsider, h.ids.pending]) {
      expect(await h.service.participants({ eventId: e.id, requestingUserId: who, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    }
  });
});

describe("agenda : listes, filtres, isolement entre groupes", () => {
  it("a venir (chronologique), passes (recents d'abord), mois, filtres projet et categorie", async () => {
    const project = await h.projectRepo.createProject({ groupId: h.groupId, name: "Lac", createdByUserId: h.ids.admin });
    const nov = await createPublished({ titre: "Novembre", startsAt: new Date("2026-11-15T11:00:00Z"), endsAt: null, projectId: project.id, categorie: "CHANTIER" });
    const dec = await createPublished({ titre: "Decembre", startsAt: new Date("2026-12-05T11:00:00Z"), endsAt: null, categorie: "REUNION" });
    await h.eventRepo.create({
      groupId: h.groupId, projectId: null, organizerUserId: h.ids.admin, createdByUserId: h.ids.admin, titre: "Passe", description: null, categorie: "FETE",
      startsAt: new Date("2026-10-01T10:00:00Z"), endsAt: new Date("2026-10-01T12:00:00Z"), lieu: null, inscriptionActive: true, placesMax: null, repondreAvant: null,
      listeAttenteActive: false, visibiliteParticipants: "LISTE", personnesMax: 5, status: "PUBLIE", rappelAt: null, now: NOW,
    });
    const titles = async (input: Record<string, unknown>) => {
      const r = await h.service.list({ groupId: h.groupId, requestingUserId: h.ids.member, now: NOW, ...input });
      return r.ok ? r.value.items.map((i) => i.event.titre) : r;
    };
    expect(await titles({})).toEqual(["Novembre", "Decembre"]);
    expect(await titles({ section: "PASSES" })).toEqual(["Passe"]);
    expect(await titles({ section: "MOIS", month: { year: 2026, month: 11 } })).toEqual(["Novembre"]);
    expect(await titles({ section: "MOIS", month: { year: 2026, month: 12 } })).toEqual(["Decembre"]);
    expect(await titles({ projectId: project.id })).toEqual(["Novembre"]);
    expect(await titles({ categorie: "REUNION" })).toEqual(["Decembre"]);
    expect(nov.id).not.toBe(dec.id);
  });

  it("MOIS exige un mois valide ; filtre projet inconnu -> NOT_FOUND ; pagination bornee", async () => {
    expect(await h.service.list({ groupId: h.groupId, requestingUserId: h.ids.member, section: "MOIS", now: NOW })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    for (const month of [{ year: 2026, month: 13 }, { year: 2026, month: 0 }, { year: 1999, month: 5 }, { year: 2026, month: 1.5 }]) {
      expect(await h.service.list({ groupId: h.groupId, requestingUserId: h.ids.member, section: "MOIS", month, now: NOW })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    }
    expect(await h.service.list({ groupId: h.groupId, requestingUserId: h.ids.member, projectId: "nope", now: NOW })).toMatchObject({ ok: false, error: "NOT_FOUND" });
    const big = await h.service.list({ groupId: h.groupId, requestingUserId: h.ids.member, limit: 100000, offset: -5, now: NOW });
    expect(big).toMatchObject({ ok: true, value: { limit: 50, offset: 0 } });
    const month = await h.service.list({ groupId: h.groupId, requestingUserId: h.ids.member, section: "MOIS", month: { year: 2026, month: 11 }, limit: 100000, now: NOW });
    expect(month).toMatchObject({ ok: true, value: { limit: 200 } });
  });

  it("aucune fuite entre groupes : lecture, liste, reponse, participants, ics, validation", async () => {
    const e = await createPublished();
    const otherGroup = await h.groupRepo.createGroup({ name: "Voisins" });
    const stranger = await h.addUser("outsider", "ADMINISTRATEUR", "ACTIF", otherGroup.id);
    expect(await h.service.get({ eventId: e.id, requestingUserId: stranger, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await h.service.list({ groupId: h.groupId, requestingUserId: stranger, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await h.service.respond({ eventId: e.id, requestingUserId: stranger, reponse: "VIENT", now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await h.service.participants({ eventId: e.id, requestingUserId: stranger, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await h.service.ics({ eventId: e.id, requestingUserId: stranger, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await h.service.update({ eventId: e.id, requestingUserId: stranger, titre: "x", now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await h.service.cancel({ eventId: e.id, requestingUserId: stranger, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    // et l'agenda de l'autre groupe ne contient rien du notre
    const theirs = await h.service.list({ groupId: otherGroup.id, requestingUserId: stranger, now: NOW });
    expect(theirs).toMatchObject({ ok: true, value: { items: [], total: 0 } });
    expect(await h.service.nextForUne({ groupId: otherGroup.id, requestingUserId: stranger, now: NOW })).toMatchObject({ ok: true, value: null });
  });

  it("prochain evenement : le plus proche non termine, en cours compris, jamais un annule ni une proposition", async () => {
    await createPublished({ titre: "Plus tard", startsAt: new Date("2026-12-01T10:00:00Z"), endsAt: null });
    const sooner = await createPublished({ titre: "Bientot", startsAt: new Date("2026-11-02T10:00:00Z"), endsAt: null });
    const next = await h.service.nextForUne({ groupId: h.groupId, requestingUserId: h.ids.member, now: NOW });
    expect(next).toMatchObject({ ok: true, value: { event: { titre: "Bientot" } } });
    await h.service.cancel({ eventId: sooner.id, requestingUserId: h.ids.admin, now: NOW });
    expect(await h.service.nextForUne({ groupId: h.groupId, requestingUserId: h.ids.member, now: NOW })).toMatchObject({ ok: true, value: { event: { titre: "Plus tard" } } });
    // en cours : startsAt <= now < fin
    expect(await h.service.nextForUne({ groupId: h.groupId, requestingUserId: h.ids.member, now: new Date("2026-12-01T11:00:00Z") })).toMatchObject({ ok: true, value: { event: { titre: "Plus tard" }, status: "EN_COURS" } });
    expect(await h.service.nextForUne({ groupId: h.groupId, requestingUserId: h.ids.outsider, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
  });
});

describe("fichier .ics (service)", () => {
  it("genere un calendrier pour un evenement publie ou annule, refuse une proposition", async () => {
    const e = await createPublished({ titre: "Repas, des anciens; ete" });
    const r = await h.service.ics({ eventId: e.id, requestingUserId: h.ids.member, now: NOW });
    expect(r).toMatchObject({ ok: true, value: { filename: "repas-des-anciens-ete.ics" } });
    if (r.ok) {
      expect(r.value.content).toContain("SUMMARY:Repas\\, des anciens\\; ete");
      expect(r.value.content).toContain(`UID:${e.id}@laccord`);
      expect(r.value.content).toContain("URL:http://localhost:3000/groupes/");
    }
    const p = await h.service.propose(fields({ requestingUserId: h.ids.member }));
    if (!p.ok) throw new Error();
    expect(await h.service.ics({ eventId: p.value.id, requestingUserId: h.ids.member, now: NOW })).toMatchObject({ ok: false, error: "NOT_PUBLISHED" });
    expect(await h.service.ics({ eventId: p.value.id, requestingUserId: h.ids.other, now: NOW })).toMatchObject({ ok: false, error: "NOT_FOUND" });
  });
});
