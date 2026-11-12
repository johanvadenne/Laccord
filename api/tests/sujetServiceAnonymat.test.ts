import { describe, expect, it } from "vitest";
import { createSujetService } from "../src/domain/sujetService";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemorySujetRepo } from "./support/memorySujetRepo";

async function setup() {
  const groupRepo = new MemoryGroupRepo();
  const projectRepo = new MemoryProjectRepo();
  const sujetRepo = new MemorySujetRepo();
  const service = createSujetService({ groupRepo, projectRepo, sujetRepo });

  const group = await groupRepo.createGroup({ name: "Village" });
  await groupRepo.createMembership({ userId: "admin1", groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "member1", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  const project = await projectRepo.createProject({ groupId: group.id, name: "Projet", createdByUserId: "admin1" });
  const proposed = await service.proposeSujet({ now: new Date(), groupId: group.id, projectId: project.id, requestingUserId: "admin1", title: "T", description: "D" });
  if (!proposed.ok) throw new Error("setup failed");
  return { groupRepo, sujetRepo, service, sujetId: proposed.value.id };
}

describe("updateSujetAnonymatMode — modifiable avant ouverture du débat, puis verrouillé (R-696)", () => {
  it("has no mode set at creation (inherits the group's default at display time)", async () => {
    const { sujetRepo, sujetId } = await setup();
    const sujet = await sujetRepo.findSujetById(sujetId);
    expect(sujet?.anonymatMode).toBeNull();
  });

  it("lets an administrator set the mode while PROPOSE", async () => {
    const { service, sujetId } = await setup();
    const result = await service.updateSujetAnonymatMode({ now: new Date(), sujetId, requestingUserId: "admin1", mode: "MIXTE" });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.anonymatMode).toBe("MIXTE");
  });

  it("forbids a plain member from changing the sujet's mode", async () => {
    const { service, sujetId } = await setup();
    const result = await service.updateSujetAnonymatMode({ now: new Date(), sujetId, requestingUserId: "member1", mode: "MIXTE" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("locks the mode once the debate is open", async () => {
    const { service, sujetId } = await setup();
    const now = new Date("2026-01-01T10:00:00Z");
    const opened = await service.openDebatDirectly({ sujetId, requestingUserId: "admin1", now });
    expect(opened.ok).toBe(true);

    const result = await service.updateSujetAnonymatMode({ now: new Date(), sujetId, requestingUserId: "admin1", mode: "ANONYME" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("WRONG_STATUS");
  });
});
