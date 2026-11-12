import { describe, expect, it } from "vitest";
import { buildAppHarness } from "./support/appHarness";

describe("etapes du createur : routes", () => {
  it("visibles de l'administrateur, 403 pour un membre, fermables et fermees pour de bon", async () => {
    const h = buildAppHarness();
    const { authRepo, groupRepo } = h.repos;
    const admin = await authRepo.createUser({ email: "a@example.test", name: "A" });
    const member = await authRepo.createUser({ email: "m@example.test", name: "M" });
    const group = await groupRepo.createGroup({ name: "G" });
    await groupRepo.createMembership({ userId: admin.id, groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
    await groupRepo.createMembership({ userId: member.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });
    const call = async (method: string, who: string | null) => h.app.request(`/groups/${group.id}/etapes-createur${method === "POST" ? "/fermer" : ""}`, { method, headers: who ? { cookie: await h.cookieFor(who) } : {} });
    expect((await call("GET", null)).status).toBe(401);
    expect((await call("GET", member.id)).status).toBe(403);
    expect((await call("POST", member.id)).status).toBe(403);
    const r = (await (await call("GET", admin.id)).json()) as { visible: boolean; steps: Array<{ key: string; done: boolean }> };
    expect(r.visible).toBe(true);
    expect(r.steps.map((s) => s.key)).toEqual(["INVITER", "PROJET", "ANNONCE", "REGLAGES"]);
    expect(r.steps[0]?.done).toBe(true); // deux membres actifs
    expect((await call("POST", admin.id)).status).toBe(200);
    expect(((await (await call("GET", admin.id)).json()) as { visible: boolean }).visible).toBe(false);
  });
});
