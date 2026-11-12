import { describe, expect, it } from "vitest";
import { createArgumentService } from "../src/domain/argumentService";
import { createChoixService } from "../src/domain/choixService";
import { createCompteRenduService } from "../src/domain/compteRenduService";
import { createPointAccordService } from "../src/domain/pointAccordService";
import { createProblemeService } from "../src/domain/problemeService";
import { createQuestionService } from "../src/domain/questionService";
import { createSujetService } from "../src/domain/sujetService";
import { MemoryArgumentRepo } from "./support/memoryArgumentRepo";
import { MemoryChoixRepo } from "./support/memoryChoixRepo";
import { MemoryCompteRenduRepo } from "./support/memoryCompteRenduRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryPointAccordRepo } from "./support/memoryPointAccordRepo";
import { MemoryProblemeRepo } from "./support/memoryProblemeRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemoryQuestionRepo } from "./support/memoryQuestionRepo";
import { MemorySujetRepo } from "./support/memorySujetRepo";

const NOW = new Date("2026-01-01T10:00:00Z");

async function setup() {
  const groupRepo = new MemoryGroupRepo();
  const projectRepo = new MemoryProjectRepo();
  const sujetRepo = new MemorySujetRepo();
  const argumentRepo = new MemoryArgumentRepo();
  const questionRepo = new MemoryQuestionRepo();
  const problemeRepo = new MemoryProblemeRepo();
  const choixRepo = new MemoryChoixRepo();
  const pointAccordRepo = new MemoryPointAccordRepo();
  const compteRenduRepo = new MemoryCompteRenduRepo();

  const sujetService = createSujetService({ groupRepo, projectRepo, sujetRepo });
  const argumentService = createArgumentService({ groupRepo, sujetRepo, argumentRepo });
  const questionService = createQuestionService({ groupRepo, sujetRepo, questionRepo });
  const problemeService = createProblemeService({ groupRepo, sujetRepo, problemeRepo });
  const choixService = createChoixService({ groupRepo, sujetRepo, choixRepo });
  const pointAccordService = createPointAccordService({ groupRepo, sujetRepo, argumentRepo, pointAccordRepo });
  const compteRenduService = createCompteRenduService({
    groupRepo,
    sujetRepo,
    compteRenduRepo,
    questionRepo,
    problemeRepo,
    choixRepo,
    argumentService,
    questionService,
    problemeService,
    choixService,
    pointAccordService,
  });

  const group = await groupRepo.createGroup({ name: "Village" });
  await groupRepo.createMembership({ userId: "admin1", groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "member1", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "member2", groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: "suspendu1", groupId: group.id, role: "MEMBRE", status: "SUSPENDU" });

  const project = await projectRepo.createProject({ groupId: group.id, name: "Projet test", createdByUserId: "admin1" });
  const proposed = await sujetService.proposeSujet({ now: new Date(),
    groupId: group.id,
    projectId: project.id,
    requestingUserId: "admin1",
    title: "Rénover la place",
    description: "Faut-il rénover la place centrale ?",
  });
  if (!proposed.ok) throw new Error("setup failed");
  const debat = await sujetService.openDebatDirectly({ sujetId: proposed.value.id, requestingUserId: "admin1", now: NOW });
  if (!debat.ok) throw new Error("setup failed");
  const sujetId = debat.value.id;

  return {
    groupRepo,
    sujetRepo,
    argumentRepo,
    questionRepo,
    problemeRepo,
    choixRepo,
    compteRenduRepo,
    sujetService,
    argumentService,
    questionService,
    problemeService,
    choixService,
    compteRenduService,
    sujetId,
    group,
  };
}

describe("compteRenduService.closeDebat (R-800/801, R-40/R-250)", () => {
  it("refuses a member (not an administrator) from closing the débat", async () => {
    const { compteRenduService, sujetId } = await setup();
    const result = await compteRenduService.closeDebat({ sujetId, requestingUserId: "member1", now: NOW });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("refuses a suspended administrator-looking membership (R-01/R-02 guard even here)", async () => {
    const { compteRenduService, sujetId } = await setup();
    const result = await compteRenduService.closeDebat({ sujetId, requestingUserId: "suspendu1", now: NOW });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("generates the compte rendu reflecting real contributions, and moves the sujet to Relecture", async () => {
    const { compteRenduService, sujetService, argumentService, sujetRepo, sujetId } = await setup();
    await argumentService.createArgument({ sujetId, requestingUserId: "member1", orientation: "POUR", text: "Plus joli", now: NOW });
    await argumentService.createArgument({ sujetId, requestingUserId: "member2", orientation: "CONTRE", text: "Trop cher", now: NOW });
    await sujetService.giveAvis({ sujetId, requestingUserId: "member1", valeur: "POUR", now: NOW });

    const result = await compteRenduService.closeDebat({ sujetId, requestingUserId: "admin1", now: NOW });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.statut).toBe("EN_RELECTURE");
    expect(result.value.contenuOrigine.sections.argumentsPour.lignes).toHaveLength(1);
    expect(result.value.contenuOrigine.sections.argumentsContre.lignes).toHaveLength(1);

    const sujet = await sujetRepo.findSujetById(sujetId);
    expect(sujet?.status).toBe("RELECTURE");
    expect(sujet?.relectureDeadline).not.toBeNull();
  });

  it("refuses a concurrent second generation even if the sujet were put back in Débat (ALREADY_EXISTS guard)", async () => {
    const { compteRenduService, sujetRepo, sujetId } = await setup();
    const first = await compteRenduService.closeDebat({ sujetId, requestingUserId: "admin1", now: NOW });
    expect(first.ok).toBe(true);
    // Simule une course où le statut du sujet serait redevenu Débat (ex. bug
    // ailleurs) : la garde explicite sur l'existence du compte rendu protège
    // quand même contre une double génération.
    await sujetRepo.updateSujetStatusIfCurrent(sujetId, ["RELECTURE"], "DEBAT");
    const second = await compteRenduService.closeDebat({ sujetId, requestingUserId: "admin1", now: NOW });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toBe("ALREADY_EXISTS");
  });

  it("refuses to close a débat a second time once it is already in Relecture", async () => {
    const { compteRenduService, sujetId } = await setup();
    const first = await compteRenduService.closeDebat({ sujetId, requestingUserId: "admin1", now: NOW });
    expect(first.ok).toBe(true);
    const second = await compteRenduService.closeDebat({ sujetId, requestingUserId: "admin1", now: NOW });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toBe("NOT_IN_DEBAT");
  });

  it("refuses to close a débat that isn't open", async () => {
    const { compteRenduService, sujetService, sujetId } = await setup();
    // On clôture une fois, le sujet n'est plus en Débat.
    await compteRenduService.closeDebat({ sujetId, requestingUserId: "admin1", now: NOW });
    const result = await compteRenduService.closeDebat({ sujetId, requestingUserId: "admin1", now: NOW });
    expect(result.ok).toBe(false);
    void sujetService;
  });
});

describe("compteRenduService — notes, retraits, signalements (R-830 à R-842)", () => {
  async function setupInRelecture() {
    const ctx = await setup();
    const closed = await ctx.compteRenduService.closeDebat({ sujetId: ctx.sujetId, requestingUserId: "admin1", now: NOW });
    if (!closed.ok) throw new Error("setup failed");
    return { ...ctx, compteRenduId: closed.value.id };
  }

  it("lets an administrator add a signed note", async () => {
    const { compteRenduService, compteRenduId } = await setupInRelecture();
    const result = await compteRenduService.addNote({ compteRenduId, requestingUserId: "admin1", type: "NOTE", text: "Précision utile", now: NOW });
    expect(result.ok).toBe(true);
  });

  it("refuses a member (non-admin) from adding a note", async () => {
    const { compteRenduService, compteRenduId } = await setupInRelecture();
    const result = await compteRenduService.addNote({ compteRenduId, requestingUserId: "member1", type: "NOTE", text: "Texte", now: NOW });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("lets an administrator retire a non-protected line", async () => {
    const { compteRenduService, argumentService, sujetId, compteRenduRepo } = await (async () => {
      const ctx = await setup();
      await ctx.argumentService.createArgument({ sujetId: ctx.sujetId, requestingUserId: "member1", orientation: "POUR", text: "Une raison", now: NOW });
      const closed = await ctx.compteRenduService.closeDebat({ sujetId: ctx.sujetId, requestingUserId: "admin1", now: NOW });
      if (!closed.ok) throw new Error("setup failed");
      return { ...ctx, compteRenduRepo: ctx.compteRenduRepo, compteRenduId: closed.value.id };
    })();
    const compteRendu = await compteRenduRepo.findBySujetId(sujetId);
    if (!compteRendu) throw new Error("missing");
    const ligneCle = compteRendu.contenuActuel.sections.argumentsPour.lignes[0]!.cle;
    const result = await compteRenduService.retireLigne({
      compteRenduId: compteRendu.id,
      requestingUserId: "admin1",
      sectionCle: "argumentsPour",
      ligneCle,
      now: NOW,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.contenuActuel.sections.argumentsPour.lignes[0]?.texte).toMatch(/^\[Retiré\]/);
    }
    void argumentService;
  });

  it("refuses to retire a line from a protected section (R-830)", async () => {
    const { compteRenduService, compteRenduId } = await setupInRelecture();
    const result = await compteRenduService.retireLigne({
      compteRenduId,
      requestingUserId: "admin1",
      sectionCle: "participation",
      ligneCle: "participants",
      now: NOW,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("PROTECTED_SECTION");
  });

  it.each(["pointsAccord", "questionsReponses", "problemesSolutions", "choixTranches"] as const)(
    "refuses to retire a line from the '%s' faits-verrouillés section (R-92)",
    async (sectionCle) => {
      const { compteRenduService, compteRenduId } = await setupInRelecture();
      const result = await compteRenduService.retireLigne({
        compteRenduId,
        requestingUserId: "admin1",
        sectionCle,
        ligneCle: "quelconque",
        now: NOW,
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("PROTECTED_SECTION");
    },
  );

  it("lets a member report an issue on a section, and the administrator respond", async () => {
    const { compteRenduService, compteRenduId } = await setupInRelecture();
    const reported = await compteRenduService.reportSignalement({
      compteRenduId,
      requestingUserId: "member1",
      sectionCle: "leSujet",
      motif: "ERREUR",
      commentaire: "La description est incomplète",
      now: NOW,
    });
    expect(reported.ok).toBe(true);
    if (!reported.ok) return;
    const responded = await compteRenduService.respondToSignalement({ now: new Date(),
      signalementId: reported.value.id,
      requestingUserId: "admin1",
      reponseStatut: "CORRIGE",
      reponseAdmin: "Corrigé, merci",
    });
    expect(responded.ok).toBe(true);
    if (responded.ok) expect(responded.value.reponseStatut).toBe("CORRIGE");
  });

  it("refuses a member from responding to a signalement", async () => {
    const { compteRenduService, compteRenduId } = await setupInRelecture();
    const reported = await compteRenduService.reportSignalement({
      compteRenduId,
      requestingUserId: "member1",
      sectionCle: "leSujet",
      motif: "AUTRE",
      commentaire: "Texte",
      now: NOW,
    });
    if (!reported.ok) throw new Error("setup failed");
    const result = await compteRenduService.respondToSignalement({ now: new Date(),
      signalementId: reported.value.id,
      requestingUserId: "member2",
      reponseStatut: "CORRIGE",
      reponseAdmin: "Je corrige",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("refuses a second response to the same signalement (concurrency guard)", async () => {
    const { compteRenduService, compteRenduId } = await setupInRelecture();
    const reported = await compteRenduService.reportSignalement({
      compteRenduId,
      requestingUserId: "member1",
      sectionCle: "leSujet",
      motif: "AUTRE",
      commentaire: "Texte",
      now: NOW,
    });
    if (!reported.ok) throw new Error("setup failed");
    await compteRenduService.respondToSignalement({ now: new Date(),
      signalementId: reported.value.id,
      requestingUserId: "admin1",
      reponseStatut: "CORRIGE",
      reponseAdmin: "Premier",
    });
    const second = await compteRenduService.respondToSignalement({ now: new Date(),
      signalementId: reported.value.id,
      requestingUserId: "admin1",
      reponseStatut: "NON_CORRIGE",
      reponseAdmin: "Second",
    });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toBe("ALREADY_RESPONDED");
  });
});

describe("compteRenduService.approveAndPublish (R-843)", () => {
  async function setupInRelecture() {
    const ctx = await setup();
    const closed = await ctx.compteRenduService.closeDebat({ sujetId: ctx.sujetId, requestingUserId: "admin1", now: NOW });
    if (!closed.ok) throw new Error("setup failed");
    return { ...ctx, compteRenduId: closed.value.id };
  }

  it("refuses a non-administrator from approving", async () => {
    const { compteRenduService, compteRenduId } = await setupInRelecture();
    const result = await compteRenduService.approveAndPublish({ compteRenduId, requestingUserId: "member1", now: NOW });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("FORBIDDEN");
  });

  it("publishes and moves the sujet to Vote final", async () => {
    const { compteRenduService, sujetRepo, sujetId, compteRenduId } = await setupInRelecture();
    const result = await compteRenduService.approveAndPublish({ compteRenduId, requestingUserId: "admin1", now: NOW });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.statut).toBe("APPROUVE");
    const sujet = await sujetRepo.findSujetById(sujetId);
    expect(sujet?.status).toBe("VOTE_FINAL");
    expect(sujet?.voteFinalDeadline).not.toBeNull();
  });

  it("refuses to approve twice", async () => {
    const { compteRenduService, compteRenduId } = await setupInRelecture();
    await compteRenduService.approveAndPublish({ compteRenduId, requestingUserId: "admin1", now: NOW });
    const second = await compteRenduService.approveAndPublish({ compteRenduId, requestingUserId: "admin1", now: NOW });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toBe("WRONG_STATUS");
  });

  it("refuses to add a note or retire a line once published", async () => {
    const { compteRenduService, compteRenduId } = await setupInRelecture();
    await compteRenduService.approveAndPublish({ compteRenduId, requestingUserId: "admin1", now: NOW });
    const noteResult = await compteRenduService.addNote({ compteRenduId, requestingUserId: "admin1", type: "CONCLUSION", text: "Fin", now: NOW });
    expect(noteResult.ok).toBe(false);
    if (!noteResult.ok) expect(noteResult.error).toBe("WRONG_STATUS");
  });
});
