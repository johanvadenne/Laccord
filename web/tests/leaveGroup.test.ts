import { beforeEach, describe, expect, it, vi } from "vitest";

const leaveGroup = vi.fn();
const getHome = vi.fn();
vi.mock("$lib/server/api", () => ({
  api: { leaveGroup: (...a: unknown[]) => leaveGroup(...a), getHome: (...a: unknown[]) => getHome(...a) },
}));

import { ApiError } from "../src/lib/server/apiClient";
import { actions } from "../src/routes/groupes/[id]/quitter/+page.server";
import { load } from "../src/routes/groupes/+page.server";

beforeEach(() => {
  leaveGroup.mockReset();
});

const quitEvent = { params: { id: "g1" }, cookies: {}, request: new Request("http://localhost/x", { method: "POST" }) } as never;

describe("quitter un groupe", () => {
  it("après le départ : redirection vers l'accueil avec l'indicateur de confirmation", async () => {
    leaveGroup.mockResolvedValue({ groupId: "g1" });
    await expect(actions.default!(quitEvent)).rejects.toMatchObject({ status: 303, location: "/groupes?depart=1" });
  });

  it("dernier administrateur : pas de redirection, erreur explicite", async () => {
    leaveGroup.mockRejectedValue(new ApiError(409, { error: "LAST_ADMIN", message: "Vous êtes le dernier administrateur." }));
    const result = await actions.default!(quitEvent);
    expect(result).toMatchObject({ status: 409 });
  });
});

describe("accueil : confirmation du départ", () => {
  const parent = async () => ({ user: { id: "u", name: "N", email: "e", memberships: [] }, apiDown: false });
  const make = (qs: string) => ({ parent, url: new URL(`http://localhost/groupes${qs}`), cookies: {}, request: new Request("http://localhost/groupes") }) as never;

  it("expose departed seulement pour ?depart=1", async () => {
    getHome.mockResolvedValue({ groupes: [], generatedAt: "2026-10-18T10:00:00.000Z" });
    expect(await load(make("?depart=1"))).toMatchObject({ departed: true });
    expect(await load(make(""))).toMatchObject({ departed: false });
    expect(await load(make("?depart=oui"))).toMatchObject({ departed: false });
  });
});
