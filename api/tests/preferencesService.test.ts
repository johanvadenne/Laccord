import { describe, expect, it } from "vitest";
import { createPreferencesService, DISCOVERY_KEYS } from "../src/domain/preferencesService";
import { MemoryPreferencesRepo } from "./support/memoryPreferencesRepo";

const NOW = new Date("2026-10-26T10:00:00Z");
function setup() {
  const repo = new MemoryPreferencesRepo();
  return { repo, service: createPreferencesService({ repo }) };
}

describe("preferences d'affichage", () => {
  it("valeurs par defaut : theme automatique, palette par defaut, bulles activees", async () => {
    const { service } = setup();
    expect(await service.get("u1")).toEqual({ theme: "AUTO", palette: "DEFAUT", bullesNouveautes: true, bullesActions: true, decouverteVue: [] });
  });
  it("persiste theme, palette et bulles par personne", async () => {
    const { service } = setup();
    const r = await service.update("u1", { theme: "SOMBRE", palette: "DEUTERANOPIE", bullesActions: false }, NOW);
    expect(r.ok && r.value).toMatchObject({ theme: "SOMBRE", palette: "DEUTERANOPIE", bullesActions: false, bullesNouveautes: true });
    expect((await service.get("u1")).theme).toBe("SOMBRE");
    expect((await service.get("u2")).theme).toBe("AUTO");
  });
  it("refuse un theme ou une palette inconnus", async () => {
    const { service } = setup();
    expect((await service.update("u1", { theme: "NEON" as never }, NOW)).ok).toBe(false);
    expect((await service.update("u1", { palette: "ARC_EN_CIEL" as never }, NOW)).ok).toBe(false);
  });
});

describe("decouverte : une seule fois, revoyable (R-1720, R-1721)", () => {
  it("chaque explication n'est marquee qu'une fois", async () => {
    const { service } = setup();
    await service.markSeen("u1", "VOTE", NOW);
    const r = await service.markSeen("u1", "VOTE", NOW);
    expect(r.ok && r.value.decouverteVue).toEqual(["VOTE"]);
  });
  it("refuse une cle inconnue", async () => {
    const { service } = setup();
    expect((await service.markSeen("u1", "N_IMPORTE_QUOI", NOW)).ok).toBe(false);
  });
  it("« Revoir la decouverte guidee » vide la liste sans toucher a l'affichage", async () => {
    const { service } = setup();
    await service.update("u1", { theme: "CLAIR" }, NOW);
    for (const k of DISCOVERY_KEYS) await service.markSeen("u1", k, NOW);
    const r = await service.resetDiscovery("u1", NOW);
    expect(r.decouverteVue).toEqual([]);
    expect(r.theme).toBe("CLAIR");
  });
});
