import { describe, expect, it, vi } from "vitest";
import { createEnvelopeCodec } from "../src/domain/pollSecret";
import { buildAppHarness } from "./support/appHarness";

/**
 * SCELLEMENT-DEGRADE : une enveloppe illisible (cle perdue, enveloppe copiee) ne doit jamais produire un 500. Le sondage reste clos mais
 * non scelle ; les routes repondent avec une erreur TYPEE (503 SEALING_PENDING + Retry-After, ou 409), le blocage est journalise sans
 * identifiant de personne, et la reprise est automatique des que la cause disparait.
 */
const DAY = 86_400_000;

async function setup() {
  const harness = buildAppHarness();
  const { groupRepo, authRepo } = harness.repos;
  const group = await groupRepo.createGroup({ name: "Village du Lac" });
  const users: Record<string, string> = {};
  for (const [key, role] of [["admin", "ADMINISTRATEUR"], ["m1", "MEMBRE"], ["m2", "MEMBRE"], ["m3", "MEMBRE"]] as const) {
    const u = await authRepo.createUser({ email: `${key}@example.test`, name: key });
    users[key] = u.id;
    await groupRepo.createMembership({ userId: u.id, groupId: group.id, role, status: "ACTIF" });
  }
  async function call(method: string, path: string, who: string, body?: unknown) {
    const headers: Record<string, string> = { cookie: await harness.cookieFor(users[who]!) };
    if (body !== undefined) headers["content-type"] = "application/json";
    return harness.app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  }
  const created = (await (await call("POST", `/groups/${group.id}/sondages`, "admin", { question: "Quel theme ?", format: "CHOIX", options: ["A", "B"] })).json()) as { id: string; options: Array<{ id: string }> };
  for (const m of ["m1", "m2", "m3"]) {
    const r = await call("PUT", `/sondages/${created.id}/reponse`, m, { reponses: [{ optionId: created.options[0]!.id }] });
    expect(r.status).toBe(200);
  }
  return { ...harness, call, users, poll: created };
}

describe("sondage clos dont le scellement est bloque", () => {
  it("cloture, resultats et reponse : erreurs typees (503 SEALING_PENDING avec Retry-After, 409), jamais 500 ; reprise automatique", async () => {
    const t = await setup();
    const good = t.repos.pollRepo.codec;
    t.repos.pollRepo.codec = createEnvelopeCodec({ current: "une-autre-cle-serveur-de-test" });
    const logs: string[] = [];
    const spies = (["error", "warn", "log"] as const).map((m) => vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(" "))));
    try {
      // 1. Cloture : le sondage est clos, le scellement est reporte.
      const closed = await t.call("POST", `/sondages/${t.poll.id}/cloturer`, "admin");
      expect(closed.status).toBe(503);
      expect(closed.headers.get("retry-after")).toMatch(/^\d+$/);
      expect(await closed.json()).toMatchObject({ error: "SEALING_PENDING" });
      // 2. Resultats : meme erreur typee.
      const results = await t.call("GET", `/sondages/${t.poll.id}/resultats`, "m1");
      expect(results.status).toBe(503);
      expect(results.headers.get("retry-after")).toMatch(/^\d+$/);
      expect(await results.json()).toMatchObject({ error: "SEALING_PENDING" });
      // 3. Reponse sur un sondage clos : 409 POLL_CLOSED (typee), pas de 500.
      const answer = await t.call("PUT", `/sondages/${t.poll.id}/reponse`, "m1", { reponses: [{ optionId: t.poll.options[1]!.id }] });
      expect(answer.status).toBe(409);
      expect(await answer.json()).toMatchObject({ error: "POLL_CLOSED" });
      // 4. Clore une seconde fois : 409 ALREADY_CLOSED. Lire le detail reste possible (resultats masques, raison SCELLEMENT).
      expect((await t.call("POST", `/sondages/${t.poll.id}/cloturer`, "admin")).status).toBe(409);
      const detail = await t.call("GET", `/sondages/${t.poll.id}`, "m1");
      expect(detail.status).toBe(200);
      expect(await detail.json()).toMatchObject({ resultatsVisibles: false, resultatsMasquesRaison: "SCELLEMENT" });
    } finally {
      for (const s of spies) s.mockRestore();
    }
    // Le blocage est journalise, sans aucun identifiant de personne.
    const blocked = logs.filter((l) => l.includes("scellement bloqué"));
    expect(blocked.length).toBeGreaterThan(0);
    for (const l of logs) for (const id of Object.values(t.users)) expect(l).not.toContain(id);
    expect(t.repos.pollRepo.polls[0]?.sealedAt).toBeNull();
    expect(t.repos.pollRepo.ballots).toHaveLength(0);

    // Reprise automatique : la cle revient, la lecture suivante scelle (le sondage etait deja termine).
    t.repos.pollRepo.codec = good;
    void DAY;
    const results = await t.call("GET", `/sondages/${t.poll.id}/resultats`, "m1");
    expect(results.status).toBe(200);
    expect(t.repos.pollRepo.polls[0]?.sealedAt).not.toBeNull();
    expect(t.repos.pollRepo.ballots).toHaveLength(3);
  });
});
