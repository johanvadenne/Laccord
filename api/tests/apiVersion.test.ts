import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { API_VERSION } from "../src/apiVersion";

describe("version de l'API", () => {
  it("le fichier openapi versionne porte la meme version que app.ts (constante partagee)", () => {
    const spec = JSON.parse(readFileSync(resolve(__dirname, "../../openapi/openapi.json"), "utf8")) as { info: { version: string } };
    expect(spec.info.version).toBe(API_VERSION);
    expect(API_VERSION).toMatch(/^0\.12\.\d+$/);
  });
});
