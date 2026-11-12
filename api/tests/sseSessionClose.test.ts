import { describe, expect, it } from "vitest";
import { buildAppHarness } from "./support/appHarness";

/**
 * Le flux SSE ne survit pas a la session (evaluation 001, majeur 4) : deconnexion, deconnexion partout, revocation d'un appareil et
 * expiration ferment le flux de CETTE session ; la session est reverifiee a chaque ping.
 */
const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

async function openStream(app: ReturnType<typeof buildAppHarness>["app"], cookie: string) {
  const res = await app.request("/evenements/flux", { headers: { cookie } });
  expect(res.status).toBe(200);
  const reader = res.body!.getReader();
  const first = await reader.read();
  expect(new TextDecoder().decode(first.value)).toContain("ready");
  return reader;
}

/** Vrai si le flux se termine dans le delai donne (lecture jusqu'a `done`). */
async function endsWithin(reader: ReadableStreamDefaultReader<Uint8Array>, ms: number): Promise<boolean> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const raced = await Promise.race([reader.read(), new Promise<"timeout">((r) => setTimeout(() => r("timeout"), Math.max(1, deadline - Date.now())))]);
    if (raced === "timeout") return false;
    if (raced.done) return true;
  }
  return false;
}

describe("flux SSE et sessions", () => {
  it("POST /auth/logout ferme le flux immediatement", async () => {
    const { app, cookieFor } = buildAppHarness({ realtimeHeartbeatMs: 60_000 });
    const cookie = await cookieFor(USER);
    const reader = await openStream(app, cookie);
    await app.request("/auth/logout", { method: "POST", headers: { cookie } });
    expect(await endsWithin(reader, 1500)).toBe(true);
  });

  it("logout-all ferme les flux de TOUS les appareils de la personne, pas ceux des autres", async () => {
    const { app, cookieFor } = buildAppHarness({ realtimeHeartbeatMs: 60_000 });
    const a = await cookieFor(USER);
    const b = await cookieFor(USER);
    const other = await cookieFor(OTHER);
    const [ra, rb, ro] = [await openStream(app, a), await openStream(app, b), await openStream(app, other)];
    await app.request("/auth/logout-all", { method: "POST", headers: { cookie: a } });
    expect(await endsWithin(ra, 1500)).toBe(true);
    expect(await endsWithin(rb, 1500)).toBe(true);
    expect(await endsWithin(ro, 300)).toBe(false); // l'autre personne garde son flux
    await ro.cancel();
  });

  it("revoquer UN appareil depuis la liste ferme son flux seulement", async () => {
    const { app, cookieFor } = buildAppHarness({ realtimeHeartbeatMs: 60_000 });
    const a = await cookieFor(USER);
    const b = await cookieFor(USER);
    const [ra, rb] = [await openStream(app, a), await openStream(app, b)];
    const list = (await (await app.request("/auth/sessions", { headers: { cookie: a } })).json()) as { sessions: Array<{ id: string; current: boolean }> };
    const target = list.sessions.find((s) => !s.current)!;
    await app.request(`/auth/sessions/${target.id}`, { method: "DELETE", headers: { cookie: a } });
    expect(await endsWithin(rb, 1500)).toBe(true);
    expect(await endsWithin(ra, 300)).toBe(false);
    await ra.cancel();
  });

  it("revocation HORS de ce processus ou expiration : la session est reverifiee a chaque ping et le flux se ferme en moins d'un intervalle", async () => {
    const { app, cookieFor, sessionRepo } = buildAppHarness({ realtimeHeartbeatMs: 80 });
    const cookie = await cookieFor(USER);
    const reader = await openStream(app, cookie);
    // Revocation directe en base (autre processus, administrateur...) : aucun appel au hub.
    await sessionRepo.revokeAll(USER, new Date());
    expect(await endsWithin(reader, 1000)).toBe(true);
  });

  it("expiration de la session : meme fermeture au ping suivant", async () => {
    const { app, cookieFor, sessionRepo } = buildAppHarness({ realtimeHeartbeatMs: 80 });
    const cookie = await cookieFor(USER);
    const reader = await openStream(app, cookie);
    sessionRepo.sessions[0]!.expiresAt = new Date(Date.now() - 1000);
    expect(await endsWithin(reader, 1000)).toBe(true);
  });

  it("une session valide garde son flux ouvert au-dela de plusieurs pings", async () => {
    const { app, cookieFor } = buildAppHarness({ realtimeHeartbeatMs: 50 });
    const reader = await openStream(app, await cookieFor(USER));
    expect(await endsWithin(reader, 400)).toBe(false);
    await reader.cancel();
  });
});
