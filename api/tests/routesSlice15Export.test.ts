import { describe, expect, it } from "vitest";
import { createClientIpResolver } from "../src/middleware/clientIp";
import { createPublicRateLimiter } from "../src/middleware/publicRateLimit";
import { buildAppHarness } from "./support/appHarness";

/** Tranche 15 : routes de l'export de donnees (demande, etat, revocation, telechargement par jeton neutre). */
async function setup() {
  const harness = buildAppHarness({ publicRateLimiter: createPublicRateLimiter({ resolveIp: createClientIpResolver([]), peer: () => "203.0.113.200" }) });
  const { authRepo } = harness.repos;
  const users: Record<string, string> = {};
  for (const key of ["marie", "paul"]) users[key] = (await authRepo.createUser({ email: `${key}@example.test`, name: key })).id;
  async function call(method: string, path: string, who: string | null, headers: Record<string, string> = {}) {
    const h: Record<string, string> = { ...headers };
    if (who) h.cookie = await harness.cookieFor(users[who]!);
    return harness.app.request(path, { method, headers: h });
  }
  return { ...harness, call, users };
}

describe("export de donnees : routes", () => {
  it("demande (202), etat, une seule demande active (409), 401 sans session", async () => {
    const s = await setup();
    expect((await s.call("POST", "/me/export", null)).status).toBe(401);
    const r = await s.call("POST", "/me/export", "marie");
    expect(r.status).toBe(202);
    expect(((await r.json()) as { state: string }).state).toBe("DEMANDEE");
    expect(s.exportJobs).toHaveLength(1);
    expect((await s.call("POST", "/me/export", "marie")).status).toBe(409);
    const st = (await (await s.call("GET", "/me/export", "marie")).json()) as { state: string };
    expect(st.state).toBe("DEMANDEE");
    expect(((await (await s.call("GET", "/me/export", "paul")).json()) as { state: string }).state).toBe("AUCUNE");
  });

  it("apres preparation : telechargement par jeton (en-tete), no-store, nom de fichier assaini, lien neutre sinon", async () => {
    const s = await setup();
    await s.call("POST", "/me/export", "marie");
    const id = ((await (await s.call("GET", "/me/export", "marie")).json()) as { id: string }).id;
    expect(await s.dataExportService.prepare({ exportId: id, now: new Date() })).toBe(true);
    const token = /telechargement\/([A-Za-z0-9_-]+)/.exec(s.accountMail.sent.at(-1)!.text)![1]!;
    const ok = await s.call("GET", "/public/exports/telechargement?fichier=donnees", null, { "x-access-token": token });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toContain("no-store");
    expect(ok.headers.get("content-disposition")).toMatch(/^attachment; filename="laccord-donnees-\d{4}-\d{2}-\d{2}\.json"$/);
    expect(JSON.parse(await ok.text())).toMatchObject({ profil: { id: s.users.marie } });
    const readme = await s.call("GET", "/public/exports/telechargement?fichier=lisez-moi", null, { "x-access-token": token });
    expect(readme.status).toBe(200);
    // jeton dans l'URL : ignore ; jeton inconnu : 404 neutre ; fichier inconnu : 400
    const bad = await s.call("GET", `/public/exports/telechargement?fichier=donnees&token=${token}`, null);
    expect(bad.status).toBe(404);
    const unknown = await s.call("GET", "/public/exports/telechargement", null, { "x-access-token": "z".repeat(43) });
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toMatchObject({ error: "LINK_UNAVAILABLE" });
    expect((await s.call("GET", "/public/exports/telechargement?fichier=autre", null, { "x-access-token": token })).status).toBe(400);
  });

  it("revocation par le titulaire seulement (404 pour un autre), puis le lien est neutre", async () => {
    const s = await setup();
    await s.call("POST", "/me/export", "marie");
    const id = ((await (await s.call("GET", "/me/export", "marie")).json()) as { id: string }).id;
    await s.dataExportService.prepare({ exportId: id, now: new Date() });
    const token = /telechargement\/([A-Za-z0-9_-]+)/.exec(s.accountMail.sent.at(-1)!.text)![1]!;
    expect((await s.call("POST", `/me/export/${id}/revoquer`, "paul")).status).toBe(404);
    expect((await s.call("GET", "/public/exports/telechargement", null, { "x-access-token": token })).status).toBe(200);
    expect((await s.call("POST", `/me/export/${id}/revoquer`, "marie")).status).toBe(200);
    expect((await s.call("GET", "/public/exports/telechargement", null, { "x-access-token": token })).status).toBe(404);
    // une nouvelle demande est possible apres revocation
    expect((await s.call("POST", "/me/export", "marie")).status).toBe(202);
  });
});
