import { describe, expect, it } from "vitest";
import { createKeyedQueue, SeatLockBusyError } from "../src/lib/keyedQueue";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("file d'attente par cle (DB-M2)", () => {
  it("serialise les taches d'une meme cle, dans l'ordre d'arrivee, et laisse passer les autres cles", async () => {
    const queue = createKeyedQueue({ maxDepth: 50 });
    const order: string[] = [];
    let active = 0;
    let maxActive = 0;
    const task = (label: string, ms: number) => async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await sleep(ms);
      order.push(label);
      active -= 1;
    };
    await Promise.all([queue.run("a", task("a1", 30)), queue.run("a", task("a2", 5)), queue.run("a", task("a3", 5))]);
    expect(order).toEqual(["a1", "a2", "a3"]);
    expect(maxActive).toBe(1);
    order.length = 0;
    await Promise.all([queue.run("x", task("x", 40)), queue.run("y", task("y", 5))]);
    expect(order).toEqual(["y", "x"]);
  });

  it("une tache en echec ne bloque pas la suivante, et l'erreur est relancee a son appelant", async () => {
    const queue = createKeyedQueue({ maxDepth: 50 });
    const failing = queue.run("k", async () => {
      throw new Error("boom");
    });
    const next = queue.run("k", async () => "ok");
    await expect(failing).rejects.toThrow("boom");
    await expect(next).resolves.toBe("ok");
  });

  it("au-dela de la profondeur maximale, refuse tout de suite (SeatLockBusyError) sans bloquer les autres", async () => {
    const queue = createKeyedQueue({ maxDepth: 2 });
    const slow = [queue.run("k", () => sleep(40)), queue.run("k", () => sleep(1))];
    await expect(queue.run("k", async () => "trop")).rejects.toBeInstanceOf(SeatLockBusyError);
    await Promise.all(slow);
    await expect(queue.run("k", async () => "ok")).resolves.toBe("ok");
  });

  it("n'accumule pas de memoire : la table est vide quand tout est termine", async () => {
    const queue = createKeyedQueue({ maxDepth: 10 });
    await Promise.all([queue.run("a", async () => 1), queue.run("b", async () => 2)]);
    expect(queue.size()).toBe(0);
  });
});
