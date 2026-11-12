import { beforeEach, describe, expect, it } from "vitest";
import { NOTICE_CLAIM_RETRY_MS, PROMOTION_RETRY_MS, REMINDER_CLAIM_RETRY_MS } from "../src/domain/eventNotifier";
import { buildEventHarness, type EventHarness } from "./support/eventHarness";

const NOW = new Date("2026-10-19T10:00:00.000Z");
const START = new Date("2026-11-15T11:00:00.000Z"); // 12 h a Paris
const END = new Date("2026-11-15T14:00:00.000Z");
const REMINDER = new Date("2026-11-14T17:00:00.000Z"); // la veille, 18 h a Paris
const minutes = (base: Date, n: number) => new Date(base.getTime() + n * 60_000);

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

async function published(over: Record<string, unknown> = {}) {
  const r = await h.service.create(fields(over));
  if (!r.ok) throw new Error(r.message);
  return r.value;
}

const typesOf = async (userId: string) => (await h.notificationRepo.listForUser(userId)).map((n) => n.type);
const notifOf = async (userId: string, type: string) => (await h.notificationRepo.listForUser(userId)).filter((n) => n.type === type);

describe("publication : qui est notifie", () => {
  it("les membres actifs concernes, jamais l'organisateur, ni l'attente, ni le non-membre, ni le suspendu", async () => {
    await h.moderationRepo.createSanction({ groupId: h.groupId, userId: h.ids.third, niveau: "SUSPENSION", motif: "t", dureeJours: 7, sujetId: null, expireAt: new Date(NOW.getTime() + 7 * 86_400_000) } as never);
    await published();
    expect(await typesOf(h.ids.admin)).toEqual([]);
    for (const who of [h.ids.mod, h.ids.member, h.ids.other]) expect(await typesOf(who)).toEqual(["EVENEMENT_PUBLIE"]);
    for (const who of [h.ids.pending, h.ids.outsider, h.ids.third]) expect(await typesOf(who)).toEqual([]);
    const [n] = await notifOf(h.ids.member, "EVENEMENT_PUBLIE");
    expect(n).toMatchObject({ titre: "Nouvel événement : Repas des anciens, dimanche 15 novembre à 12 h.", important: false });
    expect(n!.lienUrl).toBe(`/groupes/${h.groupId}/evenements/${h.eventRepo.events[0]!.id}`);
    expect(h.eventRepo.events[0]).toMatchObject({ noticedRevision: 1, noticeClaimedAt: null });
  });

  it("rejouer la diffusion (tache, balayage) ne cree aucun doublon ni second e-mail", async () => {
    const e = await published();
    await h.notificationRepo.upsertPreference(h.ids.member, "TOUTES", NOW);
    const before = h.notificationRepo.notifications.length;
    expect(await h.notifier.deliverNotice({ eventId: e.id, now: minutes(NOW, 1) })).toEqual({ delivered: false });
    await h.notifier.sweepDue({ now: minutes(NOW, 60) });
    expect(h.notificationRepo.notifications.length).toBe(before);
  });

  it("reprise apres crash entre revendication et emission : le balayage termine sans doublon", async () => {
    const e = await published();
    // simulation : l'avis est de nouveau « en cours » (revendique, jamais termine), une notification existe deja pour member
    const ev = h.eventRepo.events[0]!;
    ev.noticedRevision = 0;
    ev.noticeClaimedAt = NOW;
    const memberCount = (await notifOf(h.ids.member, "EVENEMENT_PUBLIE")).length;
    // tant que la revendication est recente : rien
    expect((await h.notifier.sweepDue({ now: minutes(NOW, 5) })).notices).toBe(0);
    // revendication expiree : le balayage reprend
    expect((await h.notifier.sweepDue({ now: new Date(NOW.getTime() + NOTICE_CLAIM_RETRY_MS + 1) })).notices).toBe(1);
    expect((await notifOf(h.ids.member, "EVENEMENT_PUBLIE")).length).toBe(memberCount);
    expect(h.eventRepo.events.find((x) => x.id === e.id)!.noticedRevision).toBe(1);
    expect(h.mail.sent.filter((m) => m.to === "member@example.test")).toHaveLength(0);
  });

  it("echec total d'emission : l'evenement reste cree, la revendication est liberee, une relance est planifiee puis le balayage reussit", async () => {
    for (const id of [h.ids.admin, h.ids.mod, h.ids.member, h.ids.other, h.ids.third]) h.notificationRepo.failForUserIds.add(id);
    const e = await published();
    expect(h.eventRepo.events).toHaveLength(1);
    expect(h.eventRepo.events[0]).toMatchObject({ noticedRevision: 0, noticeClaimedAt: null });
    expect(h.scheduler.notices).toEqual([{ eventId: e.id, at: minutes(NOW, 0.5) }]);
    h.notificationRepo.failForUserIds.clear();
    expect((await h.notifier.sweepDue({ now: minutes(NOW, 1) })).notices).toBe(1);
    expect(await typesOf(h.ids.member)).toEqual(["EVENEMENT_PUBLIE"]);
  });

  it("echec partiel : les autres sont notifies tout de suite, l'avis reste A REJOUER (DB-m2) et la reprise ne notifie que le manquant", async () => {
    h.notificationRepo.failForUserIds.add(h.ids.other);
    await published();
    expect(h.eventRepo.events[0]).toMatchObject({ noticedRevision: 0, noticeAttempts: 1, noticeClaimedAt: null });
    expect(await typesOf(h.ids.member)).toEqual(["EVENEMENT_PUBLIE"]);
    expect(await typesOf(h.ids.other)).toEqual([]);
    h.notificationRepo.failForUserIds.clear();
    await h.notifier.sweepDue({ now: minutes(NOW, 1) });
    expect(h.eventRepo.events[0]!.noticedRevision).toBe(1);
    expect(await typesOf(h.ids.other)).toEqual(["EVENEMENT_PUBLIE"]);
    expect(await typesOf(h.ids.member)).toEqual(["EVENEMENT_PUBLIE"]); // pas de doublon
  });

  it("droits relus a la diffusion : un auteur retrograde avant l'envoi n'envoie rien", async () => {
    for (const id of [h.ids.mod, h.ids.member, h.ids.other, h.ids.third]) h.notificationRepo.failForUserIds.add(id);
    const e = await published({ requestingUserId: h.ids.mod });
    h.notificationRepo.failForUserIds.clear();
    const membership = await h.groupRepo.findMembership(h.ids.mod, h.groupId, NOW);
    membership!.role = "MEMBRE"; // le dépôt mémoire renvoie l'objet stocké
    await h.notifier.sweepDue({ now: minutes(NOW, 1) });
    expect(await typesOf(h.ids.member)).toEqual([]);
    expect(h.eventRepo.events.find((x) => x.id === e.id)!.noticedRevision).toBe(1);
  });
});

describe("modification : detail du changement (R-1070)", () => {
  async function withResponses() {
    const e = await published();
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", now: NOW });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.other, reponse: "PEUT_ETRE", now: NOW });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.third, reponse: "NE_VIENT_PAS", now: NOW });
    return e;
  }

  it("« Nouvelle heure : 10 h » aux seuls Je viens / Peut-etre ; l'auteur du changement n'est pas notifie", async () => {
    const e = await withResponses();
    await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, startsAt: new Date("2026-11-15T09:00:00Z"), now: minutes(NOW, 5) });
    await h.notifier.sweepDue({ now: minutes(NOW, 15) }); // fin de la fenetre de calme
    const [n] = await notifOf(h.ids.member, "EVENEMENT_MODIFIE");
    expect(n).toMatchObject({ titre: "Événement modifié : Repas des anciens. Nouvelle heure : 10 h.", important: true });
    expect(await notifOf(h.ids.other, "EVENEMENT_MODIFIE")).toHaveLength(1);
    expect(await notifOf(h.ids.third, "EVENEMENT_MODIFIE")).toHaveLength(0); // « Non »
    expect(await notifOf(h.ids.mod, "EVENEMENT_MODIFIE")).toHaveLength(0); // pas de reponse
    expect(await notifOf(h.ids.admin, "EVENEMENT_MODIFIE")).toHaveLength(0);
  });

  it("date, lieu : phrases cumulees ; titre seul : aucune notification", async () => {
    const e = await withResponses();
    await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, titre: "Autre titre", now: minutes(NOW, 5) });
    expect(await notifOf(h.ids.member, "EVENEMENT_MODIFIE")).toHaveLength(0);
    await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, startsAt: new Date("2026-11-22T11:00:00Z"), endsAt: new Date("2026-11-22T14:00:00Z"), lieu: "Place de l'eglise", now: minutes(NOW, 6) });
    await h.notifier.sweepDue({ now: minutes(NOW, 16) });
    const [n] = await notifOf(h.ids.member, "EVENEMENT_MODIFIE");
    expect(n!.titre).toBe("Événement modifié : Autre titre. Nouvelle date : dimanche 22 novembre ; Nouveau lieu : Place de l'eglise.");
  });

  it("deux modifications ESPACEES (apres la fenetre de calme) : deux notifications distinctes (une par revision) ; la meme rejouee n'en ajoute pas", async () => {
    const e = await withResponses();
    await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, lieu: "A", now: minutes(NOW, 5) });
    await h.notifier.sweepDue({ now: minutes(NOW, 10) });
    await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, lieu: "A", now: minutes(NOW, 11) }); // identique : rien
    expect((await notifOf(h.ids.member, "EVENEMENT_MODIFIE")).length).toBe(1);
    await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, lieu: "B", now: minutes(NOW, 12) });
    await h.notifier.sweepDue({ now: minutes(NOW, 20) });
    expect((await notifOf(h.ids.member, "EVENEMENT_MODIFIE")).length).toBe(2);
    await h.notifier.sweepDue({ now: minutes(NOW, 120) });
    expect((await notifOf(h.ids.member, "EVENEMENT_MODIFIE")).length).toBe(2);
  });

  it("mode NOMBRE : aucune notification ne contient de nom de participant", async () => {
    const e = await published({ categorie: "REUNION" });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", now: NOW });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.other, reponse: "VIENT", now: NOW });
    await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, startsAt: new Date("2026-11-15T09:00:00Z"), now: minutes(NOW, 5) });
    await h.service.cancel({ eventId: e.id, requestingUserId: h.ids.admin, motif: "Orage", now: minutes(NOW, 6) });
    for (const n of h.notificationRepo.notifications) {
      for (const name of ["member", "other", "third"]) expect(n.titre.toLowerCase()).not.toContain(name);
    }
    for (const m of h.mail.sent) for (const name of ["member@", "other@", "third@"].filter((x) => !m.to.startsWith(x))) expect(m.text + m.html).not.toContain(name);
  });
});

describe("annulation (R-1071)", () => {
  it("les participants sont notifies avec le motif ; les « Non » non ; la file d'attente oui", async () => {
    const e = await published({ placesMax: 1, listeAttenteActive: true });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", now: NOW });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.other, reponse: "VIENT", now: NOW });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.third, reponse: "NE_VIENT_PAS", now: NOW });
    await h.service.cancel({ eventId: e.id, requestingUserId: h.ids.admin, motif: "Orage", now: minutes(NOW, 5) });
    expect((await notifOf(h.ids.member, "EVENEMENT_ANNULE"))[0]!.titre).toBe("Événement annulé : Repas des anciens. Motif : Orage");
    expect(await notifOf(h.ids.other, "EVENEMENT_ANNULE")).toHaveLength(1);
    expect(await notifOf(h.ids.third, "EVENEMENT_ANNULE")).toHaveLength(0);
    expect(await notifOf(h.ids.mod, "EVENEMENT_ANNULE")).toHaveLength(0);
  });

  it("sans motif : phrase sans « Motif »", async () => {
    const e = await published();
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", now: NOW });
    await h.service.cancel({ eventId: e.id, requestingUserId: h.ids.admin, now: minutes(NOW, 5) });
    expect((await notifOf(h.ids.member, "EVENEMENT_ANNULE"))[0]!.titre).toBe("Événement annulé : Repas des anciens.");
  });
});

describe("rappel de la veille (R-1066)", () => {
  async function withResponses() {
    const e = await published();
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", now: NOW });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.other, reponse: "PEUT_ETRE", now: NOW });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.third, reponse: "NE_VIENT_PAS", now: NOW });
    return e;
  }

  it("est planifie a 18 h la veille (heure de Paris) a la creation", async () => {
    const e = await published();
    expect(h.eventRepo.events[0]!.rappelAt).toEqual(REMINDER);
    expect(h.scheduler.reminders).toEqual([{ eventId: e.id, at: REMINDER }]);
  });

  it("envoye une seule fois aux Je viens / Peut-etre, pas avant l'heure, pas aux « Non »", async () => {
    const e = await withResponses();
    expect(await h.notifier.sendReminderDue({ eventId: e.id, now: new Date(REMINDER.getTime() - 1) })).toEqual({ sent: false });
    expect(await h.notifier.sendReminderDue({ eventId: e.id, now: REMINDER })).toEqual({ sent: true });
    expect((await notifOf(h.ids.member, "EVENEMENT_RAPPEL"))[0]!.titre).toBe("Rappel : Repas des anciens a lieu demain (dimanche 15 novembre à 12 h).");
    expect(await notifOf(h.ids.other, "EVENEMENT_RAPPEL")).toHaveLength(1);
    expect(await notifOf(h.ids.third, "EVENEMENT_RAPPEL")).toHaveLength(0);
    expect(await notifOf(h.ids.mod, "EVENEMENT_RAPPEL")).toHaveLength(0);
    // rejoue (tache en double, balayage) : rien de plus
    expect(await h.notifier.sendReminderDue({ eventId: e.id, now: minutes(REMINDER, 1) })).toEqual({ sent: false });
    await h.notifier.sweepDue({ now: minutes(REMINDER, 30) });
    expect(await notifOf(h.ids.member, "EVENEMENT_RAPPEL")).toHaveLength(1);
  });

  it("evenement annule : aucun rappel", async () => {
    const e = await withResponses();
    await h.service.cancel({ eventId: e.id, requestingUserId: h.ids.admin, now: minutes(NOW, 5) });
    expect(await h.notifier.sendReminderDue({ eventId: e.id, now: REMINDER })).toEqual({ sent: false });
    expect(await notifOf(h.ids.member, "EVENEMENT_RAPPEL")).toHaveLength(0);
  });

  it("evenement deja commence ou passe : aucun rappel (startsAt == now compris)", async () => {
    const e = await withResponses();
    expect(await h.notifier.sendReminderDue({ eventId: e.id, now: START })).toEqual({ sent: false });
    expect(await h.notifier.sendReminderDue({ eventId: e.id, now: END })).toEqual({ sent: false });
  });

  it("deplace : l'ancienne tache ne fait rien et le rappel suit la nouvelle date", async () => {
    const e = await withResponses();
    await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, startsAt: new Date("2026-11-20T11:00:00Z"), endsAt: new Date("2026-11-20T13:00:00Z"), now: minutes(NOW, 5) });
    const newReminder = new Date("2026-11-19T17:00:00.000Z");
    expect(h.scheduler.reminders.at(-1)).toEqual({ eventId: e.id, at: newReminder });
    // l'ancienne tache arrive a l'ancienne heure : rien
    expect(await h.notifier.sendReminderDue({ eventId: e.id, now: REMINDER })).toEqual({ sent: false });
    expect(await h.notifier.sendReminderDue({ eventId: e.id, now: newReminder })).toEqual({ sent: true });
    expect((await notifOf(h.ids.member, "EVENEMENT_RAPPEL"))[0]!.titre).toContain("vendredi 20 novembre à 12 h");
  });

  it("deplace APRES l'envoi du premier rappel : un nouveau rappel est envoye pour la nouvelle date", async () => {
    const e = await withResponses();
    await h.notifier.sendReminderDue({ eventId: e.id, now: REMINDER });
    await h.service.update({ eventId: e.id, requestingUserId: h.ids.admin, startsAt: new Date("2026-11-25T11:00:00Z"), endsAt: new Date("2026-11-25T13:00:00Z"), now: minutes(REMINDER, 30) });
    await h.notifier.sendReminderDue({ eventId: e.id, now: new Date("2026-11-24T17:00:00Z") });
    expect(await notifOf(h.ids.member, "EVENEMENT_RAPPEL")).toHaveLength(2);
  });

  it("evenement cree/deplace APRES l'heure de la veille : pas de rappel (la notification de publication/modification a servi)", async () => {
    const late = new Date("2026-11-14T19:00:00Z");
    const e = await published({ now: late, startsAt: START });
    expect(h.eventRepo.events.find((x) => x.id === e.id)!.rappelAt).toBeNull();
    expect(await h.notifier.sendReminderDue({ eventId: e.id, now: new Date("2026-11-14T20:00:00Z") })).toEqual({ sent: false });
  });

  it("droits relus a l'envoi : un participant devenu suspendu ou parti ne recoit rien", async () => {
    const e = await withResponses();
    await h.moderationRepo.createSanction({ groupId: h.groupId, userId: h.ids.member, niveau: "SUSPENSION", motif: "t", dureeJours: 30, sujetId: null, expireAt: new Date("2026-12-31T00:00:00Z") } as never);
    const otherMembership = await h.groupRepo.findMembership(h.ids.other, h.groupId, NOW);
    await h.groupRepo.updateMembershipStatus(otherMembership!.id, "PARTI");
    await h.notifier.sendReminderDue({ eventId: e.id, now: REMINDER });
    expect(await notifOf(h.ids.member, "EVENEMENT_RAPPEL")).toHaveLength(0);
    expect(await notifOf(h.ids.other, "EVENEMENT_RAPPEL")).toHaveLength(0);
  });

  it("reprise apres crash : revendication expiree reprise par le balayage, sans doublon", async () => {
    const e = await withResponses();
    // crash simule : revendique, notifications deja emises, jamais marque envoye
    h.eventRepo.events[0]!.rappelClaimedAt = REMINDER;
    await h.notificationRepo.createOnceByKey({ userId: h.ids.member, groupId: h.groupId, type: "EVENEMENT_RAPPEL", dedupKey: `EVENEMENT_RAPPEL:${e.id}:${REMINDER.getTime()}`, titre: "deja", lienUrl: "/x", important: true, now: REMINDER });
    expect((await h.notifier.sweepDue({ now: minutes(REMINDER, 5) })).reminders).toBe(0);
    expect((await h.notifier.sweepDue({ now: new Date(REMINDER.getTime() + REMINDER_CLAIM_RETRY_MS + 1) })).reminders).toBe(1);
    expect(await notifOf(h.ids.member, "EVENEMENT_RAPPEL")).toHaveLength(1);
    expect(await notifOf(h.ids.other, "EVENEMENT_RAPPEL")).toHaveLength(1);
    expect(h.eventRepo.events[0]!.rappelEnvoyeAt).not.toBeNull();
  });

  it("echec total d'emission : la revendication est liberee et l'erreur remonte (nouvelle tentative possible)", async () => {
    const e = await withResponses();
    for (const id of [h.ids.member, h.ids.other]) h.notificationRepo.failForUserIds.add(id);
    await expect(h.notifier.sendReminderDue({ eventId: e.id, now: REMINDER })).rejects.toThrow();
    expect(h.eventRepo.events[0]).toMatchObject({ rappelClaimedAt: null, rappelEnvoyeAt: null });
    h.notificationRepo.failForUserIds.clear();
    expect(await h.notifier.sendReminderDue({ eventId: e.id, now: minutes(REMINDER, 1) })).toEqual({ sent: true });
  });
});

describe("promotion depuis la liste d'attente : reprise apres crash", () => {
  it("une promotion jamais notifiee est reprise par le balayage, une seule fois", async () => {
    const e = await published({ placesMax: 1, listeAttenteActive: true });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", now: NOW });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.other, reponse: "VIENT", now: minutes(NOW, 1) });
    // l'emission immediate echoue (panne), la promotion est enregistree
    h.notificationRepo.failForUserIds.add(h.ids.other);
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "NE_VIENT_PAS", now: minutes(NOW, 2) });
    const row = h.eventRepo.responses.find((r) => r.userId === h.ids.other)!;
    expect(row).toMatchObject({ reponse: "VIENT", promuNotifieAt: null });
    expect(await notifOf(h.ids.other, "EVENEMENT_PLACE_LIBEREE")).toHaveLength(0);
    h.notificationRepo.failForUserIds.clear();
    // trop recent : le balayage laisse l'emission immediate
    expect((await h.notifier.sweepDue({ now: minutes(NOW, 3) })).promotions).toBe(0);
    expect((await h.notifier.sweepDue({ now: new Date(minutes(NOW, 2).getTime() + PROMOTION_RETRY_MS + 1) })).promotions).toBe(1);
    expect(await notifOf(h.ids.other, "EVENEMENT_PLACE_LIBEREE")).toHaveLength(1);
    expect(h.eventRepo.responses.find((r) => r.userId === h.ids.other)!.promuNotifieAt).not.toBeNull();
    await h.notifier.sweepDue({ now: new Date(minutes(NOW, 2).getTime() + 2 * PROMOTION_RETRY_MS) });
    expect(await notifOf(h.ids.other, "EVENEMENT_PLACE_LIBEREE")).toHaveLength(1);
  });

  it("le texte de la notification de place libere", async () => {
    const e = await published({ placesMax: 1, listeAttenteActive: true });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", now: NOW });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.other, reponse: "VIENT", now: minutes(NOW, 1) });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "PEUT_ETRE", now: minutes(NOW, 2) });
    expect((await notifOf(h.ids.other, "EVENEMENT_PLACE_LIBEREE"))[0]).toMatchObject({
      titre: "Une place s'est libérée : vous êtes inscrit(e) à « Repas des anciens ».",
      important: true,
    });
  });
});

describe("proposition, validation, refus : notifications (R-1088)", () => {
  it("la proposition notifie les administrateurs et moderateurs (pas le proposant, pas les membres)", async () => {
    await h.service.propose(fields({ requestingUserId: h.ids.member, titre: "Marche de Noel" }));
    expect(await typesOf(h.ids.admin)).toEqual(["EVENEMENT_PROPOSE"]);
    expect(await typesOf(h.ids.mod)).toEqual(["EVENEMENT_PROPOSE"]);
    expect(await typesOf(h.ids.member)).toEqual([]);
    expect(await typesOf(h.ids.other)).toEqual([]);
    expect((await notifOf(h.ids.admin, "EVENEMENT_PROPOSE"))[0]!.titre).toBe("Événement proposé à valider : Marche de Noel.");
  });

  it("la validation prévient le proposant (decision) puis publie aux autres membres, sans le notifier deux fois", async () => {
    const p = await h.service.propose(fields({ requestingUserId: h.ids.member }));
    if (!p.ok) throw new Error();
    await h.service.validate({ eventId: p.value.id, requestingUserId: h.ids.admin, now: minutes(NOW, 5) });
    expect(await typesOf(h.ids.member)).toEqual(["EVENEMENT_DECISION"]);
    expect((await notifOf(h.ids.member, "EVENEMENT_DECISION"))[0]!.titre).toBe("Votre proposition « Repas des anciens » a été validée : vous en êtes l'organisateur.");
    expect(await typesOf(h.ids.other)).toEqual(["EVENEMENT_PUBLIE"]);
    expect(await typesOf(h.ids.admin)).toEqual(["EVENEMENT_PROPOSE"]); // l'auteur de la decision n'est pas notifie de sa propre publication
  });

  it("le refus envoie le motif a l'auteur seul", async () => {
    const p = await h.service.propose(fields({ requestingUserId: h.ids.member }));
    if (!p.ok) throw new Error();
    await h.service.refuse({ eventId: p.value.id, requestingUserId: h.ids.admin, motif: "Date deja prise", now: minutes(NOW, 5) });
    expect((await notifOf(h.ids.member, "EVENEMENT_DECISION"))[0]).toMatchObject({
      titre: "Votre proposition « Repas des anciens » a été refusée. Motif : Date deja prise",
      important: true,
    });
    expect(await typesOf(h.ids.other)).toEqual([]);
  });
});

describe("temps reel et accueil", () => {
  it("publication : evenement SSE `home` aux membres actifs ; proposition : aux gestionnaires seulement", async () => {
    await published();
    const homeTargets = () => h.realtime.published.filter((p) => p.kind === "home").flatMap((p) => p.targetUserIds);
    expect(new Set(homeTargets())).toEqual(new Set([h.ids.admin, h.ids.mod, h.ids.member, h.ids.other, h.ids.third]));
    h.realtime.published.length = 0;
    await h.service.propose(fields({ requestingUserId: h.ids.member }));
    expect(new Set(homeTargets())).toEqual(new Set([h.ids.admin, h.ids.mod]));
  });

  it("une reponse invalide l'accueil de la personne seule", async () => {
    const e = await published();
    h.realtime.published.length = 0;
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", now: NOW });
    const targets = h.realtime.published.filter((p) => p.kind === "home").flatMap((p) => p.targetUserIds);
    expect(targets).toEqual([h.ids.member]);
  });
});
