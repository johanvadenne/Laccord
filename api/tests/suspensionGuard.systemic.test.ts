import { describe, expect, it } from "vitest";
import { createChoixService } from "../src/domain/choixService";
import { createGroupService } from "../src/domain/groupService";
import { createModerationService } from "../src/domain/moderationService";
import { createPointAccordService } from "../src/domain/pointAccordService";
import { createProblemeService } from "../src/domain/problemeService";
import { createProjectService } from "../src/domain/projectService";
import { createRealisationService } from "../src/domain/realisationService";
import { createSujetService } from "../src/domain/sujetService";
import { createVoteFinalService } from "../src/domain/voteFinalService";
import type { Sanction } from "../src/domain/types";
import { MemoryArgumentRepo } from "./support/memoryArgumentRepo";
import { MemoryChoixRepo } from "./support/memoryChoixRepo";
import { MemoryCompteRenduRepo } from "./support/memoryCompteRenduRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryModerationRepo } from "./support/memoryModerationRepo";
import { MemoryPointAccordRepo } from "./support/memoryPointAccordRepo";
import { MemoryProblemeRepo } from "./support/memoryProblemeRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemoryRealisationRepo } from "./support/memoryRealisationRepo";
import { MemorySujetRepo } from "./support/memorySujetRepo";
import { MemoryVoteFinalRepo } from "./support/memoryVoteFinalRepo";

/**
 * Régression Itération 002 — Bug Critique #1 du feedback d'évaluation
 * (gan-harness/feedback/feedback-001.md) : `GroupRepository.findMembership`
 * n'appliquait l'extension "membre Actif suspendu" (R-131/§4.2) que si `now`
 * lui était explicitement transmis. Avant cette itération, seuls
 * `argumentService`/`moderationService`/`questionService` le transmettaient :
 * un membre pourtant Suspendu (via un vrai `Sanction(SUSPENSION)` posé par un
 * administrateur) continuait d'agir presque partout ailleurs.
 *
 * Point important, qui distingue ce test des tests de suspension déjà
 * présents dans chaque `*Service.test.ts` : ceux-ci posent `status: "SUSPENDU"`
 * directement sur la ligne `Membership` stockée (via `createMembership` ou
 * `updateMembershipStatus`). Ce raccourci masque entièrement le bug — le
 * `membership.status` brut est déjà "SUSPENDU", qu'on transmette `now` ou pas.
 * Ici, la suspension est posée comme en production : une Sanction réelle via
 * `moderationService.applySanction`, alors que la ligne `Membership` reste
 * "ACTIF". Seul le passage effectif de `now` à `findMembership` peut alors
 * faire apparaître la suspension — exactement le mécanisme qui avait régressé.
 */
describe("Suspension (Sanction réelle, pas un statut Membership déjà SUSPENDU) — bloque tous les domaines (régression Bug Critique #1)", () => {
  async function setup() {
    const sanctions: Sanction[] = [];
    const groupRepo = new MemoryGroupRepo({ sanctions });
    const moderationRepo = new MemoryModerationRepo({ sanctions });
    const sujetRepo = new MemorySujetRepo();
    const projectRepo = new MemoryProjectRepo();
    const argumentRepo = new MemoryArgumentRepo();
    const choixRepo = new MemoryChoixRepo();
    const pointAccordRepo = new MemoryPointAccordRepo();
    const problemeRepo = new MemoryProblemeRepo();
    const realisationRepo = new MemoryRealisationRepo();
    const voteFinalRepo = new MemoryVoteFinalRepo();
    void MemoryCompteRenduRepo; // import conservé pour cohérence avec les autres suites ; non instancié ici (hors périmètre, voir note du rapport).

    const groupService = createGroupService({ repo: groupRepo, moderationRepo });
    const moderationService = createModerationService({ groupRepo, sujetRepo, argumentRepo, moderationRepo });
    const sujetService = createSujetService({ groupRepo, projectRepo, sujetRepo });
    const problemeService = createProblemeService({ groupRepo, sujetRepo, problemeRepo });
    const choixService = createChoixService({ groupRepo, sujetRepo, choixRepo });
    const pointAccordService = createPointAccordService({ groupRepo, sujetRepo, argumentRepo, pointAccordRepo });
    const projectService = createProjectService({ groupRepo, projectRepo, sujetRepo });
    const realisationService = createRealisationService({ groupRepo, sujetRepo, realisationRepo });
    const voteFinalService = createVoteFinalService({ groupRepo, sujetRepo, voteFinalRepo, compteRenduRepo: new MemoryCompteRenduRepo() });

    const now = new Date("2026-01-01T10:00:00Z");

    const group = await groupRepo.createGroup({ name: "Village du Lac" });
    await groupRepo.createMembership({ userId: "admin1", groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
    await groupRepo.createMembership({ userId: "member1", groupId: group.id, role: "MEMBRE", status: "ACTIF" });

    const project = await projectRepo.createProject({ groupId: group.id, name: "Projet", createdByUserId: "admin1" });

    const sujetDebat = await sujetRepo.createSujet({
      projectId: project.id,
      groupId: group.id,
      title: "Sujet en débat",
      description: "Description",
      authorUserId: "admin1",
      status: "DEBAT",
    });
    const sujetValide = await sujetRepo.createSujet({
      projectId: project.id,
      groupId: group.id,
      title: "Sujet validé",
      description: "Description",
      authorUserId: "admin1",
      status: "VALIDE",
    });
    const sujetVoteFinal = await sujetRepo.createSujet({
      projectId: project.id,
      groupId: group.id,
      title: "Sujet en vote final",
      description: "Description",
      authorUserId: "admin1",
      status: "VOTE_FINAL",
    });

    // La ligne `Membership` de member1 reste "ACTIF" de bout en bout : seule
    // une vraie Sanction(SUSPENSION), posée exactement comme le ferait un
    // administrateur via le centre de modération, matérialise la suspension.
    const sanction = await moderationService.applySanction({
      groupId: group.id,
      targetUserId: "member1",
      niveau: "SUSPENSION",
      motif: "Récidive de propos insultants",
      dureeJours: 7,
      requestingUserId: "admin1",
      now,
    });
    expect(sanction.ok).toBe(true);
    // Lecture directe de la ligne stockée (pas via `findMembership`, qui
    // exige désormais toujours `now` et ne doit plus offrir de chemin
    // "sans vérification") : confirme que seule la Sanction matérialise la
    // suspension, jamais une écriture sur `Membership.status` lui-même.
    const rawMembership = groupRepo.memberships.find((m) => m.userId === "member1" && m.groupId === group.id);
    expect(rawMembership?.status).toBe("ACTIF");

    return {
      groupRepo,
      groupService,
      sujetService,
      problemeService,
      choixService,
      pointAccordService,
      projectService,
      realisationService,
      voteFinalService,
      group,
      project,
      sujetDebat,
      sujetValide,
      sujetVoteFinal,
      now,
    };
  }

  it("groupService.listGroupsForUser reflète SUSPENDU (et non ACTIF) pour ce membre — repro exacte §GET /groups", async () => {
    const { groupService, now } = await setup();
    const groups = await groupService.listGroupsForUser("member1", now);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.membership.status).toBe("SUSPENDU");
  });

  it("sujetService.getSujet refuse la lecture d'un sujet — repro exacte §GET /sujets/:id", async () => {
    const { sujetService, sujetDebat, now } = await setup();
    const result = await sujetService.getSujet({ sujetId: sujetDebat.id, requestingUserId: "member1", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("problemeService.createProbleme refuse l'écriture — repro exacte §POST /sujets/:id/problemes", async () => {
    const { problemeService, sujetDebat, now } = await setup();
    const result = await problemeService.createProbleme({ sujetId: sujetDebat.id, requestingUserId: "member1", title: "Un problème", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("choixService.createChoix refuse l'écriture", async () => {
    const { choixService, sujetDebat, now } = await setup();
    const result = await choixService.createChoix({
      sujetId: sujetDebat.id,
      requestingUserId: "member1",
      title: "Un choix",
      options: ["A", "B"],
      voteDebutAt: now,
      now,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("pointAccordService.listTopForSujet refuse la lecture", async () => {
    const { pointAccordService, sujetDebat, now } = await setup();
    const result = await pointAccordService.listTopForSujet({ sujetId: sujetDebat.id, requestingUserId: "member1", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("projectService.getProject refuse la lecture", async () => {
    const { projectService, project, now } = await setup();
    const result = await projectService.getProject({ projectId: project.id, requestingUserId: "member1", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("realisationService.listTaches refuse la lecture (service corrigé dans cette itération)", async () => {
    const { realisationService, sujetValide, now } = await setup();
    const result = await realisationService.listTaches({ sujetId: sujetValide.id, requestingUserId: "member1", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("voteFinalService.castVote refuse le vote (service corrigé dans cette itération)", async () => {
    const { voteFinalService, sujetVoteFinal, now } = await setup();
    const result = await voteFinalService.castVote({ sujetId: sujetVoteFinal.id, requestingUserId: "member1", valeur: "POUR", now });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("à titre de contrôle : un membre non suspendu (admin1) passe bien partout où member1 est refusé", async () => {
    const { sujetService, problemeService, sujetDebat, now } = await setup();
    const read = await sujetService.getSujet({ sujetId: sujetDebat.id, requestingUserId: "admin1", now });
    expect(read.ok).toBe(true);
    const write = await problemeService.createProbleme({ sujetId: sujetDebat.id, requestingUserId: "admin1", title: "Un problème", now });
    expect(write.ok).toBe(true);
  });
});
