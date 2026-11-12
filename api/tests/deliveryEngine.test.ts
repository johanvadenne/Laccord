import { describe, expect, it, vi } from "vitest";
import { claimAndDeliver, sweepEach, type ClaimAndDeliverSpec } from "../src/domain/deliveryEngine";
import { NotificationEmitError } from "../src/domain/notificationService";

function spec(over: Partial<ClaimAndDeliverSpec<string>> = {}) {
  const calls: string[] = [];
  const s: ClaimAndDeliverSpec<string> = {
    label: "test",
    partial: "release",
    claim: async () => (calls.push("claim"), "c"),
    run: async () => void calls.push("run"),
    release: async () => void calls.push("release"),
    complete: async () => void calls.push("complete"),
    afterComplete: async () => void calls.push("after"),
    ...over,
  };
  return { calls, s };
}
const partialErr = () => new NotificationEmitError([{ userId: "u", error: new Error("x") }], 3);
const totalErr = () => new NotificationEmitError([{ userId: "u", error: new Error("x") }], 1);

describe("moteur de livraison", () => {
  it("rien a revendiquer : rien n'est execute", async () => {
    const { s, calls } = spec({ claim: async () => null });
    expect(await claimAndDeliver(s)).toEqual({ delivered: false });
    expect(calls).toEqual([]);
  });
  it("revendique, envoie, termine, puis effets de bord", async () => {
    const { s, calls } = spec();
    expect(await claimAndDeliver(s)).toEqual({ delivered: true });
    expect(calls).toEqual(["claim", "run", "complete", "after"]);
  });
  it("erreur d'envoi : revendication relachee puis erreur relancee, jamais terminee", async () => {
    const { s, calls } = spec({ run: async () => { throw new Error("boom"); } });
    await expect(claimAndDeliver(s)).rejects.toThrow("boom");
    expect(calls).toEqual(["claim", "release"]);
  });
  it("un relachement qui echoue ne masque pas l'erreur d'origine", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { s } = spec({ run: async () => { throw new Error("boom"); }, release: async () => { throw new Error("release"); } });
    await expect(claimAndDeliver(s)).rejects.toThrow("boom");
  });
  it("echec partiel, mode release : journalise, relache, relance", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { s, calls } = spec({ run: async () => { throw partialErr(); } });
    await expect(claimAndDeliver(s)).rejects.toBeInstanceOf(NotificationEmitError);
    expect(calls).toEqual(["claim", "release"]);
    expect(log).toHaveBeenCalled();
  });
  it("echec partiel, mode complete : journalise et termine", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { s, calls } = spec({ partial: "complete", run: async () => { throw partialErr(); } });
    expect(await claimAndDeliver(s)).toEqual({ delivered: true });
    expect(calls).toEqual(["claim", "complete", "after"]);
  });
  it("echec TOTAL meme en mode complete : relache et relance", async () => {
    const { s, calls } = spec({ partial: "complete", run: async () => { throw totalErr(); } });
    await expect(claimAndDeliver(s)).rejects.toBeInstanceOf(NotificationEmitError);
    expect(calls).toEqual(["claim", "release"]);
  });
  it("abandon : ni terminee ni relachee ; release : relachee sans erreur", async () => {
    const a = spec({ run: async () => "abandon" });
    expect(await claimAndDeliver(a.s)).toEqual({ delivered: false });
    expect(a.calls).toEqual(["claim"]);
    const r = spec({ run: async () => "release" });
    expect(await claimAndDeliver(r.s)).toEqual({ delivered: false });
    expect(r.calls).toEqual(["claim", "release"]);
  });
  it("marque non posee (revendication perdue) : non livre, pas d'effet de bord", async () => {
    const { s, calls } = spec({ complete: async () => false });
    expect(await claimAndDeliver(s)).toEqual({ delivered: false });
    expect(calls).toEqual(["claim", "run"]);
  });
  it("balayage : un element en echec n'empeche pas les suivants", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const n = await sweepEach("t", ["a", "b", "c"], (x) => x, async (x) => {
      if (x === "b") throw new Error("b");
      return true;
    });
    expect(n).toBe(2);
  });
});
