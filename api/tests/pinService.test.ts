import { describe, expect, it } from "vitest";
import { createPinService } from "../src/domain/pinService";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryPinRepo } from "./support/memoryPinRepo";

/**
 * Tranche 8 (R-220, R-224, R-225) : épingler / désépingler un groupe et le
 * monter / descendre dans la liste des épinglés (alternative accessible au
 * glisser-déposer).
 */
const now = new Date("2026-10-15T10:00:00Z");

async function setup() {
  const groupRepo = new MemoryGroupRepo();
  const pinRepo = new MemoryPinRepo(groupRepo);
  const service = createPinService({ groupRepo, pinRepo });
  const groups = [];
  for (const name of ["A", "B", "C", "D"]) {
    const g = await groupRepo.createGroup({ name });
    await groupRepo.createMembership({ userId: "u1", groupId: g.id, role: "MEMBRE", status: "ACTIF" });
    groups.push(g);
  }
  const outsider = await groupRepo.createGroup({ name: "Autre" });
  const pending = await groupRepo.createGroup({ name: "Attente" });
  await groupRepo.createMembership({ userId: "u1", groupId: pending.id, role: "MEMBRE", status: "EN_ATTENTE" });
  return { groupRepo, pinRepo, service, groups, outsider, pending };
}

async function order(pinRepo: MemoryPinRepo, names: Map<string, string>): Promise<string[]> {
  const pins = await pinRepo.listForUser("u1");
  return pins.map((p) => names.get(p.groupId) ?? p.groupId);
}

describe("pinGroup — Épingler en haut", () => {
  it("place le groupe épinglé tout en haut, les positions restent denses (0..n-1)", async () => {
    const { service, pinRepo, groups } = await setup();
    const names = new Map(groups.map((g) => [g.id, g.name]));
    await service.pinGroup({ groupId: groups[0]!.id, userId: "u1", now });
    await service.pinGroup({ groupId: groups[1]!.id, userId: "u1", now });
    await service.pinGroup({ groupId: groups[2]!.id, userId: "u1", now });
    expect(await order(pinRepo, names)).toEqual(["C", "B", "A"]);
    expect((await pinRepo.listForUser("u1")).map((p) => p.position)).toEqual([0, 1, 2]);
  });

  it("est idempotent : épingler deux fois ne crée qu'une ligne et ne change pas l'ordre", async () => {
    const { service, pinRepo, groups } = await setup();
    await service.pinGroup({ groupId: groups[0]!.id, userId: "u1", now });
    await service.pinGroup({ groupId: groups[1]!.id, userId: "u1", now });
    await service.pinGroup({ groupId: groups[0]!.id, userId: "u1", now });
    const pins = await pinRepo.listForUser("u1");
    expect(pins).toHaveLength(2);
    expect(pins[0]!.groupId).toBe(groups[1]!.id);
  });

  it("refuse un groupe dont on n'est pas membre actif (FORBIDDEN) : non-membre ou demande en attente", async () => {
    const { service, pinRepo, outsider, pending } = await setup();
    for (const g of [outsider, pending]) {
      const result = await service.pinGroup({ groupId: g.id, userId: "u1", now });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("FORBIDDEN");
    }
    expect(await pinRepo.listForUser("u1")).toHaveLength(0);
  });

  it("les épingles d'un utilisateur n'affectent jamais celles d'un autre", async () => {
    const { service, pinRepo, groups, groupRepo } = await setup();
    await groupRepo.createMembership({ userId: "u2", groupId: groups[0]!.id, role: "MEMBRE", status: "ACTIF" });
    await service.pinGroup({ groupId: groups[0]!.id, userId: "u1", now });
    await service.pinGroup({ groupId: groups[0]!.id, userId: "u2", now });
    await service.unpinGroup({ groupId: groups[0]!.id, userId: "u1", now });
    expect(await pinRepo.listForUser("u1")).toHaveLength(0);
    expect(await pinRepo.listForUser("u2")).toHaveLength(1);
  });
});

describe("unpinGroup — Désépingler", () => {
  it("retire l'épingle et recompacte les positions", async () => {
    const { service, pinRepo, groups } = await setup();
    const names = new Map(groups.map((g) => [g.id, g.name]));
    for (const g of groups.slice(0, 3)) await service.pinGroup({ groupId: g.id, userId: "u1", now });
    // ordre : C, B, A
    await service.unpinGroup({ groupId: groups[1]!.id, userId: "u1", now });
    expect(await order(pinRepo, names)).toEqual(["C", "A"]);
    expect((await pinRepo.listForUser("u1")).map((p) => p.position)).toEqual([0, 1]);
  });

  it("désépingler un groupe non épinglé est sans effet (idempotent, pas d'erreur)", async () => {
    const { service, groups } = await setup();
    const result = await service.unpinGroup({ groupId: groups[0]!.id, userId: "u1", now });
    expect(result.ok).toBe(true);
  });
});

describe("moveGroup — Monter / Descendre (R-225)", () => {
  async function pinned() {
    const world = await setup();
    const names = new Map(world.groups.map((g) => [g.id, g.name]));
    for (const g of world.groups.slice(0, 3)) await world.service.pinGroup({ groupId: g.id, userId: "u1", now });
    return { ...world, names }; // ordre initial : C, B, A
  }

  it("monter échange avec le voisin du dessus", async () => {
    const { service, pinRepo, groups, names } = await pinned();
    const result = await service.moveGroup({ groupId: groups[0]!.id, userId: "u1", direction: "UP", now });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.moved).toBe(true);
    expect(await order(pinRepo, names)).toEqual(["C", "A", "B"]);
  });

  it("descendre échange avec le voisin du dessous", async () => {
    const { service, pinRepo, groups, names } = await pinned();
    await service.moveGroup({ groupId: groups[2]!.id, userId: "u1", direction: "DOWN", now });
    expect(await order(pinRepo, names)).toEqual(["B", "C", "A"]);
  });

  it("monter le premier ou descendre le dernier ne change rien (borne) et le signale", async () => {
    const { service, pinRepo, groups, names } = await pinned();
    const top = await service.moveGroup({ groupId: groups[2]!.id, userId: "u1", direction: "UP", now });
    const bottom = await service.moveGroup({ groupId: groups[0]!.id, userId: "u1", direction: "DOWN", now });
    expect(top.ok && top.value.moved).toBe(false);
    expect(bottom.ok && bottom.value.moved).toBe(false);
    expect(await order(pinRepo, names)).toEqual(["C", "B", "A"]);
  });

  it("un groupe non épinglé ne peut pas être déplacé (NOT_PINNED)", async () => {
    const { service, groups } = await pinned();
    const result = await service.moveGroup({ groupId: groups[3]!.id, userId: "u1", direction: "UP", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("NOT_PINNED");
  });

  it("des déplacements répétés gardent toujours une permutation dense sans doublon de position", async () => {
    const { service, pinRepo, groups } = await pinned();
    for (let i = 0; i < 20; i++) {
      const g = groups[i % 3]!;
      await service.moveGroup({ groupId: g.id, userId: "u1", direction: i % 2 === 0 ? "UP" : "DOWN", now });
      const positions = (await pinRepo.listForUser("u1")).map((p) => p.position);
      expect(positions).toEqual([0, 1, 2]);
    }
  });
});

describe("épingles orphelines", () => {
  it("une épingle sur un groupe que l'utilisateur a quitté est purgée avant toute action, sans fausser l'ordre", async () => {
    const { service, pinRepo, groups, groupRepo } = await setup();
    for (const g of groups.slice(0, 3)) await service.pinGroup({ groupId: g.id, userId: "u1", now });
    // ordre : C, B, A ; l'utilisateur quitte B
    const membership = await groupRepo.findMembership("u1", groups[1]!.id, now);
    await groupRepo.updateMembershipStatus(membership!.id, "PARTI");
    const result = await service.moveGroup({ groupId: groups[0]!.id, userId: "u1", direction: "UP", now });
    expect(result.ok && result.value.moved).toBe(true);
    const pins = await pinRepo.listForUser("u1");
    expect(pins.map((p) => p.groupId)).toEqual([groups[0]!.id, groups[2]!.id]);
    expect(pins.map((p) => p.position)).toEqual([0, 1]);
  });
});
