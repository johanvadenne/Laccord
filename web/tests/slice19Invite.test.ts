import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tranche 19 : page `/groupes/[id]/inviter` (tous les liens actifs, jamais en cache, refus clair) et action « Proposer un sujet »
 * (le champ réellement fautif est désigné).
 */
const state = vi.hoisted(() => ({
  invitations: [] as Array<{ id: string; url: string; expiresAt: string | null; createdAt: string }>,
  invitationsError: null as unknown,
  calls: [] as string[],
}));

vi.mock("$lib/server/api", () => ({
  api: {
    listActiveInvitations: async () => {
      state.calls.push("listActiveInvitations");
      if (state.invitationsError) throw state.invitationsError;
      return state.invitations;
    },
    createInvitation: async () => {
      state.calls.push("createInvitation");
      return { id: "i9", url: "/rejoindre/zzz", expiresAt: null };
    },
    proposeSujet: async () => ({ id: "s1" }),
  },
}));
vi.mock("$lib/server/requestCache", () => ({ getProjectOnce: async () => ({ id: "p1", groupId: "g1", name: "P", status: "EN_COURS" }) }));

import { ApiError } from "../src/lib/server/apiClient";
import { actions as sujetActions } from "../src/routes/projets/[projectId]/sujets/nouveau/+page.server";
import { load } from "../src/routes/groupes/[id]/inviter/+page.server";

const admin = { name: "Camille", memberships: [{ groupId: "g1", groupName: "Amis", role: "ADMINISTRATEUR", status: "ACTIF" }] };
function run(user: unknown = admin) {
  const headers: Array<Record<string, string>> = [];
  const promise = load({ parent: async () => ({ user }), params: { id: "g1" }, setHeaders: (h: Record<string, string>) => headers.push(h) } as never);
  return { promise, headers };
}

beforeEach(() => {
  state.invitations = [];
  state.invitationsError = null;
  state.calls.length = 0;
});

describe("inviter : page", () => {
  it("renvoie TOUS les liens actifs (pas seulement le plus récent) et ne crée jamais rien à la lecture", async () => {
    state.invitations = [
      { id: "i2", url: "/rejoindre/b", expiresAt: null, createdAt: "2026-11-02T10:00:00.000Z" },
      { id: "i1", url: "/rejoindre/a", expiresAt: null, createdAt: "2026-11-01T10:00:00.000Z" },
    ];
    const data = (await run().promise) as { invitations: Array<{ id: string }>; listFailed: boolean };
    expect(data.invitations.map((l) => l.id)).toEqual(["i2", "i1"]);
    expect(data.listFailed).toBe(false);
    expect(state.calls).toEqual(["listActiveInvitations"]);
  });

  it("Cache-Control: no-store (la page porte des jetons d'invitation), y compris quand aucun lien n'est actif", async () => {
    const { promise, headers } = run();
    await promise;
    expect(headers).toEqual([{ "cache-control": "no-store" }]);
  });

  it("un 403 de l'API sur la lecture des liens est un refus (403), pas « liens illisibles »", async () => {
    state.invitationsError = new ApiError(403, { error: "FORBIDDEN", message: "non" });
    await expect(run().promise).rejects.toMatchObject({ status: 403 });
    state.invitationsError = new ApiError(503, { error: "UNAVAILABLE", message: "panne" });
    expect(await run().promise).toMatchObject({ invitations: [], listFailed: true });
  });

  it("membre simple : 403 sans appeler l'API", async () => {
    await expect(run({ name: "P", memberships: [{ groupId: "g1", groupName: "Amis", role: "MEMBRE", status: "ACTIF" }] }).promise).rejects.toMatchObject({ status: 403 });
    expect(state.calls).toEqual([]);
  });
});

describe("proposer un sujet : champ fautif désigné", () => {
  const submit = (fields: Record<string, string>) => {
    const body = new FormData();
    for (const [k, v] of Object.entries(fields)) body.set(k, v);
    return (sujetActions.default as (e: never) => Promise<unknown>)({ request: { formData: async () => body }, params: { projectId: "p1" } } as never) as Promise<{ status: number; data: Record<string, unknown> }>;
  };

  it("titre vide : field = title ; description vide : field = description (aria-invalid seulement sur le bon champ)", async () => {
    expect((await submit({ title: " ", description: "x" })).data.field).toBe("title");
    const result = await submit({ title: "Un titre", description: "  " });
    expect(result.data).toMatchObject({ field: "description", error: "Il manque la description du sujet." });
  });
});
