import { beforeEach, describe, expect, it } from "vitest";
import type { PollDetail } from "../src/domain/pollService";
import { buildPollHarness, days, hours, T0, type PollHarness } from "./support/pollHarness";

/** PASSERELLES-1 : idempotence par cle (sourcePollId), rejeu apres echec du rattachement, projet du sujet EXISTANT. */
let h: PollHarness;
beforeEach(async () => {
  h = await buildPollHarness();
});

async function disagreedPoll(): Promise<PollDetail> {
  const r = await h.pollService.create({ groupId: h.groupId, requestingUserId: h.ids.admin, question: "Quel theme ?", format: "CHOIX", options: ["A", "B"], anonyme: false, resultatsApresReponse: false, now: T0 });
  if (!r.ok) throw new Error(r.message);
  for (const [who, i] of [[h.ids.member, 0], [h.ids.other, 0], [h.ids.third, 1], [h.ids.mod, 1]] as const) {
    await h.pollService.respond({ pollId: r.value.poll.id, requestingUserId: who, reponses: [{ optionId: r.value.options[i]!.id }], now: hours(1) });
  }
  await h.pollService.close({ pollId: r.value.poll.id, requestingUserId: h.ids.admin, now: hours(2) });
  return r.value;
}

async function datesPoll(): Promise<PollDetail> {
  const r = await h.pollService.create({ groupId: h.groupId, requestingUserId: h.ids.admin, question: "Quand ?", format: "DATES", dates: [{ startsAt: days(10) }, { startsAt: days(12) }], now: T0 });
  if (!r.ok) throw new Error(r.message);
  await h.pollService.respond({ pollId: r.value.poll.id, requestingUserId: h.ids.member, reponses: r.value.options.map((o, i) => ({ optionId: o.id, valeur: i === 1 ? ("OUI" as const) : ("NON" as const) })), now: hours(1) });
  await h.pollService.close({ pollId: r.value.poll.id, requestingUserId: h.ids.admin, now: hours(2) });
  return r.value;
}

describe("passerelle debat : une seule creation, rejouable", () => {
  it("echec du rattachement apres la creation du sujet : le rejeu ne cree pas de doublon", async () => {
    const p = await disagreedPoll();
    const project = await h.projectRepo.createProject({ groupId: h.groupId, name: "Fete", createdByUserId: h.ids.admin });
    h.pollRepo.failNextLink = true;
    await expect(h.pollService.createDebate({ pollId: p.poll.id, requestingUserId: h.ids.admin, projectId: project.id, now: hours(3) })).rejects.toThrow();
    expect(h.sujetRepo.sujets).toHaveLength(1);
    const replay = await h.pollService.createDebate({ pollId: p.poll.id, requestingUserId: h.ids.admin, projectId: project.id, now: hours(4) });
    expect(replay).toMatchObject({ ok: true, value: { created: true, sujetId: h.sujetRepo.sujets[0]!.id } });
    expect(h.sujetRepo.sujets).toHaveLength(1);
    expect((await h.pollRepo.findById(p.poll.id))?.debatSujetId).toBe(h.sujetRepo.sujets[0]!.id);
  });

  it("appels paralleles : un seul sujet, created:true une seule fois", async () => {
    const p = await disagreedPoll();
    const project = await h.projectRepo.createProject({ groupId: h.groupId, name: "Fete", createdByUserId: h.ids.admin });
    const results = await Promise.all(Array.from({ length: 6 }, () => h.pollService.createDebate({ pollId: p.poll.id, requestingUserId: h.ids.admin, projectId: project.id, now: hours(3) })));
    expect(results.every((r) => r.ok)).toBe(true);
    expect(results.filter((r) => r.ok && r.value.created)).toHaveLength(1);
    expect(h.sujetRepo.sujets).toHaveLength(1);
    expect(new Set(results.map((r) => (r.ok ? r.value.sujetId : ""))).size).toBe(1);
  });

  it("created:false renvoie le projet du sujet EXISTANT, pas celui de la demande", async () => {
    const p = await disagreedPoll();
    const first = await h.projectRepo.createProject({ groupId: h.groupId, name: "Premier", createdByUserId: h.ids.admin });
    const second = await h.projectRepo.createProject({ groupId: h.groupId, name: "Second", createdByUserId: h.ids.admin });
    await h.pollService.createDebate({ pollId: p.poll.id, requestingUserId: h.ids.admin, projectId: first.id, now: hours(3) });
    const again = await h.pollService.createDebate({ pollId: p.poll.id, requestingUserId: h.ids.admin, projectId: second.id, now: hours(4) });
    expect(again).toMatchObject({ ok: true, value: { created: false, projectId: first.id } });
    expect(h.sujetRepo.sujets).toHaveLength(1);
  });
});

describe("passerelle evenement : une seule creation, rejouable", () => {
  it("echec du rattachement apres la creation de l'evenement : le rejeu ne cree pas de doublon", async () => {
    const p = await datesPoll();
    h.pollRepo.failNextLink = true;
    await expect(h.pollService.createEvent({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(3) })).rejects.toThrow();
    expect(h.eventRepo.events).toHaveLength(1);
    const replay = await h.pollService.createEvent({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(4) });
    expect(replay).toMatchObject({ ok: true, value: { created: true, eventId: h.eventRepo.events[0]!.id } });
    expect(h.eventRepo.events).toHaveLength(1);
  });

  it("appels paralleles : un seul evenement, created:true une seule fois", async () => {
    const p = await datesPoll();
    const results = await Promise.all(Array.from({ length: 5 }, () => h.pollService.createEvent({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(3) })));
    expect(results.every((r) => r.ok)).toBe(true);
    expect(results.filter((r) => r.ok && r.value.created)).toHaveLength(1);
    expect(h.eventRepo.events).toHaveLength(1);
  });
});
