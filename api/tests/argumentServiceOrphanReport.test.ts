import { describe, expect, it } from "vitest";
import { createArgumentService } from "../src/domain/argumentService";
import { createModerationService } from "../src/domain/moderationService";
import { createSujetService } from "../src/domain/sujetService";
import { MemoryArgumentRepo } from "./support/memoryArgumentRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryModerationRepo } from "./support/memoryModerationRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemorySujetRepo } from "./support/memorySujetRepo";

/**
 * Bug moyen (revue post-GAN, point 4) : un Argument signalé (Signalement
 * EN_ATTENTE) qui serait retiré par son auteur avant traitement du
 * signalement pouvait être supprimé définitivement (chemin "non verrouillé"
 * de withdrawOrDeleteArgument), laissant le signalement orphelin —
 * `treatSignalement` levait alors une exception non gérée (500) en tentant
 * de masquer un contenu disparu. Choix retenu : empêcher le retrait tant
 * qu'un signalement est EN_ATTENTE (HAS_PENDING_REPORT), plutôt que de
 * rattraper l'absence de contenu après coup dans treatSignalement — plus
 * simple et cohérent avec le reste du service (même pattern que
 * checkNotRestricted : un contrôle qui empêche l'état invalide d'apparaître).
 */
async function setup() {
  const groupRepo = new MemoryGroupRepo();
  const moderationRepo = new MemoryModerationRepo();
  const projectRepo = new MemoryProjectRepo();
  const sujetRepo = new MemorySujetRepo();
  const argumentRepo = new MemoryArgumentRepo();

  const sujetService = createSujetService({ groupRepo, projectRepo, sujetRepo });
  const argumentService = createArgumentService({ groupRepo, sujetRepo, argumentRepo, moderationRepo });
  const moderationService = createModerationService({ groupRepo, sujetRepo, argumentRepo, moderationRepo });

  const group = await groupRepo.createGroup({ name: "Village" });
  await groupRepo.createMembership({ userId: "admin1", groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "member1", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "member2", groupId: group.id, role: "MEMBRE", status: "ACTIF" });

  const project = await projectRepo.createProject({ groupId: group.id, name: "Projet", createdByUserId: "admin1" });
  const proposed = await sujetService.proposeSujet({ now: new Date(), groupId: group.id, projectId: project.id, requestingUserId: "admin1", title: "T", description: "D" });
  if (!proposed.ok) throw new Error("setup failed");
  const now = new Date("2026-01-01T10:00:00Z");
  const debat = await sujetService.openDebatDirectly({ sujetId: proposed.value.id, requestingUserId: "admin1", now });
  if (!debat.ok) throw new Error("setup failed");
  const sujetId = debat.value.id;

  const argument = await argumentService.createArgument({ sujetId, requestingUserId: "member1", orientation: "POUR", text: "texte", now });
  if (!argument.ok) throw new Error("setup failed");

  return { argumentService, moderationService, argumentId: argument.value.id, now };
}

describe("withdrawArgument — refuse le retrait tant qu'un signalement est en attente (revue post-GAN point 4)", () => {
  it("rejects withdrawing an argument with a pending signalement", async () => {
    const { argumentService, moderationService, argumentId, now } = await setup();
    const report = await moderationService.reportContent({
      contentType: "ARGUMENT",
      contentId: argumentId,
      requestingUserId: "member2",
      motif: "INSULTE",
      now,
    });
    expect(report.ok).toBe(true);

    const withdrawn = await argumentService.withdrawArgument({ argumentId, requestingUserId: "member1", now });
    expect(withdrawn.ok).toBe(false);
    if (!withdrawn.ok) expect(withdrawn.error).toBe("HAS_PENDING_REPORT");
  });

  it("allows withdrawing again once the signalement has been treated (ignored)", async () => {
    const { argumentService, moderationService, argumentId, now } = await setup();
    const report = await moderationService.reportContent({
      contentType: "ARGUMENT",
      contentId: argumentId,
      requestingUserId: "member2",
      motif: "INSULTE",
      now,
    });
    if (!report.ok) throw new Error("setup failed");

    const treated = await moderationService.treatSignalement({
      signalementId: report.value.signalement.id,
      requestingUserId: "admin1",
      action: "IGNORE",
      now,
    });
    expect(treated.ok).toBe(true);

    const withdrawn = await argumentService.withdrawArgument({ argumentId, requestingUserId: "member1", now });
    expect(withdrawn.ok).toBe(true);
  });

  it("still allows withdrawing an argument with no signalement at all", async () => {
    const { argumentService, argumentId, now } = await setup();
    const withdrawn = await argumentService.withdrawArgument({ argumentId, requestingUserId: "member1", now });
    expect(withdrawn.ok).toBe(true);
  });
});
