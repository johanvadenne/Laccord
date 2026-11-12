import { beforeEach, describe, expect, it, vi } from "vitest";

const me = vi.hoisted(() => vi.fn());
const unread = vi.hoisted(() => vi.fn());
vi.mock("$lib/server/api", () => ({ api: { me: (...a: unknown[]) => me(...a), getUnreadNotificationCount: (...a: unknown[]) => unread(...a) } }));

import { load } from "../src/routes/+layout.server";

const PENDING = { id: "u1", email: "t@example.org", name: "T", memberships: [], suppression: { requestedAt: "a", scheduledFor: "b" }, preferences: { theme: "SOMBRE", palette: "DEFAUT" } };
const ev = (routeId: string, pathname: string) => ({ route: { id: routeId }, url: new URL(`http://localhost${pathname}`), locals: {} }) as never;
async function redirectOf(fn: () => unknown): Promise<string | null> {
  try {
    await fn();
  } catch (e) {
    const r = e as { status?: number; location?: string };
    if (typeof r.location === "string") return r.location;
    throw e;
  }
  return null;
}

beforeEach(() => {
  me.mockReset().mockResolvedValue(PENDING);
  unread.mockReset();
});

describe("mise en page : suppression du compte demandee (30 jours)", () => {
  it("toute page connectee renvoie vers l'ecran d'annulation, sans appeler l'API refusee (notifications)", async () => {
    expect(await redirectOf(() => load(ev("/groupes", "/groupes")))).toBe("/compte-en-suppression");
    expect(unread).not.toHaveBeenCalled();
  });
  it("l'ecran d'annulation et la deconnexion restent accessibles", async () => {
    expect(await load(ev("/compte-en-suppression", "/compte-en-suppression"))).toMatchObject({ user: { suppression: { scheduledFor: "b" } }, unreadCount: 0 });
  });
  it("les pages publiques (telechargement de ses donnees, liens /p, /i) ne sont JAMAIS redirigees : aucune session lue", async () => {
    for (const [routeId, path] of [["/donnees/telechargement/[token]", "/donnees/telechargement/abc"], ["/p/[token]", "/p/abc"], ["/i/[token]", "/i/abc"], ["/ne-plus-ecrire/[token]", "/ne-plus-ecrire/abc"]] as const) {
      expect(await redirectOf(() => load(ev(routeId, path))), routeId).toBeNull();
    }
    expect(me).not.toHaveBeenCalled();
  });
});
