import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  updateProfile: vi.fn(),
  getGroupNames: vi.fn(),
  setGroupName: vi.fn(),
  requestEmailChange: vi.fn(),
  confirmEmailChange: vi.fn(),
  getPreferences: vi.fn(),
  updatePreferences: vi.fn(),
  getExportStatus: vi.fn(),
  requestExport: vi.fn(),
  revokeExport: vi.fn(),
  requestDeletion: vi.fn(),
  cancelDeletion: vi.fn(),
  resetDiscovery: vi.fn(),
  setNomPrenomExiges: vi.fn(),
  getMemberCard: vi.fn(),
  markDiscoverySeen: vi.fn(),
  closeCreatorSteps: vi.fn(),
}));
vi.mock("$lib/server/api", () => ({ api: Object.fromEntries(Object.entries(m).map(([k, fn]) => [k, (...a: unknown[]) => fn(...a)])) }));

import { ApiError } from "../src/lib/server/apiClient";
import { actions as profil, load as loadProfil } from "../src/routes/parametres/+page.server";
import { actions as connexion } from "../src/routes/parametres/connexion/+page.server";
import { actions as affichage } from "../src/routes/parametres/affichage/+page.server";
import { actions as donnees } from "../src/routes/parametres/donnees/+page.server";
import { actions as suppression } from "../src/routes/parametres/donnees/suppression/+page.server";
import { actions as annulation, load as loadAnnulation } from "../src/routes/compte-en-suppression/+page.server";
import { actions as aide } from "../src/routes/parametres/aide/+page.server";
import { load as loadFiche } from "../src/routes/groupes/[id]/membres/[userId]/+page.server";
import { POST as markSeen } from "../src/routes/decouverte/[key]/+server";

const USER = { id: "u1", email: "t@example.org", name: "Marie", memberships: [{ groupId: "g1", groupName: "Village", role: "MEMBRE", status: "ACTIF", membershipId: "m1" }], suppression: null };

function ev(form: Record<string, string> = {}, user: unknown = USER, extra: Record<string, unknown> = {}) {
  const body = new FormData();
  for (const [k, v] of Object.entries(form)) body.set(k, v);
  return { url: new URL("http://localhost/x"), params: {}, parent: async () => ({ user }), request: { formData: async () => body, headers: new Headers() }, cookies: { get: () => undefined, set: () => undefined, delete: () => undefined }, ...extra } as never;
}
async function redirectOf(fn: () => unknown): Promise<{ status: number; location: string } | null> {
  try {
    await fn();
  } catch (e) {
    const r = e as { status?: number; location?: string };
    if (typeof r.status === "number" && typeof r.location === "string") return { status: r.status, location: r.location };
    throw e;
  }
  return null;
}
const failOf = (r: unknown) => r as { status: number; data: Record<string, unknown> };

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
});

describe("parametres : profil et nom par groupe", () => {
  it("refuse un nom reserve, vide, trop long ou avec caractere bidi AVANT tout appel a l'API", async () => {
    for (const name of ["Membre anonyme", "", "x".repeat(81), "‮Marie"]) {
      const r = failOf(await profil.name!(ev({ name })));
      expect(r.status, name).toBe(400);
      expect(r.data.scope).toBe("name");
    }
    expect(m.updateProfile).not.toHaveBeenCalled();
  });
  it("enregistre le nom nettoye", async () => {
    m.updateProfile.mockResolvedValue({ name: "Marie D." });
    expect(await profil.name!(ev({ name: "  Marie D.  " }))).toEqual({ nameUpdated: true });
    expect(m.updateProfile).toHaveBeenCalledWith(expect.anything(), "Marie D.");
  });
  it("nom par groupe : identifiant valide exige, nom vide = effacement, 409 du groupe (nom et prenom exiges) affiche tel quel", async () => {
    expect(failOf(await profil.groupName!(ev({ groupId: "../x", name: "Mimi" }))).status).toBe(400);
    m.setGroupName.mockResolvedValue({ displayName: null });
    expect(await profil.groupName!(ev({ groupId: "g1", name: "   " }))).toEqual({ groupUpdated: "g1", cleared: true });
    expect(m.setGroupName).toHaveBeenLastCalledWith(expect.anything(), "g1", null);
    m.setGroupName.mockRejectedValue(new ApiError(409, { error: "FULL_NAME_REQUIRED", message: "Ce groupe exige votre nom et votre prénom." }));
    const r = failOf(await profil.groupName!(ev({ groupId: "g1", name: "Mimi" })));
    expect(r.status).toBe(409);
    expect(r.data.error).toContain("exige votre nom");
  });
  it("redirige vers la connexion sans session et vers la bienvenue sans nom", async () => {
    expect((await redirectOf(() => loadProfil(ev({}, null) as never)))?.location).toBe("/connexion");
    expect((await redirectOf(() => loadProfil(ev({}, { ...USER, name: null }) as never)))?.location).toBe("/bienvenue");
  });
});

describe("parametres : changement d'adresse", () => {
  it("valide la forme avant l'API ; la reponse est neutre et ne contient jamais l'information « adresse deja utilisee »", async () => {
    expect(failOf(await connexion.request!(ev({ newEmail: "pas-une-adresse" }))).status).toBe(400);
    expect(m.requestEmailChange).not.toHaveBeenCalled();
    m.requestEmailChange.mockResolvedValue({ message: "Si cette adresse peut être utilisée, un code vient d'y être envoyé.", expiresAt: "x" });
    const r = (await connexion.request!(ev({ newEmail: "nouvelle@example.org" }))) as { codeSent: boolean; message: string };
    expect(r.codeSent).toBe(true);
    expect(r.message).toContain("Si cette adresse");
  });
  it("le code doit avoir 6 chiffres ; une erreur de l'API est affichee", async () => {
    expect(failOf(await connexion.confirm!(ev({ code: "12" }))).status).toBe(400);
    m.confirmEmailChange.mockRejectedValue(new ApiError(400, { error: "INVALID_CODE", message: "Ce code n'est pas valable." }));
    expect(failOf(await connexion.confirm!(ev({ code: "123456" }))).data.error).toBe("Ce code n'est pas valable.");
    m.confirmEmailChange.mockResolvedValue({ email: "nouvelle@example.org" });
    expect(await connexion.confirm!(ev({ code: "123456" }))).toEqual({ emailChanged: "nouvelle@example.org" });
  });
});

describe("parametres : affichage", () => {
  it("refuse un theme ou une palette inconnus ; une case decochee vaut « desactive »", async () => {
    expect(failOf(await affichage.save!(ev({ theme: "NEON", palette: "DEFAUT" }))).status).toBe(400);
    expect(failOf(await affichage.save!(ev({ theme: "SOMBRE", palette: "ARC" }))).status).toBe(400);
    m.updatePreferences.mockResolvedValue({});
    const r = await affichage.save!(ev({ theme: "SOMBRE", palette: "DEUTERANOPIE", bullesNouveautes: "on" }));
    expect(r).toEqual({ saved: true, bullesActions: false });
    expect(m.updatePreferences).toHaveBeenCalledWith(expect.anything(), { theme: "SOMBRE", palette: "DEUTERANOPIE", bullesNouveautes: true, bullesActions: false });
  });
});

describe("parametres : mes donnees", () => {
  it("demande d'export : erreurs 409 (deja en cours) et 429 (plafond) relayees", async () => {
    m.requestExport.mockResolvedValue({});
    expect(await donnees.requestExport!(ev())).toEqual({ requested: true });
    m.requestExport.mockRejectedValue(new ApiError(409, { error: "ACTIVE", message: "Une demande est déjà en cours." }));
    expect(failOf(await donnees.requestExport!(ev())).status).toBe(409);
    m.requestExport.mockRejectedValue(new ApiError(429, { error: "DAILY_LIMIT", message: "3 par jour." }));
    expect(failOf(await donnees.requestExport!(ev())).status).toBe(429);
  });
  it("revocation : identifiant valide exige", async () => {
    expect(failOf(await donnees.revokeExport!(ev({ exportId: "../etc" }))).status).toBe(400);
    m.revokeExport.mockResolvedValue({});
    expect(await donnees.revokeExport!(ev({ exportId: "abc-123" }))).toEqual({ revoked: true });
  });
});

describe("suppression du compte", () => {
  it("confirmation vide refusee sans appel ; succes -> ecran d'annulation ; dernier administrateur -> message clair (409)", async () => {
    expect(failOf(await suppression.delete!(ev({ confirmation: "  " }))).status).toBe(400);
    expect(m.requestDeletion).not.toHaveBeenCalled();
    m.requestDeletion.mockRejectedValue(new ApiError(409, { error: "LAST_ADMIN", message: "Vous êtes le seul administrateur de « Village »." }));
    const refused = failOf(await suppression.delete!(ev({ confirmation: "SUPPRIMER" })));
    expect(refused.status).toBe(409);
    expect(String(refused.data.error)).toContain("seul administrateur");
    m.requestDeletion.mockResolvedValue({ suppression: { requestedAt: "a", scheduledFor: "b" } });
    expect((await redirectOf(() => suppression.delete!(ev({ confirmation: "SUPPRIMER" }))))?.location).toBe("/compte-en-suppression");
  });
  it("ecran d'annulation : sans suppression en cours on retourne a l'accueil ; annuler redirige vers l'accueil", async () => {
    expect((await redirectOf(() => loadAnnulation(ev({}, USER) as never)))?.location).toBe("/a-faire");
    const pending = { ...USER, suppression: { requestedAt: "a", scheduledFor: "b" } };
    expect(await loadAnnulation(ev({}, pending) as never)).toMatchObject({ suppression: { scheduledFor: "b" } });
    m.cancelDeletion.mockResolvedValue({ suppression: null });
    expect((await redirectOf(() => annulation.cancel!(ev({}, pending))))?.location).toBe("/a-faire");
    m.cancelDeletion.mockRejectedValue(new ApiError(404, { error: "NOT_FOUND", message: "x" }));
    expect(failOf(await annulation.cancel!(ev({}, pending))).status).toBe(404);
  });
});

describe("aide, fiche membre et decouverte", () => {
  it("revoir la decouverte guidee", async () => {
    m.resetDiscovery.mockResolvedValue({});
    expect(await aide.resetDiscovery!(ev())).toEqual({ reset: true });
  });
  it("fiche : identifiants hostiles -> 404 sans appel ; 404/403 de l'API relayes ; aucune fiche inventee", async () => {
    const call = (params: Record<string, string>) => loadFiche(ev({}, USER, { params }) as never);
    await expect(call({ id: "g1", userId: "../x" })).rejects.toMatchObject({ status: 404 });
    expect(m.getMemberCard).not.toHaveBeenCalled();
    m.getMemberCard.mockRejectedValue(new ApiError(404, { error: "NOT_FOUND", message: "x" }));
    await expect(call({ id: "g1", userId: "u9" })).rejects.toMatchObject({ status: 404 });
    m.getMemberCard.mockRejectedValue(new ApiError(403, { error: "FORBIDDEN", message: "x" }));
    await expect(call({ id: "g1", userId: "u9" })).rejects.toMatchObject({ status: 403 });
    m.getMemberCard.mockResolvedValue({ userId: "u2", name: "Paul", role: "MEMBRE", membreDepuis: "2026-03-01T00:00:00Z", self: false, principalName: null, sanctionsEnCours: null, actions: { canModerate: false, canSuspendOrExclude: false } });
    expect(await call({ id: "g1", userId: "u2" })).toMatchObject({ groupId: "g1", card: { name: "Paul" } });
  });
  it("« Compris » : cle inconnue refusee, retour limite a un chemin interne", async () => {
    const post = (key: string, retour?: string, json = false, extra: Record<string, string> = {}) => {
      const body = new FormData();
      if (retour) body.set("retour", retour);
      const headers = new Headers(json ? { accept: "application/json", "x-laccord-request": "1", ...extra } : { origin: "http://localhost", ...extra });
      return markSeen({ params: { key }, request: { headers, formData: async () => body }, cookies: {} } as never);
    };
    expect((await post("N_IMPORTE_QUOI", undefined, true)).status).toBe(400);
    m.markDiscoverySeen.mockResolvedValue({});
    expect(((await post("VOTE", undefined, true)) as Response).status).toBe(200);
    expect((await redirectOf(() => post("VOTE", "//evil.example")))?.location).toBe("/groupes");
    // CSRF : ni en-tete personnalise en JSON, ni Origin en formulaire -> 403
    const bare = (accept: string) => markSeen({ params: { key: "VOTE" }, request: { headers: new Headers({ accept }), formData: async () => new FormData() }, cookies: {} } as never);
    expect((await bare("application/json")).status).toBe(403);
    expect((await bare("text/html")).status).toBe(403);
    // erreurs de l'API : 4xx relayee telle quelle, 5xx jamais transformee en 400
    m.markDiscoverySeen.mockRejectedValue(new ApiError(429, { error: "RATE", message: "x" }));
    expect((await post("VOTE", undefined, true)).status).toBe(429);
    m.markDiscoverySeen.mockRejectedValue(new ApiError(503, { error: "DOWN", message: "x" }));
    const down = await Promise.resolve(post("VOTE", undefined, true)).then(() => null, (e: unknown) => e);
    expect((down as ApiError | null)?.status).toBe(503);
    m.markDiscoverySeen.mockResolvedValue({});
    expect((await redirectOf(() => post("VOTE", "/sujets/s1")))?.location).toBe("/sujets/s1");
  });
});
