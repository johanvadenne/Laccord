import { describe, expect, it } from "vitest";
import { createProblemeService } from "../src/domain/problemeService";
import { createSujetService } from "../src/domain/sujetService";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryProblemeRepo } from "./support/memoryProblemeRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemorySujetRepo } from "./support/memorySujetRepo";

async function setup() {
  const groupRepo = new MemoryGroupRepo();
  const projectRepo = new MemoryProjectRepo();
  const sujetRepo = new MemorySujetRepo();
  const problemeRepo = new MemoryProblemeRepo();
  const sujetService = createSujetService({ groupRepo, projectRepo, sujetRepo });
  const service = createProblemeService({ groupRepo, sujetRepo, problemeRepo });

  const group = await groupRepo.createGroup({ name: "Village" });
  await groupRepo.createMembership({ userId: "admin1", groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "modo1", groupId: group.id, role: "MODERATEUR", status: "ACTIF" });
  for (const id of ["member1", "member2", "member3", "member4", "member5", "member6"]) {
    await groupRepo.createMembership({ userId: id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  }
  await groupRepo.createMembership({ userId: "suspended1", groupId: group.id, role: "MEMBRE", status: "SUSPENDU" });

  const project = await projectRepo.createProject({ groupId: group.id, name: "Projet test", createdByUserId: "admin1" });
  const proposed = await sujetService.proposeSujet({ now: new Date(),
    groupId: group.id,
    projectId: project.id,
    requestingUserId: "admin1",
    title: "Titre",
    description: "Description",
  });
  if (!proposed.ok) throw new Error("setup failed");
  const now = new Date("2026-01-01T10:00:00Z");
  const debat = await sujetService.openDebatDirectly({ sujetId: proposed.value.id, requestingUserId: "admin1", now });
  if (!debat.ok) throw new Error("setup failed");

  return { groupRepo, sujetRepo, problemeRepo, service, sujetId: debat.value.id, now };
}

describe("createProbleme — pendant le débat uniquement, membre actif requis", () => {
  it("creates a probleme for an active member", async () => {
    const { service, sujetId, now } = await setup();
    const result = await service.createProbleme({ sujetId, requestingUserId: "member1", title: "Comment protéger les enfants ?", now });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.status).toBe("OUVERT");
  });

  it("forbids a suspended member", async () => {
    const { service, sujetId, now } = await setup();
    const result = await service.createProbleme({ sujetId, requestingUserId: "suspended1", title: "?", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });
});

describe("avis rapide — répartition cachée avant d'avoir répondu (R-712/632)", () => {
  it("hides breakdown until the member has given their own avis", async () => {
    const { service, sujetId, now } = await setup();
    const probleme = await service.createProbleme({ sujetId, requestingUserId: "member1", title: "P", now });
    if (!probleme.ok) throw new Error("setup failed");

    const before = await service.getAvisSummary({ now: new Date(), problemeId: probleme.value.id, requestingUserId: "member2" });
    expect(before.ok).toBe(true);
    if (before.ok) {
      expect(before.value.hasGiven).toBe(false);
      expect(before.value.breakdown).toBeNull();
    }

    const given = await service.giveAvis({ problemeId: probleme.value.id, requestingUserId: "member2", valeur: "OUI", now });
    expect(given.ok).toBe(true);
    if (given.ok) {
      expect(given.value.hasGiven).toBe(true);
      expect(given.value.breakdown).toEqual({ oui: 1, non: 0, jeNeSaisPas: 0 });
    }
  });

  it("is modifiable (R-710)", async () => {
    const { service, sujetId, now } = await setup();
    const probleme = await service.createProbleme({ sujetId, requestingUserId: "member1", title: "P", now });
    if (!probleme.ok) throw new Error("setup failed");
    await service.giveAvis({ problemeId: probleme.value.id, requestingUserId: "member2", valeur: "OUI", now });
    const updated = await service.giveAvis({ problemeId: probleme.value.id, requestingUserId: "member2", valeur: "NON", now });
    expect(updated.ok).toBe(true);
    if (updated.ok) expect(updated.value.ownValeur).toBe("NON");
  });
});

describe("solutions — soutien, amélioration, jauge", () => {
  it("creates a solution and supports it", async () => {
    const { service, sujetId, now } = await setup();
    const probleme = await service.createProbleme({ sujetId, requestingUserId: "member1", title: "P", now });
    if (!probleme.ok) throw new Error("setup failed");
    const solution = await service.createSolution({ problemeId: probleme.value.id, requestingUserId: "member1", title: "Grillage", now });
    expect(solution.ok).toBe(true);
    if (!solution.ok) throw new Error("setup failed");

    const support = await service.supportSolution({ solutionId: solution.value.id, requestingUserId: "member2", now });
    expect(support.ok).toBe(true);
    if (support.ok) expect(support.value.supportCount).toBe(1);
  });

  it("forbids supporting one's own solution", async () => {
    const { service, sujetId, now } = await setup();
    const probleme = await service.createProbleme({ sujetId, requestingUserId: "member1", title: "P", now });
    if (!probleme.ok) throw new Error("setup failed");
    const solution = await service.createSolution({ problemeId: probleme.value.id, requestingUserId: "member1", title: "Grillage", now });
    if (!solution.ok) throw new Error("setup failed");
    const support = await service.supportSolution({ solutionId: solution.value.id, requestingUserId: "member1", now });
    expect(support.ok).toBe(false);
    if (!support.ok) expect(support.error).toBe("CANNOT_SUPPORT_OWN_SOLUTION");
  });

  it("proposes an improvement linked to the original solution (R-745/746)", async () => {
    const { service, sujetId, now } = await setup();
    const probleme = await service.createProbleme({ sujetId, requestingUserId: "member1", title: "P", now });
    if (!probleme.ok) throw new Error("setup failed");
    const original = await service.createSolution({ problemeId: probleme.value.id, requestingUserId: "member1", title: "Grillage", now });
    if (!original.ok) throw new Error("setup failed");

    const improvement = await service.proposeImprovement({
      solutionId: original.value.id,
      requestingUserId: "member2",
      title: "Grillage plus haut",
      now,
    });
    expect(improvement.ok).toBe(true);
    if (improvement.ok) expect(improvement.value.parentSolutionId).toBe(original.value.id);

    const list = await service.listSolutions({ now: new Date(), problemeId: probleme.value.id, requestingUserId: "member1" });
    expect(list.ok).toBe(true);
    if (list.ok) {
      const originalWithCounts = list.value.find((s) => s.id === original.value.id);
      expect(originalWithCounts?.improvedByIds).toContain((improvement as { ok: true; value: { id: string } }).value.id);
    }
  });

  it("does not transfer support between a solution and its improvement (R-747)", async () => {
    const { service, sujetId, now } = await setup();
    const probleme = await service.createProbleme({ sujetId, requestingUserId: "member1", title: "P", now });
    if (!probleme.ok) throw new Error("setup failed");
    const original = await service.createSolution({ problemeId: probleme.value.id, requestingUserId: "member1", title: "Grillage", now });
    if (!original.ok) throw new Error("setup failed");
    await service.supportSolution({ solutionId: original.value.id, requestingUserId: "member2", now });

    const improvement = await service.proposeImprovement({
      solutionId: original.value.id,
      requestingUserId: "member3",
      title: "Grillage plus haut",
      now,
    });
    if (!improvement.ok) throw new Error("setup failed");

    const list = await service.listSolutions({ now: new Date(), problemeId: probleme.value.id, requestingUserId: "member1" });
    if (!list.ok) throw new Error("setup failed");
    const improvementWithCounts = list.value.find((s) => s.id === improvement.value.id);
    expect(improvementWithCounts?.supportCount).toBe(0);
  });

  it("exposes remainingForRetention as a plain-language gauge (R-742)", async () => {
    const { service, sujetId, now } = await setup();
    const probleme = await service.createProbleme({ sujetId, requestingUserId: "member1", title: "P", now });
    if (!probleme.ok) throw new Error("setup failed");
    const solution = await service.createSolution({ problemeId: probleme.value.id, requestingUserId: "member1", title: "Grillage", now });
    if (!solution.ok) throw new Error("setup failed");
    await service.supportSolution({ solutionId: solution.value.id, requestingUserId: "member2", now });

    const list = await service.listSolutions({ now: new Date(), problemeId: probleme.value.id, requestingUserId: "member1" });
    if (!list.ok) throw new Error("setup failed");
    const found = list.value.find((s) => s.id === solution.value.id);
    // 1 soutien pour l'instant, seuil minimal absolu de 5 (peu d'intéressés) -> encore 4.
    expect(found?.remainingForRetention).toBe(4);
  });

  it("sorts solutions by support count descending (R-743)", async () => {
    const { service, sujetId, now } = await setup();
    const probleme = await service.createProbleme({ sujetId, requestingUserId: "member1", title: "P", now });
    if (!probleme.ok) throw new Error("setup failed");
    const a = await service.createSolution({ problemeId: probleme.value.id, requestingUserId: "member1", title: "A", now });
    const b = await service.createSolution({ problemeId: probleme.value.id, requestingUserId: "member2", title: "B", now });
    if (!a.ok || !b.ok) throw new Error("setup failed");
    await service.supportSolution({ solutionId: b.value.id, requestingUserId: "member1", now });
    await service.supportSolution({ solutionId: b.value.id, requestingUserId: "member3", now });
    await service.supportSolution({ solutionId: a.value.id, requestingUserId: "member4", now });

    const list = await service.listSolutions({ now: new Date(), problemeId: probleme.value.id, requestingUserId: "member1" });
    if (!list.ok) throw new Error("setup failed");
    expect(list.value[0]?.id).toBe(b.value.id);
  });
});

describe("clôture automatique 'Résolu' par seuil (50% des intéressés, min. 5)", () => {
  it("auto-closes once a solution reaches the absolute minimum of 5 supports", async () => {
    const { service, sujetId, now } = await setup();
    const probleme = await service.createProbleme({ sujetId, requestingUserId: "member1", title: "P", now });
    if (!probleme.ok) throw new Error("setup failed");
    const solution = await service.createSolution({ problemeId: probleme.value.id, requestingUserId: "member1", title: "Grillage", now });
    if (!solution.ok) throw new Error("setup failed");

    for (const id of ["member2", "member3", "member4", "member5", "member6"]) {
      await service.supportSolution({ solutionId: solution.value.id, requestingUserId: id, now });
    }

    const read = await service.getProbleme({ now: new Date(), problemeId: probleme.value.id, requestingUserId: "member1" });
    expect(read.ok).toBe(true);
    if (read.ok) {
      expect(read.value.status).toBe("RESOLU");
      expect(read.value.retainedSolutionId).toBe(solution.value.id);
    }
  });

  it("stays open below the threshold", async () => {
    const { service, sujetId, now } = await setup();
    const probleme = await service.createProbleme({ sujetId, requestingUserId: "member1", title: "P", now });
    if (!probleme.ok) throw new Error("setup failed");
    const solution = await service.createSolution({ problemeId: probleme.value.id, requestingUserId: "member1", title: "Grillage", now });
    if (!solution.ok) throw new Error("setup failed");
    await service.supportSolution({ solutionId: solution.value.id, requestingUserId: "member2", now });

    const read = await service.getProbleme({ now: new Date(), problemeId: probleme.value.id, requestingUserId: "member1" });
    expect(read.ok).toBe(true);
    if (read.ok) expect(read.value.status).toBe("OUVERT");
  });

  it("is read-only once closed (R-700)", async () => {
    const { service, sujetId, now } = await setup();
    const probleme = await service.createProbleme({ sujetId, requestingUserId: "member1", title: "P", now });
    if (!probleme.ok) throw new Error("setup failed");
    const solution = await service.createSolution({ problemeId: probleme.value.id, requestingUserId: "member1", title: "Grillage", now });
    if (!solution.ok) throw new Error("setup failed");
    for (const id of ["member2", "member3", "member4", "member5", "member6"]) {
      await service.supportSolution({ solutionId: solution.value.id, requestingUserId: id, now });
    }
    const another = await service.createSolution({ problemeId: probleme.value.id, requestingUserId: "member2", title: "Autre", now });
    expect(another.ok).toBe(false);
    if (!another.ok) expect(another.error).toBe("CLOSED");
  });
});

describe("clôture manuelle (admin/modérateur uniquement, après inactivité)", () => {
  it("forbids a regular member from closing manually", async () => {
    const { service, sujetId, now } = await setup();
    const probleme = await service.createProbleme({ sujetId, requestingUserId: "member1", title: "P", now });
    if (!probleme.ok) throw new Error("setup failed");
    const later = new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000);
    const result = await service.closeManually({
      problemeId: probleme.value.id,
      requestingUserId: "member1",
      outcome: "NON_RESOLU",
      now: later,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("forbids a suspended admin from closing manually (active-member guard on author/mod-only actions)", async () => {
    const { service, sujetId, now, groupRepo, sujetRepo } = await setup();
    const sujet = await sujetRepo.findSujetById(sujetId);
    if (!sujet) throw new Error("setup failed");
    const membership = await groupRepo.findMembership("admin1", sujet.groupId, now);
    if (!membership) throw new Error("setup failed");
    await groupRepo.updateMembershipStatus(membership.id, "SUSPENDU");

    const probleme = await service.createProbleme({ sujetId, requestingUserId: "member1", title: "P", now });
    if (!probleme.ok) throw new Error("setup failed");
    const later = new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000);
    const result = await service.closeManually({
      problemeId: probleme.value.id,
      requestingUserId: "admin1",
      outcome: "NON_RESOLU",
      now: later,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("refuses to close before the inactivity delay has passed", async () => {
    const { service, sujetId, now } = await setup();
    const probleme = await service.createProbleme({ sujetId, requestingUserId: "member1", title: "P", now });
    if (!probleme.ok) throw new Error("setup failed");
    const result = await service.closeManually({
      problemeId: probleme.value.id,
      requestingUserId: "modo1",
      outcome: "NON_RESOLU",
      now,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("NOT_INACTIVE");
  });

  it("closes as Résolu with the chosen solution after the inactivity delay", async () => {
    const { service, sujetId, now } = await setup();
    const probleme = await service.createProbleme({ sujetId, requestingUserId: "member1", title: "P", now });
    if (!probleme.ok) throw new Error("setup failed");
    const solution = await service.createSolution({ problemeId: probleme.value.id, requestingUserId: "member1", title: "Grillage", now });
    if (!solution.ok) throw new Error("setup failed");
    const later = new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000);
    const result = await service.closeManually({
      problemeId: probleme.value.id,
      requestingUserId: "modo1",
      outcome: "RESOLU",
      retainedSolutionId: solution.value.id,
      now: later,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.status).toBe("RESOLU");
      expect(result.value.retainedSolutionId).toBe(solution.value.id);
    }
  });

  it("requires an explicit retained solution to close as Résolu", async () => {
    const { service, sujetId, now } = await setup();
    const probleme = await service.createProbleme({ sujetId, requestingUserId: "member1", title: "P", now });
    if (!probleme.ok) throw new Error("setup failed");
    const later = new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000);
    const result = await service.closeManually({
      problemeId: probleme.value.id,
      requestingUserId: "modo1",
      outcome: "RESOLU",
      now: later,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("INVALID_OUTCOME");
  });
});
