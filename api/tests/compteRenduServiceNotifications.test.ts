import { describe, expect, it } from "vitest";
import { createArgumentService } from "../src/domain/argumentService";
import { createChoixService } from "../src/domain/choixService";
import { createCompteRenduService } from "../src/domain/compteRenduService";
import { createNotificationService } from "../src/domain/notificationService";
import { createPointAccordService } from "../src/domain/pointAccordService";
import { createProblemeService } from "../src/domain/problemeService";
import { createQuestionService } from "../src/domain/questionService";
import { createSujetService } from "../src/domain/sujetService";
import { MemoryArgumentRepo } from "./support/memoryArgumentRepo";
import { MemoryAuthRepo } from "./support/memoryAuthRepo";
import { MemoryChoixRepo } from "./support/memoryChoixRepo";
import { MemoryCompteRenduRepo } from "./support/memoryCompteRenduRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryNotificationMail } from "./support/memoryNotificationMail";
import { MemoryNotificationRepo } from "./support/memoryNotificationRepo";
import { MemoryPointAccordRepo } from "./support/memoryPointAccordRepo";
import { MemoryProblemeRepo } from "./support/memoryProblemeRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemoryQuestionRepo } from "./support/memoryQuestionRepo";
import { MemoryRealtime } from "./support/memoryRealtime";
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
  const authRepo = new MemoryAuthRepo();
  const notificationRepo = new MemoryNotificationRepo();
  const mail = new MemoryNotificationMail();
  const realtime = new MemoryRealtime();

  const notificationService = createNotificationService({ groupRepo, notificationRepo, authRepo, mail, realtime, webBaseUrl: "http://localhost:3000" });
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
    notificationService,
  });

  const group = await groupRepo.createGroup({ name: "Village" });
  const admin = await authRepo.createUser({ email: "admin@example.com", name: "Admin" });
  const member1 = await authRepo.createUser({ email: "m1@example.com", name: "Membre 1" });
  const member2 = await authRepo.createUser({ email: "m2@example.com", name: "Membre 2" });
  await groupRepo.createMembership({ userId: admin.id, groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: member1.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: member2.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });

  const project = await projectRepo.createProject({ groupId: group.id, name: "Projet test", createdByUserId: admin.id });
  const proposed = await sujetService.proposeSujet({
    now: new Date(),
    groupId: group.id,
    projectId: project.id,
    requestingUserId: admin.id,
    title: "Rénover la place",
    description: "Faut-il rénover la place centrale ?",
  });
  if (!proposed.ok) throw new Error("setup failed");
  const debat = await sujetService.openDebatDirectly({ sujetId: proposed.value.id, requestingUserId: admin.id, now: NOW });
  if (!debat.ok) throw new Error("setup failed");

  return { compteRenduService, notificationRepo, mail, adminId: admin.id, member1Id: member1.id, member2Id: member2.id, sujetId: debat.value.id };
}

describe("compteRenduService — notifications (§4.1)", () => {
  it('"Compte rendu à relire" notifie les membres actifs (important, e-mail), jamais l\'administrateur qui clôture (R-1614)', async () => {
    const { compteRenduService, notificationRepo, mail, adminId, member1Id, member2Id, sujetId } = await setup();
    const closed = await compteRenduService.closeDebat({ sujetId, requestingUserId: adminId, now: NOW });
    expect(closed.ok).toBe(true);

    expect(await notificationRepo.listForUser(member1Id)).toHaveLength(1);
    expect(await notificationRepo.listForUser(member2Id)).toHaveLength(1);
    expect(await notificationRepo.listForUser(adminId)).toHaveLength(0);
    expect(mail.sent).toHaveLength(2); // préférence par défaut IMPORTANTES + important=true
  });

  it('"Vote final ouvert" notifie les membres actifs quand l\'administrateur approuve et publie', async () => {
    const { compteRenduService, notificationRepo, adminId, member1Id, sujetId } = await setup();
    const closed = await compteRenduService.closeDebat({ sujetId, requestingUserId: adminId, now: NOW });
    if (!closed.ok) throw new Error("setup failed");

    const approved = await compteRenduService.approveAndPublish({ compteRenduId: closed.value.id, requestingUserId: adminId, now: NOW });
    expect(approved.ok).toBe(true);

    const notifications = await notificationRepo.listForUser(member1Id);
    expect(notifications.some((n) => n.type === "VOTE_FINAL_OUVERT")).toBe(true);
    const voteFinalOuvert = notifications.find((n) => n.type === "VOTE_FINAL_OUVERT")!;
    expect(voteFinalOuvert.titre.toLowerCase()).not.toMatch(/abstention|a voté|votant|majorité|voix/);
  });
});
