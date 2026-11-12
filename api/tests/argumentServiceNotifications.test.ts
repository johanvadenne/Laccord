import { describe, expect, it } from "vitest";
import { createArgumentService } from "../src/domain/argumentService";
import { createNotificationService } from "../src/domain/notificationService";
import { createSujetService } from "../src/domain/sujetService";
import { MemoryArgumentRepo } from "./support/memoryArgumentRepo";
import { MemoryAuthRepo } from "./support/memoryAuthRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryNotificationMail } from "./support/memoryNotificationMail";
import { MemoryNotificationRepo } from "./support/memoryNotificationRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemoryRealtime } from "./support/memoryRealtime";
import { MemorySujetRepo } from "./support/memorySujetRepo";

async function setup() {
  const groupRepo = new MemoryGroupRepo();
  const projectRepo = new MemoryProjectRepo();
  const sujetRepo = new MemorySujetRepo();
  const argumentRepo = new MemoryArgumentRepo();
  const authRepo = new MemoryAuthRepo();
  const notificationRepo = new MemoryNotificationRepo();
  const mail = new MemoryNotificationMail();
  const realtime = new MemoryRealtime();
  const notificationService = createNotificationService({
    groupRepo,
    notificationRepo,
    authRepo,
    mail,
    realtime,
    webBaseUrl: "http://localhost:3000",
  });
  const sujetService = createSujetService({ groupRepo, projectRepo, sujetRepo });
  const service = createArgumentService({ groupRepo, sujetRepo, argumentRepo, notificationService, realtime });

  const group = await groupRepo.createGroup({ name: "Village" });
  const admin = await authRepo.createUser({ email: "admin@example.com", name: "Admin" });
  const authorUser = await authRepo.createUser({ email: "a@example.com", name: "Alice" });
  const replierUser = await authRepo.createUser({ email: "b@example.com", name: "Bruno" });
  const bystanderUser = await authRepo.createUser({ email: "c@example.com", name: "Chloé" });
  await groupRepo.createMembership({ userId: admin.id, groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: authorUser.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: replierUser.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: bystanderUser.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });

  const project = await projectRepo.createProject({ groupId: group.id, name: "Projet test", createdByUserId: admin.id });
  const proposed = await sujetService.proposeSujet({
    now: new Date(),
    groupId: group.id,
    projectId: project.id,
    requestingUserId: admin.id,
    title: "Fermeture du parc",
    description: "Description",
  });
  if (!proposed.ok) throw new Error("setup failed");
  const now = new Date("2026-01-01T10:00:00Z");
  const debat = await sujetService.openDebatDirectly({ sujetId: proposed.value.id, requestingUserId: admin.id, now });
  if (!debat.ok) throw new Error("setup failed");

  return {
    groupRepo,
    sujetRepo,
    argumentRepo,
    notificationRepo,
    mail,
    realtime,
    service,
    sujetId: debat.value.id,
    groupId: group.id,
    adminId: admin.id,
    authorId: authorUser.id,
    replierId: replierUser.id,
    bystanderId: bystanderUser.id,
    now,
  };
}

describe("argumentService — notification de réponse (R-1614/R-1620)", () => {
  it("notifie l'auteur de l'argument quand un autre membre répond, jamais pour sa propre réponse", async () => {
    const { service, sujetId, authorId, replierId, notificationRepo, now } = await setup();

    const created = await service.createArgument({ sujetId, requestingUserId: authorId, orientation: "POUR", text: "Ça protège les abeilles", now });
    if (!created.ok) throw new Error("setup failed");

    await service.replyToArgument({ argumentId: created.value.id, requestingUserId: replierId, text: "Pas convaincu", now });

    expect(await notificationRepo.listForUser(authorId)).toHaveLength(1);
    expect(await notificationRepo.listForUser(replierId)).toHaveLength(0);

    // L'auteur répond lui-même à sa propre contribution (cas limite) : jamais de notification à lui-même.
    const second = await service.createArgument({ sujetId, requestingUserId: authorId, orientation: "CONTRE", text: "Autre argument", now });
    if (!second.ok) throw new Error("setup failed");
    await service.replyToArgument({ argumentId: second.value.id, requestingUserId: authorId, text: "Je réponds à mon propre argument", now });
    expect(await notificationRepo.listForUser(authorId)).toHaveLength(1); // toujours 1, pas 2
  });

  it("publie un événement SSE « contribution » vers les autres membres actifs, jamais vers l'auteur", async () => {
    const { service, sujetId, authorId, bystanderId, realtime, now } = await setup();
    await service.createArgument({ sujetId, requestingUserId: authorId, orientation: "POUR", text: "Un argument", now });

    const contributionEvents = realtime.published.filter((e) => e.kind === "contribution");
    expect(contributionEvents).toHaveLength(1);
    const targets = contributionEvents[0]!.targetUserIds;
    expect(targets).toContain(bystanderId);
    expect(targets).not.toContain(authorId);
  });
});
