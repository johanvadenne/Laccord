import { describe, expect, it } from "vitest";
import { createProjectService } from "../src/domain/projectService";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemorySujetRepo } from "./support/memorySujetRepo";

async function setup() {
  const groupRepo = new MemoryGroupRepo();
  const projectRepo = new MemoryProjectRepo();
  const service = createProjectService({ groupRepo, projectRepo, sujetRepo: new MemorySujetRepo({ projectRepo }) });
  const group = await groupRepo.createGroup({ name: "Village de Saint-X" });
  await groupRepo.createMembership({
    userId: "admin1",
    groupId: group.id,
    role: "ADMINISTRATEUR",
    status: "ACTIF",
  });
  await groupRepo.createMembership({
    userId: "modo1",
    groupId: group.id,
    role: "MODERATEUR",
    status: "ACTIF",
  });
  await groupRepo.createMembership({
    userId: "member1",
    groupId: group.id,
    role: "MEMBRE",
    status: "ACTIF",
  });
  return { groupRepo, projectRepo, service, groupId: group.id };
}

describe("createProject — R-30 (Administrateur ou Modérateur uniquement)", () => {
  it("allows an active administrator to create a project", async () => {
    const { service, groupId } = await setup();
    const result = await service.createProject({ now: new Date(),
      groupId,
      requestingUserId: "admin1",
      name: "Aménagement du centre bourg",
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.name).toBe("Aménagement du centre bourg");
  });

  it("allows an active moderator to create a project", async () => {
    const { service, groupId } = await setup();
    const result = await service.createProject({ now: new Date(),
      groupId,
      requestingUserId: "modo1",
      name: "Fête du village",
    });
    expect(result.ok).toBe(true);
  });

  it("forbids a plain member from creating a project", async () => {
    const { service, groupId } = await setup();
    const result = await service.createProject({ now: new Date(),
      groupId,
      requestingUserId: "member1",
      name: "Tentative non autorisée",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("forbids a stranger with no membership from creating a project", async () => {
    const { service, groupId } = await setup();
    const result = await service.createProject({ now: new Date(),
      groupId,
      requestingUserId: "unknown",
      name: "Tentative non autorisée",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("rejects an empty name", async () => {
    const { service, groupId } = await setup();
    const result = await service.createProject({ now: new Date(), groupId, requestingUserId: "admin1", name: "   " });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("INVALID_NAME");
  });
});

describe("getProject — accès ouvert à tout le groupe (cette tranche)", () => {
  it("lets any active member read a single project", async () => {
    const { service, groupId } = await setup();
    const created = await service.createProject({ now: new Date(), groupId, requestingUserId: "admin1", name: "Projet A" });
    if (!created.ok) throw new Error("setup failed");

    const result = await service.getProject({ now: new Date(), projectId: created.value.id, requestingUserId: "member1" });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.name).toBe("Projet A");
  });

  it("forbids a non-member from reading a project", async () => {
    const { service, groupId } = await setup();
    const created = await service.createProject({ now: new Date(), groupId, requestingUserId: "admin1", name: "Projet A" });
    if (!created.ok) throw new Error("setup failed");

    const result = await service.getProject({ now: new Date(), projectId: created.value.id, requestingUserId: "unknown" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("returns NOT_FOUND for an unknown project", async () => {
    const { service } = await setup();
    const result = await service.getProject({ now: new Date(), projectId: "unknown-id", requestingUserId: "admin1" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("NOT_FOUND");
  });
});

describe("listProjectsForGroup — accès ouvert à tout le groupe (cette tranche)", () => {
  it("lets any active member list the group's projects", async () => {
    const { service, groupId } = await setup();
    await service.createProject({ now: new Date(), groupId, requestingUserId: "admin1", name: "Projet A" });

    const result = await service.listProjectsForGroup({ now: new Date(), groupId, requestingUserId: "member1" });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toHaveLength(1);
  });

  it("forbids a non-member from listing the group's projects", async () => {
    const { service, groupId } = await setup();
    const result = await service.listProjectsForGroup({ now: new Date(), groupId, requestingUserId: "unknown" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });
});
