import { beforeEach, describe, expect, it } from "vitest";
import type { PollDetail } from "../src/domain/pollService";
import { buildPollHarness, days, hours, T0, type PollHarness } from "./support/pollHarness";

/** Seuil de répondants d'un sondage anonyme (5 par défaut, réglable par groupe, minimum 3), dénominateurs et nombre de répondants. */
let h: PollHarness;
beforeEach(async () => {
  h = await buildPollHarness();
});

async function create(over: Record<string, unknown> = {}): Promise<PollDetail> {
  const r = await h.pollService.create({ groupId: h.groupId, requestingUserId: h.ids.admin, question: "Quel thème ?", format: "CHOIX", options: ["A", "B", "C"], now: T0, ...over });
  if (!r.ok) throw new Error(`${r.error} ${r.message}`);
  return r.value;
}
const answer = (p: PollDetail, who: string, index: number, now = hours(1)) =>
  h.pollService.respond({ pollId: p.poll.id, requestingUserId: who, reponses: [{ optionId: p.options[index]!.id }], now });

/** Utilisateurs supplémentaires (membres actifs) pour atteindre le seuil. */
async function extraMembers(n: number): Promise<string[]> {
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(await h.addUser(`extra${i}` as never, "MEMBRE"));
  return out;
}

describe("seuil de répondants d'un sondage anonyme", () => {
  it("5 par défaut : 4 répondants -> masqué (SEUIL), 5 -> visible", async () => {
    const p = await create();
    expect(p.seuilAnonymeMin).toBe(5);
    const everyone = [h.ids.member, h.ids.other, h.ids.third, h.ids.mod, ...(await extraMembers(1))];
    for (const [i, u] of everyone.slice(0, 4).entries()) await answer(p, u, i % 3);
    const small = await h.pollService.results({ pollId: p.poll.id, requestingUserId: h.ids.member, now: p.poll.endsAt });
    expect(small).toMatchObject({ ok: true, value: { acces: { visible: false, reason: "SEUIL" }, view: null, seuilAnonymeMin: 5 } });
    // Le scellement est définitif : le seuil atteint se vérifie sur un autre sondage à 5 répondants.
    const q = await create({ question: "Autre thème ?" });
    for (const [i, u] of everyone.entries()) await answer(q, u, i % 3);
    const big = await h.pollService.results({ pollId: q.poll.id, requestingUserId: h.ids.member, now: q.poll.endsAt });
    expect(big.ok && big.value.view?.respondents).toBe(5);
  });

  it("réglable par groupe (minimum 3), figé à la création du sondage", async () => {
    const r = (patch: Record<string, number>) => h.pollService.updateSettings({ groupId: h.groupId, requestingUserId: h.ids.admin, patch, now: T0 });
    expect(await r({ seuilAnonymeMin: 2 })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    expect(await r({ seuilAnonymeMin: 51 })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    expect(await r({ seuilAnonymeMin: 3.5 })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    expect(await r({ seuilAnonymeMin: 3 })).toMatchObject({ ok: true, value: { seuilAnonymeMin: 3 } });
    expect(await h.pollService.updateSettings({ groupId: h.groupId, requestingUserId: h.ids.mod, patch: { seuilAnonymeMin: 4 }, now: T0 })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    const p = await create();
    expect(p.seuilAnonymeMin).toBe(3);
    // Un administrateur ne peut pas abaisser le seuil APRÈS coup pour dévoiler un petit sondage.
    await r({ seuilAnonymeMin: 10 });
    expect((await h.pollService.get({ pollId: p.poll.id, requestingUserId: h.ids.member, now: hours(1) })).ok && true).toBe(true);
    const again = await h.pollService.get({ pollId: p.poll.id, requestingUserId: h.ids.member, now: hours(1) });
    expect(again.ok && again.value.seuilAnonymeMin).toBe(3);
  });

  it("un modérateur qui clôture un petit sondage anonyme ne dévoile rien : résultats masqués pour tous", async () => {
    const p = await create();
    await answer(p, h.ids.member, 0);
    await answer(p, h.ids.other, 1);
    const closed = await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.mod, now: hours(2) });
    expect(closed.ok).toBe(true);
    for (const who of [h.ids.mod, h.ids.admin, h.ids.member]) {
      const res = await h.pollService.results({ pollId: p.poll.id, requestingUserId: who, now: hours(3) });
      expect(res).toMatchObject({ ok: true, value: { acces: { visible: false, reason: "SEUIL" }, view: null } });
      expect(JSON.stringify(res)).not.toContain("pourcentage");
    }
  });

  it("le nombre de répondants d'un sondage anonyme n'est pas publié avant la fin (nominatif : oui)", async () => {
    const anon = await create();
    const nominal = await create({ anonyme: false });
    await answer(anon, h.ids.member, 0);
    await answer(nominal, h.ids.member, 0);
    const a = await h.pollService.get({ pollId: anon.poll.id, requestingUserId: h.ids.other, now: hours(2) });
    const n = await h.pollService.get({ pollId: nominal.poll.id, requestingUserId: h.ids.other, now: hours(2) });
    expect(a.ok && a.value.participantCount).toBeNull();
    expect(n.ok && n.value.participantCount).toBe(1);
    const list = await h.pollService.list({ groupId: h.groupId, requestingUserId: h.ids.other, now: hours(2) });
    expect(list.ok && list.value.items.find((i) => i.poll.id === anon.poll.id)?.participantCount).toBeNull();
    const res = await h.pollService.results({ pollId: anon.poll.id, requestingUserId: h.ids.other, now: hours(2) });
    expect(res.ok && res.value.participantCount).toBeNull();
    const done = await h.pollService.get({ pollId: anon.poll.id, requestingUserId: h.ids.other, now: days(4) });
    expect(done.ok && done.value.participantCount).toBe(1);
  });
});

describe("dénominateur des pourcentages (une participation supprimée ne fait pas dépasser 100 %)", () => {
  it("anonyme : le nombre de répondants est le nombre de bulletins", async () => {
    await h.pollService.updateSettings({ groupId: h.groupId, requestingUserId: h.ids.admin, patch: { seuilAnonymeMin: 3 }, now: T0 });
    const p = await create();
    for (const [i, u] of [h.ids.member, h.ids.other, h.ids.third].entries()) await answer(p, u, i === 0 ? 0 : 1);
    // Le sondage est scellé, puis un compte est supprimé : sa participation disparaît, son bulletin reste (et le seuil aussi).
    await h.pollService.results({ pollId: p.poll.id, requestingUserId: h.ids.member, now: p.poll.endsAt });
    h.pollRepo.participations = h.pollRepo.participations.filter((x) => x.userId !== h.ids.third);
    const res = await h.pollService.results({ pollId: p.poll.id, requestingUserId: h.ids.member, now: p.poll.endsAt });
    expect(res.ok && res.value.view?.respondents).toBe(3);
    expect(res.ok && res.value.view?.options.every((o) => o.pourcentage <= 100)).toBe(true);
    expect(res.ok && res.value.view?.options.map((o) => o.pourcentage)).toEqual([33, 67, 0]);
  });

  it("nominatif : UNE seule source pour les participants et les repondants (un compte supprime emporte sa participation ET ses reponses)", async () => {
    const p = await create({ anonyme: false });
    for (const u of [h.ids.member, h.ids.other, h.ids.third]) await answer(p, u, 0);
    // Suppression de compte : la base supprime en cascade la participation et les reponses de la personne.
    h.pollRepo.participations = h.pollRepo.participations.filter((x) => x.userId !== h.ids.third);
    h.pollRepo.answers = h.pollRepo.answers.filter((x) => x.userId !== h.ids.third);
    const res = await h.pollService.results({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: p.poll.endsAt });
    expect(res.ok && res.value.view?.respondents).toBe(2);
    expect(res.ok && res.value.participantCount).toBe(2);
    expect(res.ok && res.value.view?.options[0]?.pourcentage).toBe(100);
  });
});

describe('totaux calculés une seule fois pour la page (détail puis résultats)', () => {
  async function countTallies(resultsCacheMs: number): Promise<number> {
    const local = await buildPollHarness({ resultsCacheMs });
    await local.pollService.updateSettings({ groupId: local.groupId, requestingUserId: local.ids.admin, patch: { seuilAnonymeMin: 3 }, now: T0 });
    const made = await local.pollService.create({ groupId: local.groupId, requestingUserId: local.ids.admin, question: 'Q ?', format: 'CHOIX', options: ['A', 'B'], anonyme: false, now: T0 });
    if (!made.ok) throw new Error(made.message);
    for (const u of [local.ids.member, local.ids.other, local.ids.third]) {
      await local.pollService.respond({ pollId: made.value.poll.id, requestingUserId: u, reponses: [{ optionId: made.value.options[0]!.id }], now: hours(1) });
    }
    let calls = 0;
    const original = local.pollRepo.tally.bind(local.pollRepo);
    local.pollRepo.tally = async (pollId: string, anonymous: boolean) => {
      calls += 1;
      return original(pollId, anonymous);
    };
    const end = made.value.poll.endsAt;
    await local.pollService.get({ pollId: made.value.poll.id, requestingUserId: local.ids.admin, now: end });
    await local.pollService.results({ pollId: made.value.poll.id, requestingUserId: local.ids.admin, now: end });
    return calls;
  }

  it('avec la mémorisation courte : un seul dépouillement pour get + results ; sans : deux', async () => {
    expect(await countTallies(5_000)).toBe(1);
    expect(await countTallies(0)).toBe(2);
  });
});
