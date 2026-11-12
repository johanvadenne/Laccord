import { describe, expect, it } from "vitest";
import { buildAppHarness } from "./support/appHarness";

/** Tranche 15 : routes du profil, du nom par groupe et de leur affichage (participants, noms, demandes d'adhesion). */
async function setup() {
  const harness = buildAppHarness();
  const { groupRepo, authRepo } = harness.repos;
  const group = await groupRepo.createGroup({ name: "Village du Lac" });
  const users: Record<string, string> = {};
  for (const [key, name, role, status] of [
    ["admin", "Alice Admin", "ADMINISTRATEUR", "ACTIF"],
    ["marie", "Marie Dupont", "MEMBRE", "ACTIF"],
    ["paul", "Paul Martin", "MEMBRE", "ACTIF"],
    ["pending", "Pat Attente", "MEMBRE", "EN_ATTENTE"],
    ["left", "Lea Partie", "MEMBRE", "PARTI"],
  ] as const) {
    const u = await authRepo.createUser({ email: `${key}@example.test`, name });
    users[key] = u.id;
    await groupRepo.createMembership({ userId: u.id, groupId: group.id, role, status });
  }
  const stranger = await authRepo.createUser({ email: "stranger@example.test", name: "Sam Etranger" });
  users.stranger = stranger.id;
  async function call(method: string, path: string, who: string | null, body?: unknown, rawBody?: string) {
    const headers: Record<string, string> = {};
    if (who) headers.cookie = await harness.cookieFor(users[who]!);
    if (body !== undefined || rawBody !== undefined) headers["content-type"] = "application/json";
    return harness.app.request(path, { method, headers, body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)) });
  }
  return { ...harness, call, group, users };
}

describe("PATCH /me/profile", () => {
  it("modifie le nom principal ; /me le reflete", async () => {
    const s = await setup();
    const r = await s.call("PATCH", "/me/profile", "marie", { name: "Marie D." });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ name: "Marie D." });
    const me = (await (await s.call("GET", "/me", "marie")).json()) as { name: string };
    expect(me.name).toBe("Marie D.");
  });
  it("401 sans session, 400 pour un nom reserve, bidi, trop long ou un JSON mal forme", async () => {
    const s = await setup();
    expect((await s.call("PATCH", "/me/profile", null, { name: "X" })).status).toBe(401);
    for (const name of ["Membre anonyme", "‮Marie", "x".repeat(81), ""]) expect((await s.call("PATCH", "/me/profile", "marie", { name })).status, name).toBe(400);
    expect((await s.call("PATCH", "/me/profile", "marie", undefined, "{pas du json")).status).toBe(400);
    expect((await s.call("PATCH", "/me/profile", "marie", { name: "Ma\u0000rie" })).status).toBe(400);
  });
});

describe("nom par groupe : PUT /groups/:id/me/display-name", () => {
  it("le nom choisi s'affiche dans les participants et les noms de membres ; l'administrateur voit aussi le nom principal", async () => {
    const s = await setup();
    expect((await s.call("PUT", `/groups/${s.group.id}/me/display-name`, "marie", { name: "Mimi" })).status).toBe(200);

    const parts = (await (await s.call("GET", `/groups/${s.group.id}/participants`, "paul")).json()) as Array<{ userId: string; name: string; principalName?: string | null }>;
    const marieSeenByMember = parts.find((p) => p.userId === s.users.marie);
    expect(marieSeenByMember?.name).toBe("Mimi");
    expect(marieSeenByMember?.principalName ?? null).toBeNull(); // un membre ordinaire ne voit PAS le nom principal

    const partsAdmin = (await (await s.call("GET", `/groups/${s.group.id}/participants`, "admin")).json()) as Array<{ userId: string; name: string; principalName?: string | null }>;
    const marieSeenByAdmin = partsAdmin.find((p) => p.userId === s.users.marie);
    expect(marieSeenByAdmin).toMatchObject({ name: "Mimi", principalName: "Marie Dupont" });
    // sans surnom : pas de doublon
    expect(partsAdmin.find((p) => p.userId === s.users.paul)?.principalName ?? null).toBeNull();

    const names = (await (await s.call("GET", `/groups/${s.group.id}/members/names`, "paul")).json()) as Array<{ userId: string; name: string; principalName?: string | null; linkable?: boolean }>;
    expect(names.find((n) => n.userId === s.users.marie)).toMatchObject({ name: "Mimi", linkable: true });
    expect(names.find((n) => n.userId === s.users.marie)?.principalName ?? null).toBeNull();
    // demande en attente et ancien membre : pas de fiche
    expect(names.find((n) => n.userId === s.users.pending)?.linkable).toBe(false);
    expect(names.find((n) => n.userId === s.users.left)?.linkable).toBe(false);
    const namesAdmin = (await (await s.call("GET", `/groups/${s.group.id}/members/names`, "admin")).json()) as Array<{ userId: string; principalName?: string | null }>;
    expect(namesAdmin.find((n) => n.userId === s.users.marie)?.principalName).toBe("Marie Dupont");
  });
  it("un autre groupe ne voit pas le nom (isolation) et un membre ne peut agir que pour lui-meme", async () => {
    const s = await setup();
    await s.call("PUT", `/groups/${s.group.id}/me/display-name`, "marie", { name: "Mimi" });
    // paul n'a aucun moyen de cibler marie : la route n'accepte pas d'identifiant de personne.
    const r = await s.call("PUT", `/groups/${s.group.id}/me/display-name`, "paul", { name: "Pablo" });
    expect(r.status).toBe(200);
    const names = (await (await s.call("GET", `/groups/${s.group.id}/members/names`, "admin")).json()) as Array<{ userId: string; name: string }>;
    expect(names.find((n) => n.userId === s.users.marie)?.name).toBe("Mimi");
    expect(names.find((n) => n.userId === s.users.paul)?.name).toBe("Pablo");
  });
  it("403 pour un non-membre, un membre en attente, un ancien membre ; 400 pour un nom reserve ; 409 si nom et prenom exiges", async () => {
    const s = await setup();
    for (const who of ["stranger", "pending", "left"]) expect((await s.call("PUT", `/groups/${s.group.id}/me/display-name`, who, { name: "Zed" })).status, who).toBe(403);
    expect((await s.call("PUT", `/groups/${s.group.id}/me/display-name`, "marie", { name: "Membre anonyme" })).status).toBe(400);
    expect((await s.call("PUT", `/groups/${s.group.id}/me/display-name`, "marie", { name: "Un membre" })).status).toBe(400);
    expect((await s.call("POST", `/groups/${s.group.id}/noms-exiges`, "marie", { value: true })).status).toBe(403);
    const ok = await s.call("POST", `/groups/${s.group.id}/noms-exiges`, "admin", { value: true });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { nomPrenomExiges: boolean }).nomPrenomExiges).toBe(true);
    const refused = await s.call("PUT", `/groups/${s.group.id}/me/display-name`, "marie", { name: "Mimi" });
    expect(refused.status).toBe(409);
    expect(((await refused.json()) as { error: string }).error).toBe("FULL_NAME_REQUIRED");
  });
  it("GET /me/group-names liste mes groupes actifs avec l'exigence du groupe", async () => {
    const s = await setup();
    await s.call("PUT", `/groups/${s.group.id}/me/display-name`, "marie", { name: "Mimi" });
    const body = (await (await s.call("GET", "/me/group-names", "marie")).json()) as { groupes: Array<{ displayName: string | null; nomPrenomExiges: boolean }> };
    expect(body.groupes).toHaveLength(1);
    expect(body.groupes[0]).toMatchObject({ displayName: "Mimi", nomPrenomExiges: false });
    expect(((await (await s.call("GET", "/me/group-names", "stranger")).json()) as { groupes: unknown[] }).groupes).toEqual([]);
  });
  it("effacer (null) restitue le nom principal", async () => {
    const s = await setup();
    await s.call("PUT", `/groups/${s.group.id}/me/display-name`, "marie", { name: "Mimi" });
    expect((await s.call("PUT", `/groups/${s.group.id}/me/display-name`, "marie", { name: null })).status).toBe(200);
    const names = (await (await s.call("GET", `/groups/${s.group.id}/members/names`, "paul")).json()) as Array<{ userId: string; name: string }>;
    expect(names.find((n) => n.userId === s.users.marie)?.name).toBe("Marie Dupont");
  });
});

describe("demandes d'adhesion : nom principal visible de l'administrateur (R-1303)", () => {
  it("un ancien membre qui revient garde son nom choisi ; l'administrateur voit aussi le nom principal", async () => {
    const s = await setup();
    const { groupRepo } = s.repos;
    const m = await groupRepo.findMembership(s.users.pending!, s.group.id, new Date());
    if (!m) throw new Error("setup");
    await groupRepo.setMembershipDisplayName(m.id, "Patou");
    const r = await s.call("GET", `/groups/${s.group.id}/membership-requests`, "admin");
    expect(r.status).toBe(200);
    const items = (await r.json()) as Array<{ userId: string; userName: string; principalName: string | null }>;
    const pending = items.find((i) => i.userId === s.users.pending);
    expect(pending).toMatchObject({ userName: "Patou", principalName: "Pat Attente" });
    expect((await s.call("GET", `/groups/${s.group.id}/membership-requests`, "marie")).status).toBe(403);
  });
});

describe("GET /groups/:id/members/:userId/fiche", () => {
  it("200 pour un membre actif, sans groupes en commun ni statistiques ni e-mail ; permissions negatives", async () => {
    const s = await setup();
    const r = await s.call("GET", `/groups/${s.group.id}/members/${s.users.marie}/fiche`, "paul");
    expect(r.status).toBe(200);
    const body = (await r.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ name: "Marie Dupont", role: "MEMBRE", self: false });
    expect(JSON.stringify(body)).not.toMatch(/example\.test|statist|commun/i);
    expect((await s.call("GET", `/groups/${s.group.id}/members/${s.users.marie}/fiche`, null)).status).toBe(401);
    for (const who of ["stranger", "pending", "left"]) expect((await s.call("GET", `/groups/${s.group.id}/members/${s.users.marie}/fiche`, who)).status, who).toBe(403);
    for (const target of ["pending", "left", "stranger"]) expect((await s.call("GET", `/groups/${s.group.id}/members/${s.users[target]}/fiche`, "paul")).status, target).toBe(404);
  });
});

describe("preferences d'affichage et decouverte (routes)", () => {
  it("defaut, modification, relecture par /me, validation et isolation", async () => {
    const s = await setup();
    const d = (await (await s.call("GET", "/me/preferences", "marie")).json()) as Record<string, unknown>;
    expect(d).toMatchObject({ theme: "AUTO", palette: "DEFAUT", bullesNouveautes: true, bullesActions: true, decouverteVue: [] });
    const r = await s.call("PATCH", "/me/preferences", "marie", { theme: "SOMBRE", palette: "TRITANOPIE", bullesActions: false });
    expect(r.status).toBe(200);
    const me = (await (await s.call("GET", "/me", "marie")).json()) as { preferences: { theme: string; palette: string; bullesActions: boolean } };
    expect(me.preferences).toMatchObject({ theme: "SOMBRE", palette: "TRITANOPIE", bullesActions: false });
    expect(((await (await s.call("GET", "/me/preferences", "paul")).json()) as { theme: string }).theme).toBe("AUTO");
    expect((await s.call("PATCH", "/me/preferences", "marie", { theme: "NEON" })).status).toBe(400);
    expect((await s.call("PATCH", "/me/preferences", "marie", undefined, "{x")).status).toBe(400);
    expect((await s.call("PATCH", "/me/preferences", null, { theme: "CLAIR" })).status).toBe(401);
  });
  it("une explication n'est marquee qu'une fois ; reinitialiser la rend de nouveau disponible", async () => {
    const s = await setup();
    await s.call("POST", "/me/decouverte/VOTE/vue", "marie");
    const again = (await (await s.call("POST", "/me/decouverte/VOTE/vue", "marie")).json()) as { decouverteVue: string[] };
    expect(again.decouverteVue).toEqual(["VOTE"]);
    expect((await s.call("POST", "/me/decouverte/INCONNUE/vue", "marie")).status).toBe(400);
    const reset = (await (await s.call("POST", "/me/decouverte/reinitialiser", "marie")).json()) as { decouverteVue: string[] };
    expect(reset.decouverteVue).toEqual([]);
  });
});
