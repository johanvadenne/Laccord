import { describe, expect, it } from "vitest";
import { createProjectService } from "../src/domain/projectService";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemorySujetRepo } from "./support/memorySujetRepo";

/**
 * Tranche 8 (R-320 à R-325) : clôture et réouverture d'un projet, réservées
 * aux administrateurs et modérateurs actifs ; résumé de bilan par projet.
 */
async function setup() {
  const groupRepo = new MemoryGroupRepo();
  const projectRepo = new MemoryProjectRepo();
  const sujetRepo = new MemorySujetRepo({ projectRepo });
  const service = createProjectService({ groupRepo, projectRepo, sujetRepo });
  const group = await groupRepo.createGroup({ name: "Village de Saint-X" });
  await groupRepo.createMembership({ userId: "admin1", groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "modo1", groupId: group.id, role: "MODERATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "member1", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "pending1", groupId: group.id, role: "MEMBRE", status: "EN_ATTENTE" });
  const project = await projectRepo.createProject({ groupId: group.id, name: "Aménagement du lac", createdByUserId: "admin1" });
  return { groupRepo, projectRepo, sujetRepo, service, groupId: group.id, project };
}

const now = new Date("2026-10-15T10:00:00Z");

describe("closeProject — R-321 (administrateur ou modérateur)", () => {
  it("un administrateur clôt un projet : statut CLOS, date de clôture = now injecté, auteur de la clôture", async () => {
    const { service, project } = await setup();
    const result = await service.closeProject({ projectId: project.id, requestingUserId: "admin1", now });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.status).toBe("CLOS");
      expect(result.value.closedAt).toEqual(now);
      expect(result.value.closedByUserId).toBe("admin1");
    }
  });

  it("un modérateur peut aussi clore", async () => {
    const { service, project } = await setup();
    const result = await service.closeProject({ projectId: project.id, requestingUserId: "modo1", now });
    expect(result.ok).toBe(true);
  });

  it("un membre simple ne peut pas clore (FORBIDDEN) et le projet reste en cours", async () => {
    const { service, projectRepo, project } = await setup();
    const result = await service.closeProject({ projectId: project.id, requestingUserId: "member1", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
    expect((await projectRepo.findProjectById(project.id))?.status).toBe("EN_COURS");
  });

  it("un non-membre et un membre en attente reçoivent FORBIDDEN", async () => {
    const { service, project } = await setup();
    for (const userId of ["stranger", "pending1"]) {
      const result = await service.closeProject({ projectId: project.id, requestingUserId: userId, now });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("FORBIDDEN");
    }
  });

  it("projet inconnu : NOT_FOUND", async () => {
    const { service } = await setup();
    const result = await service.closeProject({ projectId: "inconnu", requestingUserId: "admin1", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("NOT_FOUND");
  });

  it("clore deux fois : la seconde est refusée (ALREADY_CLOSED) et la date de clôture initiale est conservée", async () => {
    const { service, project } = await setup();
    await service.closeProject({ projectId: project.id, requestingUserId: "admin1", now });
    const later = new Date("2026-10-20T10:00:00Z");
    const second = await service.closeProject({ projectId: project.id, requestingUserId: "modo1", now: later });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toBe("ALREADY_CLOSED");
    const read = await service.getProject({ projectId: project.id, requestingUserId: "member1", now: later });
    expect(read.ok && read.value.closedAt).toEqual(now);
  });
});

describe("reopenProject — R-322", () => {
  it("un administrateur rouvre un projet clos : retour EN_COURS, clôture effacée", async () => {
    const { service, project } = await setup();
    await service.closeProject({ projectId: project.id, requestingUserId: "admin1", now });
    const result = await service.reopenProject({ projectId: project.id, requestingUserId: "admin1", now });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.status).toBe("EN_COURS");
      expect(result.value.closedAt).toBeNull();
      expect(result.value.closedByUserId).toBeNull();
    }
  });

  it("un membre simple ne peut pas rouvrir ; rouvrir un projet en cours est refusé (NOT_CLOSED)", async () => {
    const { service, project } = await setup();
    const open = await service.reopenProject({ projectId: project.id, requestingUserId: "admin1", now });
    expect(open.ok).toBe(false);
    if (!open.ok) expect(open.error).toBe("NOT_CLOSED");

    await service.closeProject({ projectId: project.id, requestingUserId: "admin1", now });
    const forbidden = await service.reopenProject({ projectId: project.id, requestingUserId: "member1", now });
    expect(forbidden.ok).toBe(false);
    if (!forbidden.ok) expect(forbidden.error).toBe("FORBIDDEN");
  });

  it("le sujet d'un projet rouvert n'est plus en lecture seule (projectClosedAt revient à null)", async () => {
    const { service, sujetRepo, project, groupId } = await setup();
    const sujet = await sujetRepo.createSujet({
      projectId: project.id,
      groupId,
      title: "Un sujet",
      description: "d",
      authorUserId: "admin1",
      status: "DEBAT",
    });
    await service.closeProject({ projectId: project.id, requestingUserId: "admin1", now });
    expect((await sujetRepo.findSujetById(sujet.id))?.projectClosedAt).toEqual(now);
    await service.reopenProject({ projectId: project.id, requestingUserId: "admin1", now });
    expect((await sujetRepo.findSujetById(sujet.id))?.projectClosedAt).toBeNull();
  });
});

describe("listProjectOverviewsForGroup — onglets Projets / Projets clos (R-323, R-325)", () => {
  it("sépare les projets en cours et clos, avec le résumé des sujets (en cours / validés / refusés), sans compter les propositions en attente", async () => {
    const { service, sujetRepo, projectRepo, groupId, project } = await setup();
    const clos = await projectRepo.createProject({ groupId, name: "Fête", createdByUserId: "admin1" });
    const mk = (projectId: string, status: Parameters<typeof sujetRepo.createSujet>[0]["status"]) =>
      sujetRepo.createSujet({ projectId, groupId, title: status, description: "d", authorUserId: "admin1", status });
    await mk(project.id, "DEBAT");
    await mk(project.id, "VOTE_FINAL");
    await mk(project.id, "EN_ATTENTE_VALIDATION");
    await mk(clos.id, "TERMINE");
    await mk(clos.id, "REALISATION");
    await mk(clos.id, "TERMINE");
    await mk(clos.id, "PAS_RETENU");
    await service.closeProject({ projectId: clos.id, requestingUserId: "admin1", now });

    const result = await service.listProjectOverviewsForGroup({ groupId, requestingUserId: "member1", now });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const byName = new Map(result.value.map((o) => [o.project.name, o]));
    expect(byName.get("Aménagement du lac")?.resume).toEqual({ enCours: 2, valides: 0, refuses: 0 });
    expect(byName.get("Fête")?.project.status).toBe("CLOS");
    expect(byName.get("Fête")?.resume).toEqual({ enCours: 0, valides: 3, refuses: 1 });
  });

  it("refuse la liste à un non-membre", async () => {
    const { service, groupId } = await setup();
    const result = await service.listProjectOverviewsForGroup({ groupId, requestingUserId: "stranger", now });
    expect(result.ok).toBe(false);
  });
});
