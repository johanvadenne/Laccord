import { describe, expect, it } from "vitest";
import { buildAppHarness } from "./support/appHarness";

/** Tranche 15 : routes du changement d'adresse e-mail et alerte d'appareil inconnu a la connexion. */
async function setup() {
  const harness = buildAppHarness();
  const { authRepo } = harness.repos;
  const users: Record<string, string> = {};
  for (const key of ["marie", "paul"]) {
    const u = await authRepo.createUser({ email: `${key}@example.test`, name: key });
    users[key] = u.id;
  }
  async function call(method: string, path: string, who: string | null, body?: unknown, rawBody?: string, headers: Record<string, string> = {}) {
    const h: Record<string, string> = { ...headers };
    if (who) h.cookie = await harness.cookieFor(users[who]!);
    if (body !== undefined || rawBody !== undefined) h["content-type"] = "application/json";
    return harness.app.request(path, { method, headers: h, body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)) });
  }
  return { ...harness, call, users };
}

describe("changement d'adresse : routes", () => {
  it("demande puis confirmation : bascule, 401 sans session, sessions conservees", async () => {
    const s = await setup();
    expect((await s.call("POST", "/me/email/demande", null, { newEmail: "x@example.test" })).status).toBe(401);
    const r = await s.call("POST", "/me/email/demande", "marie", { newEmail: "nouvelle@example.test" });
    expect(r.status).toBe(200);
    const code = /confirmer : (\d{6})/.exec(s.accountMail.sent.at(-1)!.text)![1]!;
    const wrong = code === "000000" ? "111111" : "000000";
    expect((await s.call("POST", "/me/email/confirmation", "marie", { code: wrong })).status).toBe(400);
    const ok = await s.call("POST", "/me/email/confirmation", "marie", { code });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ email: "nouvelle@example.test" });
    const me = (await (await s.call("GET", "/me", "marie")).json()) as { email: string };
    expect(me.email).toBe("nouvelle@example.test");
  });
  it("adresse deja utilisee : reponse identique a une adresse libre, aucun e-mail", async () => {
    const s = await setup();
    const taken = await s.call("POST", "/me/email/demande", "marie", { newEmail: "paul@example.test" });
    expect(taken.status).toBe(200);
    const body = (await taken.json()) as { message: string };
    expect(s.accountMail.sent).toHaveLength(0);
    const s2 = await setup();
    const free = await s2.call("POST", "/me/email/demande", "marie", { newEmail: "libre@example.test" });
    expect(((await free.json()) as { message: string }).message).toBe(body.message);
  });
  it("400 pour une adresse mal formee ou un JSON mal forme, 429 apres des demandes trop rapprochees", async () => {
    const s = await setup();
    expect((await s.call("POST", "/me/email/demande", "marie", { newEmail: "pas une adresse" })).status).toBe(400);
    expect((await s.call("POST", "/me/email/demande", "marie", undefined, "{oups")).status).toBe(400);
    expect((await s.call("POST", "/me/email/demande", "marie", { newEmail: "a@example.test" })).status).toBe(200);
    expect((await s.call("POST", "/me/email/demande", "marie", { newEmail: "b@example.test" })).status).toBe(429);
  });
});

describe("alerte d'appareil inconnu a la connexion", () => {
  it("premiere connexion : aucune alerte ; nouvel appareil : une alerte, sans IP", async () => {
    const s = await setup();
    const login = async (ua: string) => {
      await s.call("POST", "/auth/request-code", null, { email: "paul@example.test" }, undefined, { "user-agent": ua });
      const mail = s.authMail.sent.at(-1)!;
      return s.call("POST", "/auth/verify-code", null, { email: "paul@example.test", code: mail.code }, undefined, { "user-agent": ua, "x-forwarded-for": "198.51.100.9" });
    };
    // l'application web peut tourner plusieurs fois : on espace les demandes (delai de 60 s) en reculant l'horloge de creation
    expect((await login("Mozilla/5.0 (Windows NT 10.0) Firefox/130.0")).status).toBe(200);
    expect(s.accountMail.sent).toHaveLength(0);
    await s.repos.authRepo.requests.forEach((r) => { r.createdAt = new Date(Date.now() - 3_600_000); });
    expect((await login("Mozilla/5.0 (Macintosh; Intel Mac OS X) Chrome/120.0 Safari/537.36")).status).toBe(200);
    expect(s.accountMail.sent).toHaveLength(1);
    const alert = s.accountMail.sent[0]!;
    expect(alert.to).toBe("paul@example.test");
    expect(alert.text + alert.html).not.toMatch(/198\.51\.100\.9|203\.0\.113\.7/);
  });
});
