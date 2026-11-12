import { describe, expect, it } from "vitest";
import { createArgumentService } from "../src/domain/argumentService";
import { createModerationService } from "../src/domain/moderationService";
import { createNotificationService } from "../src/domain/notificationService";
import { createSujetService } from "../src/domain/sujetService";
import type { Sanction } from "../src/domain/types";
import { MemoryArgumentRepo } from "./support/memoryArgumentRepo";
import { MemoryAuthRepo } from "./support/memoryAuthRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryModerationRepo } from "./support/memoryModerationRepo";
import { MemoryNotificationMail } from "./support/memoryNotificationMail";
import { MemoryNotificationRepo } from "./support/memoryNotificationRepo";
import { MemoryProjectRepo } from "./support/memoryProjectRepo";
import { MemoryRealtime } from "./support/memoryRealtime";
import { MemorySujetRepo } from "./support/memorySujetRepo";

async function setup() {
  const sanctions: Sanction[] = [];
  const groupRepo = new MemoryGroupRepo({ sanctions });
  const moderationRepo = new MemoryModerationRepo({ sanctions });
  const projectRepo = new MemoryProjectRepo();
  const sujetRepo = new MemorySujetRepo();
  const argumentRepo = new MemoryArgumentRepo();
  const authRepo = new MemoryAuthRepo();
  const notificationRepo = new MemoryNotificationRepo();
  const mail = new MemoryNotificationMail();
  const realtime = new MemoryRealtime();

  const notificationService = createNotificationService({ groupRepo, notificationRepo, authRepo, mail, realtime, webBaseUrl: "http://localhost:3000" });
  const sujetService = createSujetService({ groupRepo, projectRepo, sujetRepo });
  const argumentService = createArgumentService({ groupRepo, sujetRepo, argumentRepo });
  const moderationService = createModerationService({ groupRepo, sujetRepo, argumentRepo, moderationRepo, notificationService });

  const group = await groupRepo.createGroup({ name: "Village de Test" });
  const admin = await authRepo.createUser({ email: "admin@example.com", name: "Admin" });
  const member = await authRepo.createUser({ email: "m1@example.com", name: "Membre 1" });
  await groupRepo.createMembership({ userId: admin.id, groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: member.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });

  const project = await projectRepo.createProject({ groupId: group.id, name: "Projet test", createdByUserId: admin.id });
  const proposed = await sujetService.proposeSujet({
    now: new Date(),
    groupId: group.id,
    projectId: project.id,
    requestingUserId: admin.id,
    title: "Titre",
    description: "Description",
  });
  if (!proposed.ok) throw new Error("setup failed");
  const now = new Date("2026-01-01T10:00:00Z");
  const debat = await sujetService.openDebatDirectly({ sujetId: proposed.value.id, requestingUserId: admin.id, now });
  if (!debat.ok) throw new Error("setup failed");

  const argument = await argumentService.createArgument({
    sujetId: debat.value.id,
    requestingUserId: member.id,
    orientation: "POUR",
    text: "Ça protège les abeilles",
    now,
  });
  if (!argument.ok) throw new Error("setup failed");

  return { moderationService, notificationRepo, mail, adminId: admin.id, memberId: member.id, groupId: group.id, argumentId: argument.value.id, now };
}

describe("moderationService — notifications (§4.5)", () => {
  it('"Sanction appliquée" notifie le membre concerné, important, avec le motif, jamais l\'administrateur (R-1614)', async () => {
    const { moderationService, notificationRepo, mail, adminId, memberId, groupId, now } = await setup();

    const result = await moderationService.applySanction({
      groupId,
      targetUserId: memberId,
      niveau: "AVERTISSEMENT",
      motif: "Propos déplacés en réunion",
      requestingUserId: adminId,
      now,
    });
    expect(result.ok).toBe(true);

    const notifications = await notificationRepo.listForUser(memberId);
    expect(notifications).toHaveLength(1);
    expect(notifications[0]!.important).toBe(true);
    expect(notifications[0]!.titre).toContain("Propos déplacés en réunion");
    expect(await notificationRepo.listForUser(adminId)).toHaveLength(0);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]!.text).toContain("Propos déplacés en réunion");
  });

  it('"Contenu masqué" notifie l\'auteur du contenu avec le motif', async () => {
    const { moderationService, notificationRepo, mail, adminId, memberId, argumentId, now } = await setup();

    const signalement = await moderationService.reportContent({
      contentType: "ARGUMENT",
      contentId: argumentId,
      requestingUserId: adminId,
      motif: "HORS_SUJET",
      now,
    });
    if (!signalement.ok) throw new Error("setup failed");

    const treated = await moderationService.treatSignalement({
      signalementId: signalement.value.signalement.id,
      requestingUserId: adminId,
      action: "MASQUE",
      motif: "Hors sujet, voir la charte",
      now,
    });
    expect(treated.ok).toBe(true);

    const notifications = await notificationRepo.listForUser(memberId);
    expect(notifications.some((n) => n.type === "CONTENU_MASQUE")).toBe(true);
    const masque = notifications.find((n) => n.type === "CONTENU_MASQUE")!;
    expect(masque.titre).toContain("Hors sujet, voir la charte");
    expect(mail.sent.some((m) => m.text.includes("Hors sujet, voir la charte"))).toBe(true);
  });
});
