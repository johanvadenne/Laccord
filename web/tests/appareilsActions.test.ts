import { beforeEach, describe, expect, it, vi } from "vitest";

const listAuthSessions = vi.fn();
const revokeAuthSession = vi.fn();
const logoutAllSessions = vi.fn();
vi.mock("$lib/server/api", () => ({
  api: {
    listAuthSessions: (...a: unknown[]) => listAuthSessions(...a),
    revokeAuthSession: (...a: unknown[]) => revokeAuthSession(...a),
    logoutAllSessions: (...a: unknown[]) => logoutAllSessions(...a),
  },
}));

import { ApiError } from "../src/lib/server/apiClient";
import { actions, load } from "../src/routes/parametres/appareils/+page.server";

const USER = { id: "u1", email: "t@example.org", name: "T", memberships: [] };
const SESSIONS = [
  { id: "s-1", device: "Firefox sur Linux", createdAt: "a", lastSeenAt: "b", expiresAt: "c", current: true },
  { id: "s-2", device: "Chrome sur Windows", createdAt: "a", lastSeenAt: "b", expiresAt: "c", current: false },
];

function event(url: string, form?: Record<string, string>) {
  const body = new FormData();
  for (const [k, v] of Object.entries(form ?? {})) body.set(k, v);
  return { url: new URL(url, "http://localhost"), parent: async () => ({ user: USER }), request: { formData: async () => body } } as never;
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

beforeEach(() => {
  listAuthSessions.mockReset().mockResolvedValue({ sessions: SESSIONS });
  revokeAuthSession.mockReset();
  logoutAllSessions.mockReset();
});

describe("parametres/appareils", () => {
  it("la confirmation n'est ouverte que pour une session de la liste (ou « tous »), jamais executee par un GET", async () => {
    const loadFn = load as unknown as (e: unknown) => Promise<{ confirming: string | null }>;
    expect((await loadFn(event("/parametres/appareils?confirmer=s-2"))).confirming).toBe("s-2");
    expect((await loadFn(event("/parametres/appareils?confirmer=tous"))).confirming).toBe("tous");
    expect((await loadFn(event("/parametres/appareils?confirmer=inconnue"))).confirming).toBeNull();
    expect((await loadFn(event("/parametres/appareils"))).confirming).toBeNull();
    expect(revokeAuthSession).not.toHaveBeenCalled();
    expect(logoutAllSessions).not.toHaveBeenCalled();
  });

  it("revoque l'appareil demande", async () => {
    revokeAuthSession.mockResolvedValue({ revoked: true, current: false });
    const result = await actions.revoke!(event("/parametres/appareils", { sessionId: "s-2" }));
    expect(revokeAuthSession).toHaveBeenCalledWith(expect.anything(), "s-2");
    expect(result).toEqual({ revoked: true });
  });

  it("deconnecter l'appareil courant renvoie vers la connexion", async () => {
    revokeAuthSession.mockResolvedValue({ revoked: true, current: true });
    expect(await redirectOf(() => actions.revoke!(event("/x", { sessionId: "s-1" })))).toEqual({ status: 303, location: "/connexion" });
  });

  it("appareil deja deconnecte : message clair (404) ; requete sans identifiant : 400", async () => {
    revokeAuthSession.mockRejectedValue(new ApiError(404, { error: "NOT_FOUND", message: "Appareil introuvable." }));
    const gone = (await actions.revoke!(event("/x", { sessionId: "s-9" }))) as { status: number; data: { error: string } };
    expect(gone.status).toBe(404);
    expect(gone.data.error).toMatch(/déjà déconnecté/);
    const bad = (await actions.revoke!(event("/x", {}))) as { status: number };
    expect(bad.status).toBe(400);
  });

  it("tout deconnecter appelle logout-all puis renvoie vers la connexion", async () => {
    logoutAllSessions.mockResolvedValue({ message: "ok" });
    expect(await redirectOf(() => actions.revokeAll!(event("/x")))).toEqual({ status: 303, location: "/connexion" });
    expect(logoutAllSessions).toHaveBeenCalledOnce();
  });
});
