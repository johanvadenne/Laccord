import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isValidId, u, withQuery } from "../src/lib/server/apiPath";

describe("u — encodage des segments de chemin", () => {
  it("encode chaque valeur interpolée, jamais le gabarit", () => {
    expect(u`/groups/${"abc-123"}/projects`).toBe("/groups/abc-123/projects");
    expect(u`/projects/${"../projects/x/close#"}/close`).toBe("/projects/..%2Fprojects%2Fx%2Fclose%23/close");
    expect(u`/groups/${"a?b=c"}/x/${"d/e"}`).toBe("/groups/a%3Fb%3Dc/x/d%2Fe");
  });
});

describe("withQuery", () => {
  it("encode les valeurs et omet les paramètres vides", () => {
    expect(withQuery("/notifications", { groupId: "a&b=1" })).toBe("/notifications?groupId=a%26b%3D1");
    expect(withQuery("/notifications", { groupId: undefined })).toBe("/notifications");
    expect(withQuery("/x", { a: "1", b: "" })).toBe("/x?a=1");
  });
});

describe("isValidId", () => {
  it("accepte cuid / uuid / jetons courts et refuse le reste", () => {
    for (const ok of ["abc", "ckx1_Z-9", "3f2b8c1e-aaaa-bbbb-cccc-1234567890ab", "a".repeat(64)]) expect(isValidId(ok)).toBe(true);
    for (const bad of ["", "a".repeat(65), "../x", "a/b", "a#b", "a?b", "a b", "é", null, undefined, 12]) expect(isValidId(bad)).toBe(false);
  });
});

describe("api.ts — aucune interpolation de chemin sans encodage", () => {
  const source = readFileSync(new URL("../src/lib/server/api.ts", import.meta.url), "utf8");
  it("tout gabarit de chemin avec ${...} passe par u`...` ou withQuery", () => {
    const offenders = source
      .split("\n")
      .map((line, index) => ({ line, number: index + 1 }))
      .filter(({ line }) => /(?<![A-Za-z])`\/[^`]*\$\{/.test(line));
    expect(offenders).toEqual([]);
  });
});
