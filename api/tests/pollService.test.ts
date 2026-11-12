import { createEnvelopeCodec } from "../src/domain/pollSecret";
import { beforeEach, describe, expect, it } from "vitest";
import type { PollDetail } from "../src/domain/pollService";
import { buildPollHarness, days, hours, T0, type PollHarness } from "./support/pollHarness";

let h: PollHarness;
beforeEach(async () => {
  h = await buildPollHarness();
});

async function suspend(userId: string) {
  await h.moderationRepo.createSanction({ groupId: h.groupId, userId, niveau: "SUSPENSION", motif: "t", dureeJours: 7, sujetId: null, expireAt: days(7) } as never);
}

async function createChoix(over: Record<string, unknown> = {}, who = h.ids.admin): Promise<PollDetail> {
  const r = await h.pollService.create({
    groupId: h.groupId,
    requestingUserId: who,
    question: "Quel thème pour la fête ?",
    format: "CHOIX",
    options: ["Années 80", "Médiéval", "Western"],
    now: T0,
    ...over,
  });
  if (!r.ok) throw new Error(`création refusée : ${r.error} ${r.message}`);
  return r.value;
}

async function createDates(over: Record<string, unknown> = {}, who = h.ids.admin): Promise<PollDetail> {
  const r = await h.pollService.create({
    groupId: h.groupId,
    requestingUserId: who,
    question: "Quand organiser la réunion ?",
    format: "DATES",
    dates: [{ startsAt: days(10) }, { startsAt: days(12) }, { startsAt: days(14) }],
    now: T0,
    ...over,
  });
  if (!r.ok) throw new Error(`création refusée : ${r.error} ${r.message}`);
  return r.value;
}

const pick = (poll: PollDetail, index: number) => ({ optionId: poll.options[index]!.id });
const date = (poll: PollDetail, values: Array<"OUI" | "SI_BESOIN" | "NON">) =>
  poll.options.map((o, i) => ({ optionId: o.id, valeur: values[i] ?? "NON" }));

describe("création : droits", () => {
  it("un administrateur et un modérateur actifs créent", async () => {
    expect((await createChoix({}, h.ids.admin)).poll.createdByUserId).toBe(h.ids.admin);
    expect((await createChoix({}, h.ids.mod)).poll.createdByUserId).toBe(h.ids.mod);
  });

  it("refusé : membre simple, en attente, non-membre, modérateur suspendu", async () => {
    for (const who of [h.ids.member, h.ids.pending, h.ids.outsider]) {
      const r = await h.pollService.create({ groupId: h.groupId, requestingUserId: who, question: "Q ?", format: "CHOIX", options: ["A", "B"], now: T0 });
      expect(r).toMatchObject({ ok: false, error: "FORBIDDEN" });
    }
    await suspend(h.ids.mod);
    const r = await h.pollService.create({ groupId: h.groupId, requestingUserId: h.ids.mod, question: "Q ?", format: "CHOIX", options: ["A", "B"], now: T0 });
    expect(r).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(h.pollRepo.polls).toHaveLength(0);
  });
});

describe("création : valeurs par défaut et validation", () => {
  it("question à choix : anonyme, résultats à la fin, choix unique, 3 jours", async () => {
    const p = await createChoix();
    expect(p.poll).toMatchObject({ format: "CHOIX", anonyme: true, resultatsApresReponse: false, multiple: false });
    expect(p.poll.endsAt.getTime()).toBe(days(3).getTime());
    expect(p.status).toBe("EN_COURS");
    expect(p.options.map((o) => o.label)).toEqual(["Années 80", "Médiéval", "Western"]);
  });

  it("DATES-1 : une date antérieure à la fin du sondage est refusée avec un message clair", async () => {
    const r = await h.pollService.create({ groupId: h.groupId, requestingUserId: h.ids.admin, question: "Quand ?", format: "DATES", dates: [{ startsAt: days(2) }, { startsAt: days(9) }], now: T0 });
    expect(r).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    if (!r.ok) expect(r.message).toMatch(/après la fin du sondage/);
    // Une durée plus courte rend les mêmes dates valides.
    const ok = await h.pollService.create({ groupId: h.groupId, requestingUserId: h.ids.admin, question: "Quand ?", format: "DATES", dates: [{ startsAt: days(2) }, { startsAt: days(9) }], dureeJours: 1, now: T0 });
    expect(ok.ok).toBe(true);
  });

  it("sondage de dates : nominatif, résultats après réponse", async () => {
    const p = await createDates();
    expect(p.poll).toMatchObject({ format: "DATES", anonyme: false, resultatsApresReponse: true, multiple: false });
    expect(p.options.map((o) => o.startsAt?.getTime())).toEqual([days(10).getTime(), days(12).getTime(), days(14).getTime()]);
  });

  it("la durée par défaut vient du groupe ; une durée explicite l'emporte", async () => {
    await h.pollService.updateSettings({ groupId: h.groupId, requestingUserId: h.ids.admin, patch: { dureeParDefautJours: 5 }, now: T0 });
    expect((await createChoix()).poll.endsAt.getTime()).toBe(days(5).getTime());
    expect((await createChoix({ dureeJours: 1 })).poll.endsAt.getTime()).toBe(days(1).getTime());
  });

  it("nominatif + résultats à la fin et anonyme + résultats à la fin sont acceptés", async () => {
    expect((await createChoix({ anonyme: false, resultatsApresReponse: false })).poll).toMatchObject({ anonyme: false, resultatsApresReponse: false });
    expect((await createChoix({ anonyme: false })).poll.resultatsApresReponse).toBe(true);
  });

  it("anonyme + résultats après réponse : refusé (fuite par différence entre deux consultations)", async () => {
    const r = await h.pollService.create({ groupId: h.groupId, requestingUserId: h.ids.admin, question: "Q ?", format: "CHOIX", options: ["A", "B"], anonyme: true, resultatsApresReponse: true, now: T0 });
    expect(r).toMatchObject({ ok: false, error: "INVALID_INPUT" });
  });

  it.each([
    ["moins de 2 options", { options: ["A"] }],
    ["plus de 10 options", { options: Array.from({ length: 11 }, (_, i) => `O${i}`) }],
    ["options en double", { options: ["A", "a "] }],
    ["question vide", { question: "  " }],
    ["question avec NUL", { question: "a\u0000b" }],
    ["dates pour une question à choix", { dates: [{ startsAt: days(3) }, { startsAt: days(4) }] }],
    ["multiple sur des dates", { format: "DATES", multiple: true, options: undefined, dates: [{ startsAt: days(3) }, { startsAt: days(4) }] }],
    ["durée de 0 jour", { dureeJours: 0 }],
    ["durée et fin", { dureeJours: 2, endsAt: days(2) }],
  ])("refus : %s", async (_name, over) => {
    const r = await h.pollService.create({ groupId: h.groupId, requestingUserId: h.ids.admin, question: "Q ?", format: "CHOIX", options: ["A", "B"], now: T0, ...over } as never);
    expect(r).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    expect(h.pollRepo.polls).toHaveLength(0);
  });

  it("refus : dates passées, créneaux identiques, un seul créneau", async () => {
    for (const dates of [[{ startsAt: days(-1) }, { startsAt: days(3) }], [{ startsAt: days(3) }, { startsAt: days(3) }], [{ startsAt: days(3) }]]) {
      const r = await h.pollService.create({ groupId: h.groupId, requestingUserId: h.ids.admin, question: "Q ?", format: "DATES", dates, now: T0 });
      expect(r).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    }
  });

  it("rattachement : projet du groupe accepté, projet d'un autre groupe introuvable, projet clos refusé", async () => {
    const project = await h.projectRepo.createProject({ groupId: h.groupId, name: "Lac", createdByUserId: h.ids.admin });
    expect((await createChoix({ projectId: project.id })).poll.projectId).toBe(project.id);
    const foreign = await h.projectRepo.createProject({ groupId: "autre-groupe", name: "Ailleurs", createdByUserId: h.ids.admin });
    expect(await h.pollService.create({ groupId: h.groupId, requestingUserId: h.ids.admin, question: "Q ?", format: "CHOIX", options: ["A", "B"], projectId: foreign.id, now: T0 })).toMatchObject({ ok: false, error: "NOT_FOUND" });
    await h.projectRepo.closeProjectIfOpen(project.id, h.ids.admin, T0);
    expect(await h.pollService.create({ groupId: h.groupId, requestingUserId: h.ids.admin, question: "Q ?", format: "CHOIX", options: ["A", "B"], projectId: project.id, now: T0 })).toMatchObject({ ok: false, error: "PROJECT_CLOSED" });
  });

  it("plafond : 20 créations par auteur et par heure, atomique, puis de nouveau possible", async () => {
    for (let i = 0; i < 20; i += 1) await createChoix();
    expect(await h.pollService.create({ groupId: h.groupId, requestingUserId: h.ids.admin, question: "Q ?", format: "CHOIX", options: ["A", "B"], now: T0 })).toMatchObject({ ok: false, error: "TOO_MANY_POLLS" });
    expect(h.pollRepo.polls).toHaveLength(20);
    const later = hours(1, T0);
    later.setTime(later.getTime() + 1);
    // Le groupe plafonne aussi les sondages EN COURS (20) : on en clôture un pour libérer une place.
    await h.pollService.close({ pollId: h.pollRepo.polls[0]!.id, requestingUserId: h.ids.admin, now: hours(1, T0) });
    expect((await h.pollService.create({ groupId: h.groupId, requestingUserId: h.ids.admin, question: "Q ?", format: "CHOIX", options: ["A", "B"], now: later })).ok).toBe(true);
  });
});

describe("création : notifications et planification", () => {
  it("les membres actifs sont notifiés, jamais le créateur, ni un membre en attente ou extérieur", async () => {
    const p = await createChoix();
    const recipients = h.notificationRepo.notifications.filter((n) => n.type === "SONDAGE_PUBLIE").map((n) => n.userId).sort();
    expect(recipients).toEqual([h.ids.mod, h.ids.member, h.ids.other, h.ids.third].sort());
    const n = h.notificationRepo.notifications.find((x) => x.type === "SONDAGE_PUBLIE");
    expect(n?.titre).toBe("Sondage indicatif : Quel thème pour la fête ?");
    expect(n?.lienUrl).toBe(`/groupes/${h.groupId}/sondages/${p.poll.id}`);
    expect(h.pollRepo.polls[0]?.publishNotifiedAt).not.toBeNull();
  });

  it("planifie le rappel 24 h avant et les résultats à l'échéance", async () => {
    const p = await createChoix();
    expect(h.scheduler.jobs).toContainEqual({ pollId: p.poll.id, stage: "reminder", at: hours(-24, p.poll.endsAt) });
    expect(h.scheduler.jobs).toContainEqual({ pollId: p.poll.id, stage: "results", at: new Date(p.poll.endsAt.getTime() + 1000) });
  });

  it("un sondage de moins de 24 h n'a pas de rappel", async () => {
    const p = await createChoix({ dureeJours: 1 });
    expect(p.poll.reminderAt).toBeNull();
    expect(h.scheduler.jobs.some((j) => j.stage === "reminder")).toBe(false);
  });

  it("un échec de diffusion n'annule pas la création (relance planifiée)", async () => {
    const original = h.notificationService.emit;
    h.notificationService.emit = async () => {
      throw new Error("smtp down");
    };
    const p = await createChoix();
    h.notificationService.emit = original;
    expect(h.pollRepo.polls).toHaveLength(1);
    expect(h.scheduler.jobs.some((j) => j.stage === "publish")).toBe(true);
    expect((await h.pollNotifier.deliver({ pollId: p.poll.id, stage: "publish", now: hours(1) })).delivered).toBe(true);
  });
});

describe("lecture et liste", () => {
  it("non-membre, en attente : refusé ; aucune fuite entre groupes", async () => {
    const p = await createChoix();
    for (const who of [h.ids.outsider, h.ids.pending]) {
      expect(await h.pollService.get({ pollId: p.poll.id, requestingUserId: who, now: T0 })).toMatchObject({ ok: false, error: "FORBIDDEN" });
      expect(await h.pollService.list({ groupId: h.groupId, requestingUserId: who, now: T0 })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    }
    expect(await h.pollService.get({ pollId: "inconnu", requestingUserId: h.ids.member, now: T0 })).toMatchObject({ ok: false, error: "NOT_FOUND" });
  });

  it("liste en cours / terminés, filtres format et projet, pagination bornée", async () => {
    const project = await h.projectRepo.createProject({ groupId: h.groupId, name: "Lac", createdByUserId: h.ids.admin });
    await createChoix({ projectId: project.id });
    await createDates();
    await createChoix({ endsAt: new Date(T0.getTime() + 120_000) });
    const open = await h.pollService.list({ groupId: h.groupId, requestingUserId: h.ids.member, now: T0 });
    expect(open.ok && open.value.total).toBe(3);
    const done = await h.pollService.list({ groupId: h.groupId, requestingUserId: h.ids.member, section: "TERMINES", now: hours(1) });
    expect(done.ok && done.value.items.map((i) => i.poll.question)).toEqual(["Quel thème pour la fête ?"]);
    const byFormat = await h.pollService.list({ groupId: h.groupId, requestingUserId: h.ids.member, format: "DATES", now: T0 });
    expect(byFormat.ok && byFormat.value.total).toBe(1);
    const byProject = await h.pollService.list({ groupId: h.groupId, requestingUserId: h.ids.member, projectId: project.id, now: T0 });
    expect(byProject.ok && byProject.value.total).toBe(1);
    const tooMany = await h.pollService.list({ groupId: h.groupId, requestingUserId: h.ids.member, limit: 500, now: T0 });
    expect(tooMany.ok && tooMany.value.limit).toBe(50);
  });
});

describe("réponses", () => {
  it("répond, puis modifie sa réponse jusqu'à la clôture (PUT idempotent)", async () => {
    const p = await createChoix({ anonyme: false });
    const r1 = await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: [pick(p, 0)], now: hours(1) });
    expect(r1).toMatchObject({ ok: true, value: { aRepondu: true, participantCount: 1 } });
    const again = await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: [pick(p, 0)], now: hours(2) });
    expect(again).toMatchObject({ ok: true, value: { participantCount: 1 } });
    const changed = await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: [pick(p, 2)], now: hours(3) });
    expect(changed.ok && changed.value.monChoix).toEqual([{ optionId: p.options[2]!.id, value: "OUI" }]);
    expect(h.pollRepo.participations).toHaveLength(1);
  });

  it("choix multiple : plusieurs options ; choix unique : refusé", async () => {
    const multi = await createChoix({ multiple: true });
    const ok2 = await h.pollService.respond({ pollId: multi.poll.id, requestingUserId: h.ids.member, reponses: [pick(multi, 0), pick(multi, 1)], now: hours(1) });
    expect(ok2.ok && ok2.value.monChoix).toHaveLength(2);
    const single = await createChoix();
    expect(await h.pollService.respond({ pollId: single.poll.id, requestingUserId: h.ids.member, reponses: [pick(single, 0), pick(single, 1)], now: hours(1) })).toMatchObject({ ok: false, error: "MULTIPLE_NOT_ALLOWED" });
  });

  it("option inexistante (ou d'un autre sondage) : introuvable", async () => {
    const a = await createChoix();
    const b = await createChoix();
    expect(await h.pollService.respond({ pollId: a.poll.id, requestingUserId: h.ids.member, reponses: [{ optionId: "zzz" }], now: hours(1) })).toMatchObject({ ok: false, error: "OPTION_NOT_FOUND" });
    expect(await h.pollService.respond({ pollId: a.poll.id, requestingUserId: h.ids.member, reponses: [pick(b, 0)], now: hours(1) })).toMatchObject({ ok: false, error: "OPTION_NOT_FOUND" });
    expect(h.pollRepo.participations).toHaveLength(0);
  });

  it("endsAt == now : fermé, réponse refusée ; 1 ms avant : acceptée", async () => {
    const p = await createChoix();
    const end = p.poll.endsAt;
    expect((await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: [pick(p, 0)], now: new Date(end.getTime() - 1) })).ok).toBe(true);
    expect(await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: [pick(p, 0)], now: end })).toMatchObject({ ok: false, error: "POLL_CLOSED" });
  });

  it("refusé : non-membre, en attente, suspendu", async () => {
    const p = await createChoix();
    for (const who of [h.ids.outsider, h.ids.pending]) {
      expect(await h.pollService.respond({ pollId: p.poll.id, requestingUserId: who, reponses: [pick(p, 0)], now: hours(1) })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    }
    await suspend(h.ids.other);
    expect(await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.other, reponses: [pick(p, 0)], now: hours(1) })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(h.pollRepo.participations).toHaveLength(0);
  });

  it("sondage de dates : une valeur par date, modifiable", async () => {
    const p = await createDates();
    const r = await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: date(p, ["OUI", "SI_BESOIN", "NON"]), now: hours(1) });
    expect(r.ok && r.value.monChoix?.map((l) => l.value)).toEqual(["OUI", "SI_BESOIN", "NON"]);
    expect(await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: [{ optionId: p.options[0]!.id, valeur: "OUI" }], now: hours(1) })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
  });

  it("le créateur peut répondre aussi", async () => {
    const p = await createChoix();
    expect((await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.admin, reponses: [pick(p, 1)], now: hours(1) })).ok).toBe(true);
  });
});

describe("secret des réponses anonymes", () => {
  async function answerAll(p: PollDetail, choices: Record<string, number>) {
    for (const [who, index] of Object.entries(choices)) {
      const r = await h.pollService.respond({ pollId: p.poll.id, requestingUserId: who, reponses: [pick(p, index)], now: hours(1) });
      expect(r.ok).toBe(true);
    }
  }

  it("AVANT la clôture : aucun bulletin ; le choix n'existe que chiffré dans la participation (aucune option lisible)", async () => {
    const p = await createChoix();
    await answerAll(p, { [h.ids.member]: 0, [h.ids.other]: 1, [h.ids.third]: 1 });
    expect(h.pollRepo.answers).toHaveLength(0);
    expect(h.pollRepo.ballots).toHaveLength(0);
    expect(h.pollRepo.participations).toHaveLength(3);
    for (const x of h.pollRepo.participations) {
      expect(x.envelope).toMatch(/^p1\./);
      for (const o of p.options) expect(x.envelope).not.toContain(o.id);
    }
    expect(await h.pollRepo.countRespondents(p.poll.id, true)).toBe(0);
    expect(await h.pollRepo.tally(p.poll.id, true)).toEqual([]);
  });

  it("à la clôture : les bulletins naissent, sans identifiant de personne ni horodatage, et les enveloppes sont vidées", async () => {
    const p = await createChoix();
    await answerAll(p, { [h.ids.member]: 0, [h.ids.other]: 1, [h.ids.third]: 1 });
    expect((await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(2) })).ok).toBe(true);
    expect(h.pollRepo.ballots).toHaveLength(3);
    const dump = JSON.stringify(h.pollRepo.ballots);
    for (const userId of Object.values(h.ids)) expect(dump).not.toContain(userId);
    for (const b of h.pollRepo.ballots) expect(Object.keys(b).sort()).toEqual(["claim", "id", "lines", "pollId"]);
    expect(h.pollRepo.participations.every((x) => x.envelope === null)).toBe(true);
    expect(h.pollRepo.participations).toHaveLength(3);
  });

  it("modifier sa réponse remplace l'enveloppe sans doublon ; le résultat final compte la dernière réponse", async () => {
    const p = await createChoix();
    await answerAll(p, { [h.ids.member]: 0, [h.ids.other]: 1, [h.ids.third]: 2 });
    const before = h.pollRepo.participations.find((x) => x.userId === h.ids.member)?.envelope;
    const r = await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: [pick(p, 2)], now: hours(2) });
    expect(r.ok && r.value.monChoix).toEqual([{ optionId: p.options[2]!.id, value: "OUI" }]);
    expect(h.pollRepo.participations).toHaveLength(3);
    expect(h.pollRepo.participations.find((x) => x.userId === h.ids.member)?.envelope).not.toBe(before);
    expect(h.pollRepo.ballots).toHaveLength(0);
    await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(3) });
    const tally = await h.pollRepo.tally(p.poll.id, true);
    expect(tally.find((t) => t.optionId === p.options[0]!.id)).toBeUndefined();
    expect(tally.find((t) => t.optionId === p.options[2]!.id)?.count).toBe(2);
  });

  it("chaque personne retrouve sa propre réponse ; une autre personne ne voit jamais la sienne", async () => {
    const p = await createChoix();
    await answerAll(p, { [h.ids.member]: 0, [h.ids.other]: 1 });
    const mine = await h.pollService.get({ pollId: p.poll.id, requestingUserId: h.ids.member, now: hours(2) });
    expect(mine.ok && mine.value.monChoix).toEqual([{ optionId: p.options[0]!.id, value: "OUI" }]);
    const theirs = await h.pollService.get({ pollId: p.poll.id, requestingUserId: h.ids.other, now: hours(2) });
    expect(theirs.ok && theirs.value.monChoix).toEqual([{ optionId: p.options[1]!.id, value: "OUI" }]);
  });

  it("clé de scellement perdue : le scellement échoue sans rien écrire et reprend dès que la clé revient", async () => {
    const p = await createChoix();
    await answerAll(p, { [h.ids.member]: 0, [h.ids.other]: 1 });
    const good = h.pollRepo.codec;
    h.pollRepo.codec = createEnvelopeCodec({ current: "autre-cle-de-test" });
    await expect(h.pollRepo.sealBallots(p.poll.id, p.poll.endsAt)).rejects.toThrow("SEAL_ENVELOPE_UNREADABLE");
    expect(h.pollRepo.ballots).toHaveLength(0);
    expect(h.pollRepo.participations.every((x) => x.envelope !== null)).toBe(true);
    h.pollRepo.codec = good;
    expect(await h.pollRepo.sealBallots(p.poll.id, p.poll.endsAt)).toBe(true);
    expect(h.pollRepo.ballots).toHaveLength(2);
  });

  it("rotation de clé : l'ancienne clé déclarée ouvre les anciennes enveloppes ; une modification réécrit avec la nouvelle", async () => {
    const p = await createChoix();
    await answerAll(p, { [h.ids.member]: 0, [h.ids.other]: 1 });
    h.pollRepo.codec = createEnvelopeCodec({ current: "cle-v2-de-test", previous: "cle-de-test-sondages" });
    const mine = await h.pollService.get({ pollId: p.poll.id, requestingUserId: h.ids.member, now: hours(2) });
    expect(mine.ok && mine.value.monChoix).toEqual([{ optionId: p.options[0]!.id, value: "OUI" }]);
    expect((await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: [pick(p, 1)], now: hours(2) })).ok).toBe(true);
    expect(await h.pollRepo.sealBallots(p.poll.id, p.poll.endsAt)).toBe(true);
    expect(h.pollRepo.ballots).toHaveLength(2);
  });

  it("un administrateur ne peut pas voir qui a voté quoi : participants refusés sur un sondage anonyme", async () => {
    const p = await createChoix();
    await answerAll(p, { [h.ids.member]: 0, [h.ids.other]: 1, [h.ids.third]: 1 });
    const closed = await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(2) });
    expect(closed.ok).toBe(true);
    expect(await h.pollService.participants({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(3) })).toMatchObject({ ok: false, error: "NOT_NOMINATIVE" });
  });
});

describe("visibilité des résultats", () => {
  it("après réponse (nominatif) : aucun total dans la réponse avant d'avoir répondu, visibles ensuite", async () => {
    const p = await createChoix({ anonyme: false });
    await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.other, reponses: [pick(p, 1)], now: hours(1) });
    const hidden = await h.pollService.results({ pollId: p.poll.id, requestingUserId: h.ids.member, now: hours(2) });
    expect(hidden).toMatchObject({ ok: true, value: { acces: { visible: false, reason: "REPONDRE_D_ABORD" }, view: null, desaccord: null } });
    expect(JSON.stringify(hidden)).not.toContain("pourcentage");
    await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: [pick(p, 0)], now: hours(2) });
    const shown = await h.pollService.results({ pollId: p.poll.id, requestingUserId: h.ids.member, now: hours(3) });
    expect(shown.ok && shown.value.view?.respondents).toBe(2);
  });

  it("un administrateur qui n'a pas répondu ne voit pas non plus les résultats en cours", async () => {
    const p = await createChoix({ anonyme: false });
    await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: [pick(p, 0)], now: hours(1) });
    const r = await h.pollService.results({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(2) });
    expect(r).toMatchObject({ ok: true, value: { acces: { visible: false }, view: null } });
  });

  it("à la fin : cachés même après avoir répondu, visibles à l'échéance", async () => {
    const p = await createChoix({ anonyme: false, resultatsApresReponse: false });
    await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: [pick(p, 0)], now: hours(1) });
    const during = await h.pollService.results({ pollId: p.poll.id, requestingUserId: h.ids.member, now: hours(2) });
    expect(during).toMatchObject({ ok: true, value: { acces: { visible: false, reason: "A_LA_FIN" }, view: null } });
    const after = await h.pollService.results({ pollId: p.poll.id, requestingUserId: h.ids.member, now: p.poll.endsAt });
    expect(after.ok && after.value.view?.respondents).toBe(1);
  });

  it("anonyme : jamais de résultats avant la fin, puis masqués sous le seuil du groupe (ici 3)", async () => {
    await h.pollService.updateSettings({ groupId: h.groupId, requestingUserId: h.ids.admin, patch: { seuilAnonymeMin: 3 }, now: T0 });
    const p = await createChoix();
    await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: [pick(p, 0)], now: hours(1) });
    await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.other, reponses: [pick(p, 1)], now: hours(1) });
    const during = await h.pollService.results({ pollId: p.poll.id, requestingUserId: h.ids.member, now: hours(2) });
    expect(during).toMatchObject({ ok: true, value: { acces: { visible: false, reason: "A_LA_FIN" }, view: null } });
    const small = await h.pollService.results({ pollId: p.poll.id, requestingUserId: h.ids.member, now: p.poll.endsAt });
    expect(small).toMatchObject({ ok: true, value: { acces: { visible: false, reason: "SEUIL" }, view: null, desaccord: null, participantCount: 2, seuilAnonymeMin: 3 } });
    // Le scellement est définitif : le seuil atteint se vérifie sur un autre sondage à 3 répondants.
    const q = await createChoix({ question: "Autre ?" });
    await h.pollService.respond({ pollId: q.poll.id, requestingUserId: h.ids.member, reponses: [pick(q, 0)], now: hours(1) });
    await h.pollService.respond({ pollId: q.poll.id, requestingUserId: h.ids.other, reponses: [pick(q, 1)], now: hours(1) });
    await h.pollService.respond({ pollId: q.poll.id, requestingUserId: h.ids.third, reponses: [pick(q, 1)], now: hours(3) });
    const big = await h.pollService.results({ pollId: q.poll.id, requestingUserId: h.ids.member, now: q.poll.endsAt });
    expect(big.ok && big.value.view?.options.map((o) => o.count)).toEqual([1, 2, 0]);
  });

  it("résultats : pourcentages et nombre de personnes ; meilleure date mise en évidence", async () => {
    const p = await createDates();
    await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: date(p, ["OUI", "OUI", "NON"]), now: hours(1) });
    await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.other, reponses: date(p, ["SI_BESOIN", "OUI", "NON"]), now: hours(1) });
    await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.third, reponses: date(p, ["NON", "SI_BESOIN", "OUI"]), now: hours(1) });
    const r = await h.pollService.results({ pollId: p.poll.id, requestingUserId: h.ids.member, now: hours(2) });
    expect(r.ok && r.value.view?.bestOptionIds).toEqual([p.options[1]!.id]);
    expect(r.ok && r.value.view?.options[1]).toMatchObject({ count: 2, siBesoin: 1, non: 0, pourcentage: 67, isBest: true });
  });
});

describe("clôture anticipée", () => {
  it("seuls un administrateur et un modérateur actifs clôturent", async () => {
    const p = await createChoix();
    for (const who of [h.ids.member, h.ids.outsider, h.ids.pending]) {
      expect(await h.pollService.close({ pollId: p.poll.id, requestingUserId: who, now: hours(1) })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    }
    expect((await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.mod, now: hours(1) })).ok).toBe(true);
  });

  it("clôturer deux fois : refusé ; une réponse après la clôture : refusée", async () => {
    const p = await createChoix();
    await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(1) });
    expect(await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(2) })).toMatchObject({ ok: false, error: "ALREADY_CLOSED" });
    expect(await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: [pick(p, 0)], now: hours(2) })).toMatchObject({ ok: false, error: "POLL_CLOSED" });
  });

  it("clôturer un sondage dont l'échéance est atteinte : refusé (déjà terminé)", async () => {
    const p = await createChoix();
    expect(await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: p.poll.endsAt })).toMatchObject({ ok: false, error: "ALREADY_CLOSED" });
  });

  it("notifie les résultats une seule fois, sauf à celui qui clôture ; le rappel ne part plus", async () => {
    const p = await createChoix();
    await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(1) });
    const results = () => h.notificationRepo.notifications.filter((n) => n.type === "SONDAGE_RESULTATS");
    expect(results().map((n) => n.userId).sort()).toEqual([h.ids.mod, h.ids.member, h.ids.other, h.ids.third].sort());
    // La tâche différée à l'échéance et le balayage rejouent l'étape : rien de plus.
    await h.pollNotifier.deliver({ pollId: p.poll.id, stage: "results", now: p.poll.endsAt });
    await h.pollNotifier.sweepDue({ now: days(5) });
    expect(results()).toHaveLength(4);
    expect(await h.pollNotifier.deliver({ pollId: p.poll.id, stage: "reminder", now: hours(2) })).toEqual({ delivered: false });
  });
});

describe("participants nominatifs", () => {
  it("administrateur et modérateur voient qui a répondu quoi, selon la règle de visibilité ; un membre jamais", async () => {
    const p = await createDates();
    await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: date(p, ["OUI", "NON", "NON"]), now: hours(1) });
    expect(await h.pollService.participants({ pollId: p.poll.id, requestingUserId: h.ids.member, now: hours(2) })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    // L'administrateur n'a pas répondu : « après réponse » le tient aussi à l'écart.
    expect(await h.pollService.participants({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(2) })).toMatchObject({ ok: false, error: "RESULTS_HIDDEN" });
    await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.admin, reponses: date(p, ["NON", "OUI", "NON"]), now: hours(2) });
    const r = await h.pollService.participants({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(3) });
    expect(r.ok && r.value.participants.map((x) => x.nom).sort()).toEqual(["admin", "member"]);
    expect(r.ok && r.value.participants.find((x) => x.nom === "member")?.reponses.map((l) => l.value)).toEqual(["OUI", "NON", "NON"]);
  });
});

describe("passerelle vers le débat", () => {
  async function disagreed(): Promise<PollDetail> {
    const p = await createChoix({ anonyme: false, resultatsApresReponse: false });
    for (const [who, i] of [[h.ids.member, 0], [h.ids.other, 1], [h.ids.third, 2], [h.ids.mod, 0]] as const) {
      await h.pollService.respond({ pollId: p.poll.id, requestingUserId: who, reponses: [pick(p, i)], now: hours(1) });
    }
    return p;
  }

  it("proposée à l'administrateur quand aucune réponse ne dépasse le seuil du groupe, après la fin seulement", async () => {
    const p = await disagreed();
    const during = await h.pollService.get({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(2) });
    expect(during.ok && during.value.canCreateDebate).toBe(false);
    await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(2) });
    const after = await h.pollService.get({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(3) });
    expect(after.ok && after.value).toMatchObject({ canCreateDebate: true, desaccord: true, seuilDebatPct: 60 });
    const asMember = await h.pollService.get({ pollId: p.poll.id, requestingUserId: h.ids.member, now: hours(3) });
    expect(asMember.ok && asMember.value).toMatchObject({ canCreateDebate: false, desaccord: null });
  });

  it("crée un sujet dans le projet choisi avec la question et le résumé des réponses, une seule fois", async () => {
    const p = await disagreed();
    const project = await h.projectRepo.createProject({ groupId: h.groupId, name: "Fête", createdByUserId: h.ids.admin });
    await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(2) });
    const r = await h.pollService.createDebate({ pollId: p.poll.id, requestingUserId: h.ids.admin, projectId: project.id, now: hours(3) });
    expect(r.ok).toBe(true);
    const sujet = h.sujetRepo.sujets[0];
    expect(sujet).toMatchObject({ projectId: project.id, groupId: h.groupId, title: "Quel thème pour la fête ?", authorUserId: h.ids.admin, status: "PROPOSE" });
    expect(sujet?.description).toContain("Années 80 : 2 personnes (50 %)");
    expect(sujet?.description).toContain("Sondage indicatif");
    // Pas de nom de répondant, même pour un sondage nominatif.
    expect(sujet?.description).not.toContain("member");
    const again = await h.pollService.createDebate({ pollId: p.poll.id, requestingUserId: h.ids.admin, projectId: project.id, now: hours(4) });
    expect(again).toMatchObject({ ok: true, value: { created: false, sujetId: sujet?.id } });
    expect(h.sujetRepo.sujets).toHaveLength(1);
  });

  it("refusée : sondage en cours, consensus, membre simple, projet clos ou d'un autre groupe", async () => {
    const p = await disagreed();
    const project = await h.projectRepo.createProject({ groupId: h.groupId, name: "Fête", createdByUserId: h.ids.admin });
    expect(await h.pollService.createDebate({ pollId: p.poll.id, requestingUserId: h.ids.admin, projectId: project.id, now: hours(2) })).toMatchObject({ ok: false, error: "NOT_FINISHED" });
    await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(2) });
    expect(await h.pollService.createDebate({ pollId: p.poll.id, requestingUserId: h.ids.member, projectId: project.id, now: hours(3) })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    const foreign = await h.projectRepo.createProject({ groupId: "autre-groupe", name: "X", createdByUserId: h.ids.admin });
    expect(await h.pollService.createDebate({ pollId: p.poll.id, requestingUserId: h.ids.admin, projectId: foreign.id, now: hours(3) })).toMatchObject({ ok: false, error: "NOT_FOUND" });
    await h.projectRepo.closeProjectIfOpen(project.id, h.ids.admin, hours(2));
    expect(await h.pollService.createDebate({ pollId: p.poll.id, requestingUserId: h.ids.admin, projectId: project.id, now: hours(3) })).toMatchObject({ ok: false, error: "PROJECT_CLOSED" });

    const consensus = await createChoix({ anonyme: false, resultatsApresReponse: false });
    for (const who of [h.ids.member, h.ids.other, h.ids.third]) await h.pollService.respond({ pollId: consensus.poll.id, requestingUserId: who, reponses: [pick(consensus, 0)], now: hours(1) });
    await h.pollService.close({ pollId: consensus.poll.id, requestingUserId: h.ids.admin, now: hours(2) });
    const open = await h.projectRepo.createProject({ groupId: h.groupId, name: "Autre", createdByUserId: h.ids.admin });
    expect(await h.pollService.createDebate({ pollId: consensus.poll.id, requestingUserId: h.ids.admin, projectId: open.id, now: hours(3) })).toMatchObject({ ok: false, error: "NO_DISAGREEMENT" });
  });

  it("respecte le seuil de désaccord du groupe", async () => {
    await h.pollService.updateSettings({ groupId: h.groupId, requestingUserId: h.ids.admin, patch: { seuilDebatPct: 80 }, now: T0 });
    const p = await createChoix({ anonyme: false, resultatsApresReponse: false });
    for (const [who, i] of [[h.ids.member, 0], [h.ids.other, 0], [h.ids.third, 0], [h.ids.mod, 1]] as const) {
      await h.pollService.respond({ pollId: p.poll.id, requestingUserId: who, reponses: [pick(p, i)], now: hours(1) });
    }
    await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(2) });
    const r = await h.pollService.get({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(3) });
    expect(r.ok && r.value).toMatchObject({ desaccord: true, canCreateDebate: true, seuilDebatPct: 80 });
  });
});

describe("créer l'événement depuis un sondage de dates terminé", () => {
  async function finished(): Promise<PollDetail> {
    const p = await createDates({ projectId: undefined });
    await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: date(p, ["NON", "OUI", "NON"]), now: hours(1) });
    await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.other, reponses: date(p, ["SI_BESOIN", "OUI", "NON"]), now: hours(1) });
    await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(2) });
    return p;
  }

  it("crée l'événement à la date retenue, dans le même groupe, une seule fois", async () => {
    const p = await finished();
    const r = await h.pollService.createEvent({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(3) });
    expect(r.ok).toBe(true);
    const event = h.eventRepo.events[0];
    expect(event).toMatchObject({ groupId: h.groupId, projectId: null, titre: "Quand organiser la réunion ?", status: "PUBLIE" });
    expect(event?.startsAt.getTime()).toBe(p.options[1]!.startsAt!.getTime());
    const again = await h.pollService.createEvent({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(4) });
    expect(again).toMatchObject({ ok: true, value: { created: false, eventId: event?.id } });
    expect(h.eventRepo.events).toHaveLength(1);
  });

  it("rattache l'événement au même projet", async () => {
    const project = await h.projectRepo.createProject({ groupId: h.groupId, name: "Lac", createdByUserId: h.ids.admin });
    const p = await createDates({ projectId: project.id });
    await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: date(p, ["OUI", "NON", "NON"]), now: hours(1) });
    await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(2) });
    await h.pollService.createEvent({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(3) });
    expect(h.eventRepo.events[0]?.projectId).toBe(project.id);
  });

  it("égalité parfaite : l'organisateur choisit parmi les dates à égalité (la plus proche par défaut)", async () => {
    const p = await createDates();
    await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: date(p, ["NON", "OUI", "OUI"]), now: hours(1) });
    await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(2) });
    const refused = await h.pollService.createEvent({ pollId: p.poll.id, requestingUserId: h.ids.admin, optionId: p.options[0]!.id, now: hours(3) });
    expect(refused).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    const r = await h.pollService.createEvent({ pollId: p.poll.id, requestingUserId: h.ids.admin, optionId: p.options[2]!.id, now: hours(3) });
    expect(r.ok).toBe(true);
    expect(h.eventRepo.events[0]?.startsAt.getTime()).toBe(p.options[2]!.startsAt!.getTime());
  });

  it("refusée : sondage en cours, pas un sondage de dates, membre simple, sans aucun Oui", async () => {
    const p = await createDates();
    expect(await h.pollService.createEvent({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(1) })).toMatchObject({ ok: false, error: "NOT_FINISHED" });
    await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(2) });
    expect(await h.pollService.createEvent({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(3) })).toMatchObject({ ok: false, error: "NO_BEST_DATE" });
    expect(await h.pollService.createEvent({ pollId: p.poll.id, requestingUserId: h.ids.member, now: hours(3) })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    const choix = await createChoix();
    await h.pollService.close({ pollId: choix.poll.id, requestingUserId: h.ids.admin, now: hours(2) });
    expect(await h.pollService.createEvent({ pollId: choix.poll.id, requestingUserId: h.ids.admin, now: hours(3) })).toMatchObject({ ok: false, error: "NOT_DATES" });
  });

  it("la date retenue passée : refus clair (INVALID_INPUT), aucun événement", async () => {
    const p = await finished();
    const r = await h.pollService.createEvent({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: days(30) });
    expect(r).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    expect(h.eventRepo.events).toHaveLength(0);
  });

  it("droits relus : un administrateur rétrogradé entre-temps ne crée plus rien", async () => {
    const p = await finished();
    const membership = h.groupRepo.memberships.find((m) => m.userId === h.ids.admin);
    if (membership) membership.role = "MEMBRE";
    expect(await h.pollService.createEvent({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(3) })).toMatchObject({ ok: false, error: "FORBIDDEN" });
  });
});

describe("« À la une » et paramètres", () => {
  it("le sondage en cours non répondu d'abord, sinon le plus récent ; rien si aucun en cours", async () => {
    expect(await h.pollService.forUne({ groupId: h.groupId, requestingUserId: h.ids.member, now: T0 })).toMatchObject({ ok: true, value: null });
    const first = await createChoix({ question: "Premier ?" });
    const second = await createChoix({ question: "Deuxième ?" }, h.ids.mod);
    const later = hours(1);
    // Aucun n'est répondu : le plus récent
    const [a, b] = [first, second];
    expect(b.poll.id).not.toBe(a.poll.id);
    h.pollRepo.polls.find((p) => p.id === b.poll.id)!.createdAt = hours(0.5);
    const u1 = await h.pollService.forUne({ groupId: h.groupId, requestingUserId: h.ids.member, now: later });
    expect(u1.ok && u1.value?.poll.question).toBe("Deuxième ?");
    // Il a répondu au plus récent : le non répondu remonte
    await h.pollService.respond({ pollId: b.poll.id, requestingUserId: h.ids.member, reponses: [pick(b, 0)], now: later });
    const u2 = await h.pollService.forUne({ groupId: h.groupId, requestingUserId: h.ids.member, now: later });
    expect(u2.ok && u2.value?.poll.question).toBe("Premier ?");
    // Tout est répondu : le plus récent
    await h.pollService.respond({ pollId: a.poll.id, requestingUserId: h.ids.member, reponses: [pick(a, 0)], now: later });
    const u3 = await h.pollService.forUne({ groupId: h.groupId, requestingUserId: h.ids.member, now: later });
    expect(u3.ok && u3.value?.poll.question).toBe("Deuxième ?");
    expect(await h.pollService.forUne({ groupId: h.groupId, requestingUserId: h.ids.outsider, now: later })).toMatchObject({ ok: false, error: "FORBIDDEN" });
  });

  it("paramètres : lecture par les membres, modification par un administrateur seulement, bornes", async () => {
    expect(await h.pollService.getSettings({ groupId: h.groupId, requestingUserId: h.ids.member, now: T0 })).toMatchObject({ ok: true, value: { dureeParDefautJours: 3, seuilDebatPct: 60 } });
    expect(await h.pollService.updateSettings({ groupId: h.groupId, requestingUserId: h.ids.mod, patch: { seuilDebatPct: 70 }, now: T0 })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await h.pollService.updateSettings({ groupId: h.groupId, requestingUserId: h.ids.admin, patch: { seuilDebatPct: 100 }, now: T0 })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    expect(await h.pollService.updateSettings({ groupId: h.groupId, requestingUserId: h.ids.admin, patch: { dureeParDefautJours: 91 }, now: T0 })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    expect(await h.pollService.updateSettings({ groupId: h.groupId, requestingUserId: h.ids.admin, patch: { seuilDebatPct: 70, dureeParDefautJours: 7 }, now: T0 })).toMatchObject({ ok: true, value: { dureeParDefautJours: 7, seuilDebatPct: 70 } });
  });
});

describe("rappel 24 h avant la clôture", () => {
  it("part une seule fois, seulement aux non-répondants encore membres actifs", async () => {
    const p = await createChoix({ anonyme: false });
    await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: [pick(p, 0)], now: hours(1) });
    const at = p.poll.reminderAt!;
    expect(at.getTime()).toBe(hours(-24, p.poll.endsAt).getTime());
    // Trop tôt : rien.
    expect(await h.pollNotifier.deliver({ pollId: p.poll.id, stage: "reminder", now: hours(-1, at) })).toEqual({ delivered: false });
    // Un membre est parti avant l'envoi : droits relus.
    const leaver = h.groupRepo.memberships.find((m) => m.userId === h.ids.third);
    if (leaver) leaver.status = "PARTI";
    expect(await h.pollNotifier.deliver({ pollId: p.poll.id, stage: "reminder", now: at })).toEqual({ delivered: true });
    const sent = () => h.notificationRepo.notifications.filter((n) => n.type === "SONDAGE_RAPPEL").map((n) => n.userId).sort();
    expect(sent()).toEqual([h.ids.admin, h.ids.mod, h.ids.other].sort());
    // Rejeu (tâche différée + balayage) : aucun doublon.
    expect(await h.pollNotifier.deliver({ pollId: p.poll.id, stage: "reminder", now: hours(1, at) })).toEqual({ delivered: false });
    await h.pollNotifier.sweepDue({ now: hours(2, at) });
    expect(sent()).toHaveLength(3);
  });

  it("ne part plus une fois le sondage terminé (échéance == now)", async () => {
    const p = await createChoix();
    expect(await h.pollNotifier.deliver({ pollId: p.poll.id, stage: "reminder", now: p.poll.endsAt })).toEqual({ delivered: false });
  });
});
