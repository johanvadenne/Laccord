import { describe, expect, it } from "vitest";
import { SlidingWindows } from "../src/lib/slidingWindows";
import { createUserRateLimiter } from "../src/middleware/userRateLimit";

describe("fenetres glissantes partagees (lib/slidingWindows)", () => {
  it("take : accepte jusqu'au plafond puis renvoie les secondes a attendre, sans compter les refus", () => {
    const w = new SlidingWindows(60_000, 100);
    for (let i = 0; i < 3; i++) expect(w.take("k", 3, i * 1000)).toBe(0);
    expect(w.take("k", 3, 10_000)).toBe(50);
    expect(w.take("k", 3, 10_001)).toBe(50);
    expect(w.take("k", 3, 60_000)).toBe(0);
  });

  it("blocked ne consomme rien, add enregistre", () => {
    const w = new SlidingWindows(1000, 100);
    expect(w.blocked("k", 1, 0)).toBe(0);
    w.add("k", 0);
    expect(w.blocked("k", 1, 10)).toBe(1);
    expect(w.blocked("k", 1, 2000)).toBe(0);
  });

  it("les cles sont bornees : les plus anciennes sont oubliees", () => {
    const w = new SlidingWindows(60_000, 5);
    for (let i = 0; i < 50; i++) w.take(`k${i}`, 10, i);
    expect(w.size).toBe(5);
    w.sweep(1_000_000);
    expect(w.size).toBe(0);
  });
});

describe("limiteur par utilisateur : memoire bornee (plafond de cles)", () => {
  it("varier les utilisateurs n'epuise pas la memoire", async () => {
    const limiter = createUserRateLimiter({ max: 5, windowMs: 60_000, maxKeys: 10, now: () => 0 });
    for (let i = 0; i < 200; i++) {
      const store = new Map<string, unknown>([["userId", `u${i}`]]);
      await limiter({ get: (k: string) => store.get(k), header: () => undefined, json: () => new Response() } as never, async () => undefined);
    }
    expect(limiter.size()).toBeLessThanOrEqual(10);
  });
});
