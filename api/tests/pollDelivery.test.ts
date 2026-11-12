import { beforeEach, describe, expect, it } from "vitest";
import type { PollDetail } from "../src/domain/pollService";
import { POLL_CLAIM_RETRY_MS } from "../src/domain/pollNotifier";
import { buildPollHarness, hours, T0, type PollHarness } from "./support/pollHarness";

/** LIVRAISON-1 : un compteur d'echecs par etape, etapes abandonnees a la cloture, resultats planifies apres l'echeance, destinataires figes. */
let h: PollHarness;
beforeEach(async () => {
  h = await buildPollHarness();
  // Les membres du decor sont la depuis toujours (la date d'adhesion borne les destinataires des resultats).
  for (const m of h.groupRepo.memberships) m.createdAt = new Date(0);
});

async function create(over: Record<string, unknown> = {}): Promise<PollDetail> {
  const r = await h.pollService.create({ groupId: h.groupId, requestingUserId: h.ids.admin, question: "Q ?", format: "CHOIX", options: ["A", "B"], now: T0, ...over });
  if (!r.ok) throw new Error(r.message);
  return r.value;
}

describe("un compteur d'echecs par etape", () => {
  it("epuiser les tentatives de la publication n'empeche ni le rappel ni les resultats", async () => {
    const p = await create();
    const poll = h.pollRepo.polls.find((x) => x.id === p.poll.id)!;
    poll.publishNotifiedAt = null;
    poll.publishClaimedAt = null;
    for (let i = 0; i < 8; i++) {
      await h.pollRepo.claimDelivery("publish", p.poll.id, hours(i * 2), POLL_CLAIM_RETRY_MS);
      await h.pollRepo.releaseDeliveryClaim("publish", p.poll.id, hours(i * 2));
    }
    expect(poll.publishAttempts).toBe(8);
    expect(poll.reminderAttempts).toBe(0);
    expect(poll.resultsAttempts).toBe(0);
    expect(await h.pollRepo.listDeliveryDue("publish", hours(30), 10, POLL_CLAIM_RETRY_MS)).toHaveLength(0);
    expect((await h.pollRepo.listDeliveryDue("results", p.poll.endsAt, 10, POLL_CLAIM_RETRY_MS)).map((x) => x.id)).toEqual([p.poll.id]);
  });
});

describe("etapes abandonnees quand le sondage est termine", () => {
  it("cloture anticipee : publication et rappel non diffuses sortent des balayages", async () => {
    const p = await create();
    h.pollRepo.polls.find((x) => x.id === p.poll.id)!.publishNotifiedAt = null;
    await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(2) });
    const poll = h.pollRepo.polls.find((x) => x.id === p.poll.id)!;
    expect(poll.publishNotifiedAt).not.toBeNull();
    expect(poll.reminderSentAt).not.toBeNull();
    expect(await h.pollRepo.listDeliveryDue("publish", hours(3), 10, POLL_CLAIM_RETRY_MS)).toHaveLength(0);
  });

  it("echeance atteinte sans diffusion : le balayage abandonne la publication et le rappel", async () => {
    const p = await create();
    const poll = h.pollRepo.polls.find((x) => x.id === p.poll.id)!;
    poll.publishNotifiedAt = null;
    poll.reminderSentAt = null;
    await h.pollNotifier.sweepDue({ now: hours(1, p.poll.endsAt) });
    expect(poll.publishNotifiedAt).not.toBeNull();
    expect(poll.reminderSentAt).not.toBeNull();
  });
});

describe("resultats planifies apres l'echeance", () => {
  it("la tache des resultats part une seconde apres l'echeance", async () => {
    const p = await create();
    const job = h.scheduler.jobs.find((j) => j.stage === "results" && j.pollId === p.poll.id);
    expect(job?.at.getTime()).toBe(p.poll.endsAt.getTime() + 1000);
  });
});

describe("destinataires figes a la cloture", () => {
  it("un rejeu des resultats ne notifie pas un membre arrive apres la fin", async () => {
    const p = await create({ anonyme: false });
    await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(2) });
    const before = h.notificationRepo.notifications.filter((n) => n.type === "SONDAGE_RESULTATS").length;
    const late = await h.addUser("late" as never, "MEMBRE");
    const membership = h.groupRepo.memberships.find((m) => m.userId === late)!;
    membership.createdAt = hours(5);
    // Rejeu : revendication perimee remise a zero.
    const poll = h.pollRepo.polls.find((x) => x.id === p.poll.id)!;
    poll.resultsNotifiedAt = null;
    poll.resultsClaimedAt = null;
    await h.pollNotifier.deliver({ pollId: p.poll.id, stage: "results", now: hours(6) });
    const results = h.notificationRepo.notifications.filter((n) => n.type === "SONDAGE_RESULTATS");
    expect(results.map((n) => n.userId)).not.toContain(late);
    expect(results.length).toBe(before);
  });
});

describe("rappel : pas de requete par membre (PERF-1)", () => {
  it("une seule lecture des participants pour tout le groupe", async () => {
    const p = await create({ anonyme: false });
    await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: [{ optionId: p.options[0]!.id }], now: hours(1) });
    let perMember = 0;
    let bulk = 0;
    const among = h.pollRepo.participatedAmong.bind(h.pollRepo);
    h.pollRepo.participatedAmong = async (ids: string[], userId: string) => {
      perMember += 1;
      return among(ids, userId);
    };
    const listIds = h.pollRepo.listParticipantIds.bind(h.pollRepo);
    h.pollRepo.listParticipantIds = async (pollId: string) => {
      bulk += 1;
      return listIds(pollId);
    };
    await h.pollNotifier.deliver({ pollId: p.poll.id, stage: "reminder", now: p.poll.reminderAt! });
    expect(perMember).toBe(0);
    expect(bulk).toBe(1);
    const sent = h.notificationRepo.notifications.filter((n) => n.type === "SONDAGE_RAPPEL").map((n) => n.userId);
    expect(sent).not.toContain(h.ids.member);
    expect(sent.length).toBeGreaterThan(0);
  });
});

describe("ANTISPAM-1 : plafonds par groupe, en plus du plafond par auteur et par heure", () => {
  const make = (who: string, now = T0) => h.pollService.create({ groupId: h.groupId, requestingUserId: who, question: "Q ?", format: "CHOIX", options: ["A", "B"], now });

  it("20 sondages EN COURS au plus par groupe, tous auteurs confondus", async () => {
    for (let i = 0; i < 20; i++) expect((await make(h.ids.admin)).ok).toBe(true);
    const refused = await make(h.ids.mod);
    expect(refused).toMatchObject({ ok: false, error: "TOO_MANY_POLLS" });
    if (!refused.ok) expect(refused.message).toMatch(/en cours/);
    // Clôturer un sondage libère une place.
    const first = h.pollRepo.polls[0]!;
    await h.pollService.close({ pollId: first.id, requestingUserId: h.ids.admin, now: hours(1) });
    expect((await make(h.ids.mod, hours(1))).ok).toBe(true);
  });

  it("40 sondages au plus par groupe et par jour, même terminés", async () => {
    const at = (i: number) => new Date(T0.getTime() + i * 10 * 60_000);
    for (let i = 0; i < 40; i++) {
      const r = await make(i % 2 === 0 ? h.ids.admin : h.ids.mod, at(i));
      if (!r.ok) throw new Error(`${i}: ${r.message}`);
      await h.pollService.close({ pollId: r.value.poll.id, requestingUserId: h.ids.admin, now: new Date(at(i).getTime() + 60_000) });
    }
    const refused = await make(h.ids.admin, at(41));
    expect(refused).toMatchObject({ ok: false, error: "TOO_MANY_POLLS" });
    if (!refused.ok) expect(refused.message).toMatch(/dans la journée/);
    // Le lendemain, la fenêtre glissante est libre.
    expect((await make(h.ids.admin, hours(31))).ok).toBe(true);
  });
});
