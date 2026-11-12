import { describe, expect, it } from "vitest";
import { buildAppHarness } from "./support/appHarness";

/** Tranche 15 : routes de la suppression de compte et session restreinte pendant le delai de 30 jours. */
async function setup() {
  const harness = buildAppHarness();
  const { authRepo, groupRepo } = harness.repos;
  const users: Record<string, string> = {};
  for (const key of ["marie", "paul", "admin"]) users[key] = (await authRepo.createUser({ email: `${key}@example.test`, name: key })).id;
  const group = await groupRepo.createGroup({ name: "Village du Lac" });
  await groupRepo.createMembership({ userId: users.marie!, groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: users.admin!, groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  const cookies = new Map<string, string>();
  async function call(method: string, path: string, who: string | null, body?: unknown, rawBody?: string) {
    const h: Record<string, string> = {};
    if (who) {
      if (!cookies.has(who)) cookies.set(who, await harness.cookieFor(users[who]!));
      h.cookie = cookies.get(who)!;
    }
    if (body !== undefined || rawBody !== undefined) h["content-type"] = "application/json";
    return harness.app.request(path, { method, headers: h, body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)) });
  }
  return { ...harness, call, users, group };
}

describe("suppression de compte : routes", () => {
  it("401 sans session ; 400 sans confirmation correcte ; JSON mal forme 400", async () => {
    const s = await setup();
    expect((await s.call("POST", "/me/suppression", null, { confirmation: "SUPPRIMER" })).status).toBe(401);
    expect((await s.call("POST", "/me/suppression", "marie", { confirmation: "peut-etre" })).status).toBe(400);
    expect((await s.call("POST", "/me/suppression", "marie", undefined, "{oups")).status).toBe(400);
    expect((await s.call("POST", "/me/suppression", "marie", {})).status).toBe(400);
    const me = (await (await s.call("GET", "/me", "marie")).json()) as { suppression: unknown };
    expect(me.suppression).toBeNull();
  });

  it("demande : echeance a 30 jours, /me la montre, la session ne permet plus que de consulter et d'annuler", async () => {
    const s = await setup();
    const r = await s.call("POST", "/me/suppression", "marie", { confirmation: "marie@example.test" });
    expect(r.status).toBe(200);
    const body = (await r.json()) as { suppression: { requestedAt: string; scheduledFor: string } };
    expect(new Date(body.suppression.scheduledFor).getTime() - new Date(body.suppression.requestedAt).getTime()).toBe(30 * 86_400_000);
    const me = (await (await s.call("GET", "/me", "marie")).json()) as { suppression: { scheduledFor: string } | null };
    expect(me.suppression?.scheduledFor).toBe(body.suppression.scheduledFor);
    for (const [method, path] of [["GET", "/groups"], ["GET", "/notifications/unread-count"], ["GET", "/me/preferences"], ["POST", "/me/export"], ["PATCH", "/me/profile"], ["GET", "/auth/sessions"]] as const) {
      const denied = await s.call(method, path, "marie", method === "PATCH" ? { name: "Autre" } : undefined);
      expect(denied.status, `${method} ${path}`).toBe(403);
      expect(((await denied.json()) as { error: string }).error).toBe("ACCOUNT_DELETION_PENDING");
    }
    expect((await s.call("GET", "/me/suppression", "marie")).status).toBe(200);
    // un autre compte n'est pas affecte
    expect((await s.call("GET", "/groups", "paul")).status).toBe(200);
  });

  it("annuler rend toutes les routes ; un e-mail confirme la demande puis l'annulation", async () => {
    const s = await setup();
    await s.call("POST", "/me/suppression", "marie", { confirmation: "SUPPRIMER" });
    expect((await s.call("GET", "/groups", "marie")).status).toBe(403);
    const cancel = await s.call("POST", "/me/suppression/annuler", "marie");
    expect(cancel.status).toBe(200);
    expect(await cancel.json()).toEqual({ suppression: null });
    expect((await s.call("GET", "/groups", "marie")).status).toBe(200);
    expect(s.accountMail.sent.map((m) => m.to)).toEqual(["marie@example.test", "marie@example.test"]);
    expect((await s.call("POST", "/me/suppression/annuler", "marie")).status).toBe(404);
  });

  it("une reconnexion pendant le delai ouvre une session restreinte qui peut annuler", async () => {
    const s = await setup();
    await s.call("POST", "/me/suppression", "marie", { confirmation: "SUPPRIMER" });
    const fresh = await s.cookieFor(s.users.marie!);
    const headers = { cookie: fresh };
    expect((await s.app.request("/groups", { headers })).status).toBe(403);
    expect((await s.app.request("/me", { headers })).status).toBe(200);
    expect((await s.app.request("/me/suppression/annuler", { method: "POST", headers })).status).toBe(200);
    expect((await s.app.request("/groups", { headers })).status).toBe(200);
  });

  it("le dernier administrateur est refuse avec un message clair (409)", async () => {
    const s = await setup();
    const r = await s.call("POST", "/me/suppression", "admin", { confirmation: "SUPPRIMER" });
    expect(r.status).toBe(409);
    const body = (await r.json()) as { error: string; message: string };
    expect(body.error).toBe("LAST_ADMIN");
    expect(body.message).toContain("Village du Lac");
    expect((await s.call("GET", "/groups", "admin")).status).toBe(200);
  });

  it("apres l'echeance, l'anonymisation s'execute (horloge injectee) et libere l'adresse", async () => {
    const s = await setup();
    await s.call("POST", "/me/suppression", "marie", { confirmation: "SUPPRIMER" });
    const later = new Date(Date.now() + 31 * 86_400_000);
    expect(await s.accountDeletionService.sweep(later)).toBe(1);
    const user = await s.repos.authRepo.findUserById(s.users.marie!);
    expect(user?.name).toBe("Ancien membre");
    expect(user?.email).not.toContain("marie");
    expect(await s.repos.authRepo.findUserByEmail("marie@example.test")).toBeNull();
  });
});
