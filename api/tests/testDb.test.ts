import { describe, expect, it } from "vitest";
import { assertTestDatabase, isTestDatabase, testDatabaseUrl, withConnectionLimit } from "./support/testDb";

describe("garde-fou de la base de test", () => {
  it("refuse une base dont le nom ne se termine pas par _test", () => {
    expect(() => assertTestDatabase("postgresql://u@127.0.0.1:5433/laccord_dev?schema=public")).toThrow(/_test/);
    expect(() => assertTestDatabase(undefined)).toThrow();
    expect(isTestDatabase("postgresql://u@h/laccord_prod")).toBe(false);
  });
  it("accepte laccord_test", () => {
    expect(() => assertTestDatabase("postgresql://u@127.0.0.1:5433/laccord_test")).not.toThrow();
  });
  it("derive laccord_test de laccord_dev, ne touche pas une base deja _test, honore la surcharge", () => {
    expect(testDatabaseUrl({ DATABASE_URL: "postgresql://u@h:5433/laccord_dev?schema=public" })).toContain("/laccord_test?");
    expect(testDatabaseUrl({ DATABASE_URL: "postgresql://u@h:5433/x_test" })).toBe("postgresql://u@h:5433/x_test");
    expect(testDatabaseUrl({ DATABASE_URL: "postgresql://u@h/a", LACCORD_TEST_DATABASE_URL: "postgresql://u@h/b_test" })).toBe("postgresql://u@h/b_test");
    expect(testDatabaseUrl({})).toBeUndefined();
  });
  it("les tests tournent bien sur une base _test, jamais laccord_dev", () => {
    expect(isTestDatabase(process.env.DATABASE_URL ?? "")).toBe(true);
  });
  it("borne le pool", () => {
    expect(withConnectionLimit("postgresql://u@h/x_test")).toMatch(/connection_limit=4/);
    expect(withConnectionLimit("postgresql://u@h/x_test?connection_limit=3")).toMatch(/connection_limit=3$/);
  });
});

describe("garde-fou d'hote (evaluation 001, majeur 6)", () => {
  it("les tests refusent un hote distant, sauf autorisation explicite", () => {
    expect(() => assertTestDatabase("postgresql://u@db.prod.example.com:5432/laccord_test", {})).toThrow(/hote "db.prod.example.com"/);
    expect(() => assertTestDatabase("postgresql://u@10.0.0.5/laccord_test", {})).toThrow(/127\.0\.0\.1/);
    expect(() => assertTestDatabase("postgresql://u@db.ci.example.com/laccord_test", { LACCORD_TEST_ALLOW_REMOTE: "1" })).not.toThrow();
    for (const host of ["127.0.0.1", "localhost", "[::1]"]) expect(() => assertTestDatabase(`postgresql://u@${host}:5433/laccord_test`, {})).not.toThrow();
  });
  it("un hote distant ne contourne pas le suffixe _test", () => {
    expect(() => assertTestDatabase("postgresql://u@db.ci.example.com/laccord", { LACCORD_TEST_ALLOW_REMOTE: "1" })).toThrow(/_test/);
  });
});
