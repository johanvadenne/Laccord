import { describe, expect, it } from "vitest";
import { buildAppHarness } from "./support/appHarness";

/** EVAL-1 : toute route JSON de l'API répond 400 typée (jamais 500) à un corps mal formé ou invalide, sans corps Zod brut. */
describe("validation commune des routes JSON", () => {
  async function setup() {
    const harness = buildAppHarness();
    const group = await harness.repos.groupRepo.createGroup({ name: "Village" });
    const u = await harness.repos.authRepo.createUser({ email: "a@example.test", name: "a" });
    await harness.repos.groupRepo.createMembership({ userId: u.id, groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
    const cookie = await harness.cookieFor(u.id);
    const post = (path: string, body: string) =>
      harness.app.request(path, { method: "POST", headers: { cookie, "content-type": "application/json" }, body });
    return { post, group, harness, cookie };
  }

  it("JSON mal formé -> 400 INVALID_JSON sur les routes d'événements, de projets et de groupes", async () => {
    const { post, group } = await setup();
    for (const path of [`/groups/${group.id}/evenements`, `/groups/${group.id}/projects`, "/groups"]) {
      const res = await post(path, "{not json");
      expect(res.status, path).toBe(400);
      const body = (await res.json()) as { error: string; message: string };
      expect(body.error).toBe("INVALID_JSON");
      expect(body.message).toMatch(/JSON/);
    }
  });

  it("JSON mal formé sur une route PUT (réponse à un événement)", async () => {
    const { harness, cookie } = await setup();
    const res = await harness.app.request("/agenda/evenements/x/reponse", {
      method: "PUT",
      headers: { cookie, "content-type": "application/json" },
      body: "{oops",
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe("INVALID_JSON");
  });

  it("corps invalide -> 400 INVALID_INPUT avec liste de champs, sans structure Zod", async () => {
    const { post, group } = await setup();
    const res = await post(`/groups/${group.id}/evenements`, JSON.stringify({ titre: 12, startsAt: "demain" }));
    expect(res.status).toBe(400);
    const text = await res.text();
    expect(text).not.toContain("ZodError");
    expect(text).not.toContain('"issues"');
    const body = JSON.parse(text) as { error: string; message: string; fields: { path: string; message: string }[] };
    expect(body.error).toBe("INVALID_INPUT");
    expect(body.message).toMatch(/invalide/i);
    expect(body.fields.map((f) => f.path)).toEqual(expect.arrayContaining(["titre", "startsAt"]));
  });
});
