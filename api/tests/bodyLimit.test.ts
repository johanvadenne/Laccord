import { describe, expect, it } from "vitest";
import { MAX_REQUEST_BODY_BYTES } from "../src/app";
import { buildAppHarness } from "./support/appHarness";

describe("borne globale du corps des requetes", () => {
  it("un corps de plus de 256 Ko est refuse (413) avant toute validation, sur une route authentifiee comme publique", async () => {
    const { app, cookieFor } = buildAppHarness();
    const huge = JSON.stringify({ x: "a".repeat(MAX_REQUEST_BODY_BYTES + 10) });
    const cookie = await cookieFor("11111111-1111-4111-8111-111111111111");
    for (const [path, headers] of [["/auth/request-code", {}], ["/groups", { cookie }]] as const) {
      const res = await app.request(path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: huge });
      expect(res.status, path).toBe(413);
      expect(((await res.json()) as { error: string }).error).toBe("PAYLOAD_TOO_LARGE");
    }
  });
  it("un corps normal passe", async () => {
    const { app } = buildAppHarness();
    const res = await app.request("/auth/request-code", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "a@example.test" }) });
    expect(res.status).toBe(200);
  });
});
