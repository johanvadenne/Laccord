import { beforeEach, describe, expect, it, vi } from "vitest";

const getHome = vi.fn();
const getTodo = vi.fn();
vi.mock("$lib/server/api", () => ({ api: { getHome: (...args: unknown[]) => getHome(...args), getTodo: (...args: unknown[]) => getTodo(...args) } }));

import { ApiError } from "../src/lib/server/apiClient";
import { GET } from "../src/routes/accueil/donnees/+server";

const event = { url: new URL("http://localhost/accueil/donnees") } as never;
const todoEvent = { url: new URL("http://localhost/accueil/donnees?liste=a-faire") } as never;

beforeEach(() => {
  getHome.mockReset();
  getTodo.mockReset();
  vi.restoreAllMocks();
});

describe("GET /accueil/donnees", () => {
  it("succès : JSON non mis en cache et variant selon le cookie de session", async () => {
    getHome.mockResolvedValue({ groupes: [], generatedAt: "2026-10-18T10:00:00.000Z" });
    const res = await GET(event);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("vary")).toMatch(/cookie/i);
  });

  it("?liste=a-faire relit la liste « À faire » (et jamais l'accueil)", async () => {
    getTodo.mockResolvedValue({ actions: [], total: 0, nouveautes: [], generatedAt: "2026-10-18T10:00:00.000Z" });
    const res = await GET(todoEvent);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ actions: [], total: 0 });
    expect(getTodo).toHaveBeenCalledTimes(1);
    expect(getHome).not.toHaveBeenCalled();
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("erreur d'API : statut et code relayés, toujours Vary: Cookie", async () => {
    getHome.mockRejectedValue(new ApiError(401, { error: "UNAUTHENTICATED", message: "Session requise." }));
    const res = await GET(event);
    expect(res.status).toBe(401);
    expect(res.headers.get("vary")).toMatch(/cookie/i);
  });

  it("erreur inattendue : 502 et l'erreur d'origine est journalisée (jamais avalée en silence)", async () => {
    const boom = new Error("ECONNREFUSED");
    getHome.mockRejectedValue(boom);
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await GET(event);
    expect(res.status).toBe(502);
    expect(res.headers.get("vary")).toMatch(/cookie/i);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(logged.mock.calls[0]).toContain(boom);
    const body = (await res.json()) as { message: string };
    expect(body.message).not.toMatch(/ECONNREFUSED/);
  });
});
