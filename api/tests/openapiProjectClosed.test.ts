import { describe, expect, it } from "vitest";
import { buildAppHarness } from "./support/appHarness";

/**
 * Le code PROJECT_CLOSED (403, projet clos = lecture seule) est renvoyé par les routes d'écriture : il doit être
 * documenté dans le contrat, mais pas sur les routes qui l'excluent volontairement (signalement, modération) ni sur les lectures.
 */
interface Operation {
  responses?: Record<string, { description?: string }>;
}

async function contract() {
  const harness = buildAppHarness();
  const res = await harness.app.request("/openapi.json");
  expect(res.status).toBe(200);
  return (await res.json()) as { paths: Record<string, Record<string, Operation>> };
}

const WRITE_ROUTES: Array<[string, string]> = [
  ["post", "/projects/{projectId}/sujets"],
  ["post", "/sujets/{sujetId}/arguments"],
  ["post", "/arguments/{argumentId}/replies"],
  ["post", "/arguments/{argumentId}/react"],
  ["patch", "/arguments/{argumentId}"],
  ["post", "/sujets/{sujetId}/questions"],
  ["post", "/sujets/{sujetId}/problemes"],
  ["post", "/sujets/{sujetId}/choix"],
  ["post", "/choix/{choixId}/vote"],
  ["post", "/sujets/{sujetId}/vote-interet"],
  ["post", "/sujets/{sujetId}/vote-final"],
  ["post", "/sujets/{sujetId}/responsables"],
  ["post", "/sujets/{sujetId}/taches"],
  ["post", "/sujets/{sujetId}/open-vote-interet"],
  ["post", "/sujets/{sujetId}/validate"],
];

describe("contrat OpenAPI : PROJECT_CLOSED", () => {
  it("les routes d'écriture documentent 403 PROJECT_CLOSED", async () => {
    const doc = await contract();
    const missing: string[] = [];
    for (const [method, path] of WRITE_ROUTES) {
      const description = doc.paths[path]?.[method]?.responses?.["403"]?.description ?? "";
      if (!description.includes("PROJECT_CLOSED")) missing.push(`${method.toUpperCase()} ${path}`);
    }
    expect(missing).toEqual([]);
  });

  it("les lectures et les routes volontairement exemptées ne le documentent pas", async () => {
    const doc = await contract();
    for (const [method, path] of [
      ["get", "/sujets/{sujetId}"],
      ["get", "/projects/{projectId}"],
      ["post", "/arguments/{argumentId}/report"],
      ["post", "/votes-finaux/{voteId}/masquer"],
    ] as const) {
      const description = doc.paths[path]?.[method]?.responses?.["403"]?.description ?? "";
      expect(description, `${method} ${path}`).not.toContain("PROJECT_CLOSED");
    }
  });
});
