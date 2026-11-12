import { describe, expect, it } from "vitest";
import { env } from "../src/env";
import { buildAppHarness } from "./support/appHarness";

/** Tranche 19 : GET /groups/{groupId}/invitations (liens actifs, administrateur actif seulement). */
async function setup() {
  const harness = buildAppHarness();
  const { authRepo, groupRepo } = harness.repos;
  const group = await groupRepo.createGroup({ name: "Village du Lac" });
  const other = await groupRepo.createGroup({ name: "Autre village" });
  const people: Record<string, { id: string; cookie: string }> = {};
  const add = async (key: string, role: "ADMINISTRATEUR" | "MODERATEUR" | "MEMBRE", status: "ACTIF" | "SUSPENDU" | "EN_ATTENTE" | "PARTI" = "ACTIF", groupId = group.id) => {
    const user = await authRepo.createUser({ email: `${key}@example.test`, name: key });
    await groupRepo.createMembership({ userId: user.id, groupId, role, status });
    people[key] = { id: user.id, cookie: await harness.cookieFor(user.id) };
  };
  await add("admin", "ADMINISTRATEUR");
  await add("modo", "MODERATEUR");
  await add("simple", "MEMBRE");
  await add("susp", "MEMBRE", "SUSPENDU");
  await add("attente", "MEMBRE", "EN_ATTENTE");
  await add("parti", "MEMBRE", "PARTI");
  await add("autreAdmin", "ADMINISTRATEUR", "ACTIF", other.id);
  const stranger = await authRepo.createUser({ email: "dehors@example.test", name: "dehors" });
  people.dehors = { id: stranger.id, cookie: await harness.cookieFor(stranger.id) };
  const list = (as: string | null, groupId = group.id) =>
    harness.app.request(`/groups/${groupId}/invitations`, { headers: as ? { cookie: people[as]!.cookie } : {} });
  const invite = (groupId: string, token: string, over: { expiresAt?: Date | null; createdAt?: Date } = {}) =>
    groupRepo.createInvitation({ groupId, token, expiresAt: over.expiresAt ?? null, createdByUserId: people.admin!.id }).then((inv) => {
      if (over.createdAt) inv.createdAt = over.createdAt;
      return inv;
    });
  return { harness, group, other, people, list, invite };
}

describe("GET /groups/{groupId}/invitations", () => {
  it("401 sans session, corps d'erreur typé", async () => {
    const { list } = await setup();
    const res = await list(null);
    expect(res.status).toBe(401);
    expect(await res.json()).toHaveProperty("error");
  });

  it("administrateur actif : liste vide quand aucun lien n'existe (et rien n'est créé en lisant)", async () => {
    const { harness, list } = await setup();
    for (let i = 0; i < 3; i++) {
      const res = await list("admin");
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual([]);
    }
    expect(harness.repos.groupRepo.invitations).toHaveLength(0);
  });

  it("Cache-Control: no-store sur la réponse (elle porte des jetons) : 200 comme refus", async () => {
    const { group, list, invite } = await setup();
    await invite(group.id, "tok-cache");
    const ok = await list("admin");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
    const refused = await list("simple");
    expect(refused.status).toBe(403);
    expect(refused.headers.get("cache-control")).toBe("no-store");
  });

  it("ne renvoie que les liens actifs, le plus récent d'abord, avec l'URL exacte, sans jeton ni auteur", async () => {
    const { harness, group, list, invite } = await setup();
    const now = Date.now();
    await invite(group.id, "tok-ancien", { createdAt: new Date(now - 3 * 86_400_000) });
    const revoked = await invite(group.id, "tok-revoque", { createdAt: new Date(now - 2 * 86_400_000) });
    await harness.repos.groupRepo.revokeInvitation(revoked.id, new Date(now - 1000));
    await invite(group.id, "tok-expire", { expiresAt: new Date(now - 60_000), createdAt: new Date(now - 86_400_000) });
    const recent = await invite(group.id, "tok-recent", { expiresAt: new Date(now + 86_400_000), createdAt: new Date(now - 1000) });
    const res = await list("admin");
    expect(res.status).toBe(200);
    const body = (await res.json()) as Array<Record<string, unknown>>;
    expect(body.map((i) => i.url)).toEqual([
      `${env.webBaseUrl}/rejoindre/tok-recent`,
      `${env.webBaseUrl}/rejoindre/tok-ancien`,
    ]);
    expect(body[0]).toEqual({
      id: recent.id,
      url: `${env.webBaseUrl}/rejoindre/tok-recent`,
      expiresAt: new Date(now + 86_400_000).toISOString(),
      createdAt: new Date(now - 1000).toISOString(),
    });
    expect(Object.keys(body[1]!).sort()).toEqual(["createdAt", "expiresAt", "id", "url"]);
    expect(JSON.stringify(body)).not.toContain("createdByUserId");
  });

  it("un lien désactivé disparaît de la liste et ne permet plus de rejoindre", async () => {
    const { harness, group, people, list } = await setup();
    const created = await harness.app.request(`/groups/${group.id}/invitations`, { method: "POST", headers: { cookie: people.admin!.cookie } });
    expect(created.status).toBe(201);
    const { id, token } = (await created.json()) as { id: string; token: string };
    expect(((await (await list("admin")).json()) as unknown[]).length).toBe(1);
    const revoke = await harness.app.request(`/groups/${group.id}/invitations/${id}/revoke`, { method: "POST", headers: { cookie: people.admin!.cookie } });
    expect(revoke.status).toBe(200);
    expect(await (await list("admin")).json()).toEqual([]);
    const info = await harness.app.request(`/invitations/${token}`);
    expect(info.status).not.toBe(200);
  });

  it("refus 403 aux corps identiques : modérateur, membre, suspendu, en attente, ancien membre, non-membre, groupe inconnu", async () => {
    const { group, invite, list } = await setup();
    await invite(group.id, "tok-secret");
    const bodies = new Set<string>();
    for (const who of ["modo", "simple", "susp", "attente", "parti", "dehors"]) {
      const res = await list(who);
      expect(res.status, who).toBe(403);
      const text = await res.text();
      expect(text).not.toContain("tok-secret");
      bodies.add(text);
    }
    const unknown = await list("dehors", "groupe-inconnu");
    expect(unknown.status).toBe(403);
    bodies.add(await unknown.text());
    expect(bodies.size).toBe(1);
  });

  it("aucune fuite entre groupes : l'administrateur d'un autre groupe est refusé, chaque administrateur ne voit que ses liens", async () => {
    const { group, other, invite, list } = await setup();
    await invite(group.id, "tok-lac");
    await invite(other.id, "tok-autre");
    expect((await list("autreAdmin", group.id)).status).toBe(403);
    expect((await list("admin", other.id)).status).toBe(403);
    const mine = (await (await list("autreAdmin", other.id)).json()) as Array<{ url: string }>;
    expect(mine.map((i) => i.url)).toEqual([`${env.webBaseUrl}/rejoindre/tok-autre`]);
  });
});
