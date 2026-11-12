import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";
import type { VoteFinalService } from "../src/domain/voteFinalService";
import { registerVoteFinalRoutes } from "../src/routes/voteFinal";
import type { AppEnv } from "../src/types";
import { fail } from "../src/domain/types";

function build(error: "CONVERSION_PENDING" | "SEALING_PENDING") {
  const service = {
    castVote: async () => fail(error, "En attente."),
    getParticipation: async () => fail(error, "En attente."),
    getResults: async () => fail(error, "En attente."),
    maskComment: async () => fail(error, "En attente."),
  } as unknown as VoteFinalService;
  const app = new OpenAPIHono<AppEnv>();
  app.use("*", async (c, next) => {
    c.set("userId", "u1");
    await next();
  });
  registerVoteFinalRoutes(app, { voteFinalService: service });
  return app;
}

describe("routes du vote final : 503 avec Retry-After", () => {
  for (const code of ["CONVERSION_PENDING", "SEALING_PENDING"] as const) {
    it(`${code} -> 503, code explicite, Retry-After, declare dans OpenAPI`, async () => {
      const app = build(code);
      for (const [method, path, body] of [["POST", "/sujets/s1/vote-final", { valeur: "POUR" }], ["GET", "/sujets/s1/vote-final/participation"], ["GET", "/sujets/s1/vote-final/results"]] as const) {
        const res = await app.request(path, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
        expect(res.status, path).toBe(503);
        expect(res.headers.get("retry-after")).toBe("60");
        expect(((await res.json()) as { error: string }).error).toBe(code);
      }
      const doc = app.getOpenAPIDocument({ openapi: "3.0.0", info: { title: "t", version: "1" } });
      expect(JSON.stringify(doc.paths["/sujets/{sujetId}/vote-final/results"])).toContain('"503"');
    });
  }
});
