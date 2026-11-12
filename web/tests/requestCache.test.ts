import { beforeEach, describe, expect, it, vi } from "vitest";

const getSujet = vi.fn();
const getProject = vi.fn();
vi.mock("$lib/server/api", () => ({
  api: { getSujet: (...a: unknown[]) => getSujet(...a), getProject: (...a: unknown[]) => getProject(...a) },
}));

import { getProjectOnce, getSujetOnce } from "../src/lib/server/requestCache";

beforeEach(() => {
  getSujet.mockReset();
  getProject.mockReset();
  getSujet.mockImplementation(async (_e: unknown, id: string) => ({ id, projectId: "p1" }));
  getProject.mockImplementation(async (_e: unknown, id: string) => ({ id }));
});

describe("lecture unique par requête (layout + page en parallèle)", () => {
  it("deux lectures simultanées du même sujet dans la même requête ne font qu'un appel API", async () => {
    const event = {} as never;
    const [a, b] = await Promise.all([getSujetOnce(event, "s1"), getSujetOnce(event, "s1")]);
    expect(a).toBe(b);
    expect(getSujet).toHaveBeenCalledTimes(1);
  });

  it("des identifiants différents, ou des requêtes différentes, ne partagent pas le cache", async () => {
    await getSujetOnce({} as never, "s1");
    await getSujetOnce({} as never, "s1");
    await getSujetOnce({} as never, "s2");
    expect(getSujet).toHaveBeenCalledTimes(3);
  });

  it("le projet est lu une seule fois par requête aussi", async () => {
    const event = {} as never;
    await Promise.all([getProjectOnce(event, "p1"), getProjectOnce(event, "p1")]);
    expect(getProject).toHaveBeenCalledTimes(1);
  });

  it("un échec n'est pas mémorisé au-delà de la requête mais est partagé entre les lecteurs simultanés", async () => {
    getSujet.mockRejectedValue(new Error("boom"));
    const event = {} as never;
    await expect(Promise.all([getSujetOnce(event, "s1"), getSujetOnce(event, "s1")])).rejects.toThrow("boom");
    expect(getSujet).toHaveBeenCalledTimes(1);
  });
});
