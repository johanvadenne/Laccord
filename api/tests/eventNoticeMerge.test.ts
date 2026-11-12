import { beforeEach, describe, expect, it } from "vitest";
import { NOTICE_MAX_PER_HOUR, NOTICE_QUIET_MS } from "../src/domain/eventNotifier";
import { NotificationEmitError } from "../src/domain/notificationService";
import { buildEventHarness, type EventHarness } from "./support/eventHarness";

/** TS-M2 / DB-m1 / DB-m2 / DB-m3 / SEC-M2 : avis fusionnes, fenetre de calme, plafond horaire, echecs partiels et tentatives. */
const NOW = new Date("2026-10-19T10:00:00.000Z");
const START = new Date("2026-11-15T11:00:00.000Z"); // 12 h a Paris
const END = new Date("2026-11-15T14:00:00.000Z");
const at = (base: Date, ms: number) => new Date(base.getTime() + ms);
const MIN = 60_000;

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
const notifOf = async (userId: string, type: string) => (await h.notificationRepo.listForUser(userId)).filter((n) => n.type === type);
const update = (id: string, over: Record<string, unknown>, now: Date) => h.service.update({ eventId: id, requestingUserId: h.ids.admin, now, ...over });

/** Fait echouer TOUTE emission tant que `restore()` n'est pas appele. */
function breakEmit() {
  const original = h.notificationService.emit.bind(h.notificationService);
  h.notificationService.emit = async () => {
    throw new Error("notification indisponible");
  };
  return () => {
    h.notificationService.emit = original;
  };
}

describe("TS-M2 : une publication non diffusee suivie d'une modification reste « Nouvel evenement »", () => {
  it("le type PUBLIE est conserve (pas de « modifie »), la revision ne bouge pas, et le texte decrit l'etat COURANT", async () => {
    const restore = breakEmit();
    const e = await published();
    restore();
    expect(h.eventRepo.events[0]).toMatchObject({ noticeKind: "PUBLIE", noticedRevision: 0, noticeRevision: 1 });
    const r = await update(e.id, { lieu: "Salle B", startsAt: new Date("2026-11-15T12:00:00Z") }, at(NOW, 5 * MIN));
    expect(r).toMatchObject({ ok: true });
    expect(h.eventRepo.events[0]).toMatchObject({ noticeKind: "PUBLIE", noticeRevision: 1 });
    await h.notifier.sweepDue({ now: at(NOW, 10 * MIN) });
    const [n] = await notifOf(h.ids.member, "EVENEMENT_PUBLIE");
    expect(n?.titre).toBe("Nouvel événement : Repas des anciens, dimanche 15 novembre à 13 h.");
    expect(await notifOf(h.ids.member, "EVENEMENT_MODIFIE")).toHaveLength(0);
  });
});

describe("TS-M2 : modifications rapprochees fusionnees, fenetre de calme", () => {
  async function withResponders() {
    const e = await published();
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", now: at(NOW, MIN) });
    return e;
  }

  it("deux modifications rapprochees (heure puis lieu) donnent UN avis qui garde les deux details", async () => {
    const e = await withResponders();
    const t1 = at(NOW, 10 * MIN);
    await update(e.id, { startsAt: new Date("2026-11-15T12:00:00Z") }, t1);
    await update(e.id, { lieu: "Salle B" }, at(t1, 30_000));
    // dans la fenetre de calme : rien n'est parti
    expect(await h.notifier.deliverNotice({ eventId: e.id, now: at(t1, 60_000) })).toEqual({ delivered: false });
    expect(await notifOf(h.ids.member, "EVENEMENT_MODIFIE")).toHaveLength(0);
    // apres la fenetre : un seul avis, avec les deux changements
    expect(await h.notifier.deliverNotice({ eventId: e.id, now: at(t1, 30_000 + NOTICE_QUIET_MS + 1000) })).toEqual({ delivered: true });
    const sent = await notifOf(h.ids.member, "EVENEMENT_MODIFIE");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.titre).toContain("Nouvelle heure : 13 h");
    expect(sent[0]?.titre).toContain("Nouveau lieu : Salle B");
  });

  it("une modification suivie du retour a l'etat initial n'envoie rien", async () => {
    const e = await withResponders();
    const t1 = at(NOW, 10 * MIN);
    await update(e.id, { lieu: "Salle B" }, t1);
    await update(e.id, { lieu: "Salle des fetes" }, at(t1, MIN));
    await h.notifier.sweepDue({ now: at(t1, 10 * MIN) });
    expect(await notifOf(h.ids.member, "EVENEMENT_MODIFIE")).toHaveLength(0);
    expect(h.eventRepo.events[0]!.noticedRevision).toBe(h.eventRepo.events[0]!.noticeRevision);
  });

  it("le changement de la premiere modification est conserve meme quand la seconde ne touche que la description", async () => {
    const e = await withResponders();
    const t1 = at(NOW, 10 * MIN);
    await update(e.id, { lieu: "Salle B" }, t1);
    await update(e.id, { description: "Apportez un plat" }, at(t1, MIN));
    await h.notifier.sweepDue({ now: at(t1, 10 * MIN) });
    const sent = await notifOf(h.ids.member, "EVENEMENT_MODIFIE");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.titre).toContain("Nouveau lieu : Salle B");
  });

  it("l'ecriture planifie la diffusion a la fin de la fenetre de calme (tache differee), pas tout de suite", async () => {
    const e = await withResponders();
    h.scheduler.notices.length = 0;
    const t1 = at(NOW, 10 * MIN);
    await update(e.id, { lieu: "Salle B" }, t1);
    expect(h.scheduler.notices.at(-1)).toMatchObject({ eventId: e.id, at: at(t1, NOTICE_QUIET_MS) });
  });
});

describe("SEC-M2 : plafond d'avis de modification par heure et par evenement", () => {
  it(`au-dela de ${NOTICE_MAX_PER_HOUR} avis par heure, la modification est enregistree SANS nouvel avis (message a l'organisateur)`, async () => {
    const e = await published();
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", now: at(NOW, MIN) });
    let t = at(NOW, 10 * MIN);
    const flags: Array<boolean | undefined> = [];
    for (let i = 1; i <= NOTICE_MAX_PER_HOUR + 2; i += 1) {
      const r = await update(e.id, { lieu: `Salle ${i}` }, t);
      expect(r.ok).toBe(true);
      flags.push(r.ok ? r.value.noticeSuppressed : undefined);
      t = at(t, NOTICE_QUIET_MS + 1000);
      await h.notifier.sweepDue({ now: t });
    }
    expect(flags).toEqual([...Array(NOTICE_MAX_PER_HOUR).fill(false), true, true]);
    expect(await notifOf(h.ids.member, "EVENEMENT_MODIFIE")).toHaveLength(NOTICE_MAX_PER_HOUR);
    expect(h.eventRepo.events[0]!.lieu).toBe(`Salle ${NOTICE_MAX_PER_HOUR + 2}`);
    // une heure plus tard, le compteur repart
    const later = at(NOW, 3 * 3_600_000);
    const r = await update(e.id, { lieu: "Salle finale" }, later);
    expect(r).toMatchObject({ ok: true, value: { noticeSuppressed: false } });
  });

  it("fusionner dans un avis deja en attente ne consomme pas de nouvel avis", async () => {
    const e = await published();
    const t = at(NOW, 10 * MIN);
    for (let i = 1; i <= 6; i += 1) {
      const r = await update(e.id, { lieu: `Salle ${i}` }, at(t, i * 1000));
      expect(r).toMatchObject({ ok: true, value: { noticeSuppressed: false } });
    }
  });
});

describe("DB-m2 / DB-m3 : echecs partiels relances, tentatives comptees", () => {
  it("un echec partiel relance l'erreur : l'avis reste a rejouer, la reprise complete sans doublon", async () => {
    const original = h.notificationService.emit.bind(h.notificationService);
    let first = true;
    h.notificationService.emit = async (input) => {
      if (first) {
        first = false;
        await original({ ...input, recipientUserIds: input.recipientUserIds.slice(0, 1) });
        throw new NotificationEmitError([{ userId: "x", error: new Error("e-mail") }], input.recipientUserIds.length);
      }
      await original(input);
    };
    const e = await published(); // l envoi immediat echoue a moitie
    expect(h.eventRepo.events[0]).toMatchObject({ noticedRevision: 0, noticeClaimedAt: null, noticeAttempts: 1 });
    expect(await h.notifier.deliverNotice({ eventId: e.id, now: at(NOW, 2 * MIN) })).toEqual({ delivered: true });
    for (const who of [h.ids.mod, h.ids.member, h.ids.other]) expect(await notifOf(who, "EVENEMENT_PUBLIE")).toHaveLength(1);
    expect(h.eventRepo.events[0]).toMatchObject({ noticedRevision: 1, noticeAttempts: 0 });
  });

  it("une ligne en echec persistant passe apres les autres et finit par etre abandonnee : elle n'affame pas le balayage", async () => {
    const restore = breakEmit();
    const bad = await published({ titre: "Toujours en echec" });
    for (let i = 0; i < 12; i += 1) {
      try {
        await h.notifier.deliverNotice({ eventId: bad.id, now: at(NOW, (i + 1) * 20 * MIN) });
      } catch {
        // attendu : tout echoue
      }
    }
    const good = await published({ titre: "Normal", now: at(NOW, 5 * 3_600_000) }); // emission toujours en panne : en attente avec 1 tentative
    const pending = await h.eventRepo.listNoticePending(at(NOW, 6 * 3_600_000), 1, 10 * MIN);
    expect(pending.map((p) => p.id)).toEqual([good.id]);
    restore();
    expect(h.eventRepo.events.find((x) => x.id === bad.id)!.noticeAttempts).toBeGreaterThan(5);
  });

  it("promotions : une notification qui echoue est comptee et la personne reste a reprendre", async () => {
    const e = await published({ placesMax: 1, personnesMax: 1, listeAttenteActive: true });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", now: at(NOW, MIN) });
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.other, reponse: "VIENT", now: at(NOW, 2 * MIN) });
    const restore = breakEmit();
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "NE_VIENT_PAS", now: at(NOW, 3 * MIN) });
    restore();
    const row = h.eventRepo.responses.find((r) => r.userId === h.ids.other)!;
    expect(row).toMatchObject({ reponse: "VIENT", promuNotifieAt: null, promuAttempts: 1 });
    const pending = await h.eventRepo.listPendingPromotions(at(NOW, 3_600_000), 10);
    expect(pending.map((p) => p.userId)).toEqual([h.ids.other]);
  });
});
