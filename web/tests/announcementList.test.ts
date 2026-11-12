import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Page « Toutes les annonces » (load) : filtres tolérants (projet inconnu ignoré, recherche invalide signalée),
 * onglet « Retirées » réservé à ceux qui peuvent publier.
 */
const listCalls: Array<Record<string, unknown>> = [];
let projects: Array<{ id: string; name: string; status: string }> = [];
vi.mock("$lib/server/api", () => ({
  api: {
    listProjects: async () => projects,
    listAnnouncements: async (_event: unknown, _groupId: string, query: Record<string, unknown>) => {
      listCalls.push(query);
      return { items: [], total: 0, limit: 20, offset: 0 };
    },
  },
}));

import { load } from "../src/routes/groupes/[id]/annonces/+page.server";

function eventFor(search: string, role: "ADMINISTRATEUR" | "MODERATEUR" | "MEMBRE" = "ADMINISTRATEUR") {
  return {
    params: { id: "g1" },
    url: new URL(`http://localhost/groupes/g1/annonces${search}`),
    cookies: {},
    parent: async () => ({ user: { name: "Alice", memberships: [{ groupId: "g1", groupName: "Village", status: "ACTIF", role }] } }),
  } as never;
}

type Loaded = {
  onglet: string;
  projectId: string;
  qError: string | null;
  q: string;
  canSeeRetired: boolean;
};

beforeEach(() => {
  listCalls.length = 0;
  projects = [{ id: "p1", name: "Lac", status: "EN_COURS" }];
});

describe("filtre projet", () => {
  it("un projet inconnu ou d'un autre groupe est ignoré (ni 403 ni erreur)", async () => {
    const data = (await load(eventFor("?projet=zzz"))) as unknown as Loaded;
    expect(data.projectId).toBe("");
    expect(listCalls[0]!.projectId).toBeUndefined();
  });

  it("un projet du groupe est appliqué", async () => {
    const data = (await load(eventFor("?projet=p1"))) as unknown as Loaded;
    expect(data.projectId).toBe("p1");
    expect(listCalls[0]!.projectId).toBe("p1");
  });
});

describe("recherche", () => {
  it("un caractere nul est signale et jamais envoye a l'API", async () => {
    const data = (await load(eventFor("?q=a%00b"))) as unknown as Loaded;
    expect(data.qError).toMatch(/caractère/);
    expect(listCalls[0]!.q).toBeUndefined();
  });

  it("une recherche normale est transmise", async () => {
    const data = (await load(eventFor("?q=eau"))) as unknown as Loaded;
    expect(data.qError).toBeNull();
    expect(listCalls[0]!.q).toBe("eau");
  });
});

describe("onglet Retirées", () => {
  it("administrateur et modérateur : section RETIREES demandée", async () => {
    for (const role of ["ADMINISTRATEUR", "MODERATEUR"] as const) {
      listCalls.length = 0;
      const data = (await load(eventFor("?onglet=retirees", role))) as unknown as Loaded;
      expect(data.onglet).toBe("retirees");
      expect(data.canSeeRetired).toBe(true);
      expect(listCalls[0]!.section).toBe("RETIREES");
    }
  });

  it("membre simple : onglet ignore, retour aux annonces en cours", async () => {
    const data = (await load(eventFor("?onglet=retirees", "MEMBRE"))) as unknown as Loaded;
    expect(data.onglet).toBe("en-cours");
    expect(data.canSeeRetired).toBe(false);
    expect(listCalls[0]!.section).toBe("EN_COURS");
  });
});
