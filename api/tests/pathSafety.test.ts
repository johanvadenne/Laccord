import { describe, expect, it } from "vitest";
import { buildAppHarness } from "./support/appHarness";

/** Un identifiant de chemin ou un parametre de requete contenant un NUL ou un substitut isole : 400 typee, jamais 500, pour toutes les routes. */
describe("identifiants de chemin et parametres : caracteres interdits", () => {
  it("%00 dans un segment de chemin donne 400 sur des routes de toutes les tranches", async () => {
    const h = buildAppHarness();
    const u = await h.repos.authRepo.createUser({ email: "a@example.test", name: "A" });
    const headers = { cookie: await h.cookieFor(u.id) };
    for (const path of ["/groups/%00/members/x/fiche", "/groups/%00/participants", "/sujets/%00", "/projects/%00", "/me/export/%00/revoquer", "/groups/g/members/%00/fiche", "/sondages/%00", "/agenda/evenements/%00", "/arguments/%00/replies", "/groups/%C0%00x/projects"]) {
      for (const method of ["GET", "POST"]) {
        const res = await h.app.request(path, { method, headers });
        expect(res.status, `${method} ${path}`).toBe(400);
        expect(((await res.json()) as { error: string }).error).toBe("INVALID_INPUT");
      }
    }
  });
  it("%00 ou substitut isole dans la query : 400 ; les requetes normales passent", async () => {
    const h = buildAppHarness();
    const u = await h.repos.authRepo.createUser({ email: "a@example.test", name: "A" });
    const headers = { cookie: await h.cookieFor(u.id) };
    expect((await h.app.request("/notifications?groupId=%00", { headers })).status).toBe(400);
    expect((await h.app.request("/notifications?groupId=g%2F1", { headers })).status).not.toBe(400);
    expect((await h.app.request("/groups", { headers })).status).toBe(200);
    expect((await h.app.request("/groups/%E0%A4%A", { headers })).status).not.toBe(500); // pourcentage mal forme
  });
});
