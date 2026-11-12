import { describe, expect, it } from "vitest";
import { createNotificationService } from "../src/domain/notificationService";
import { createRealisationService } from "../src/domain/realisationService";
import { MemoryAuthRepo } from "./support/memoryAuthRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryNotificationMail } from "./support/memoryNotificationMail";
import { MemoryNotificationRepo } from "./support/memoryNotificationRepo";
import { MemoryRealisationRepo } from "./support/memoryRealisationRepo";
import { MemoryRealtime } from "./support/memoryRealtime";
import { MemorySujetRepo } from "./support/memorySujetRepo";

const NOW = new Date("2026-01-01T10:00:00Z");

async function setup() {
  const groupRepo = new MemoryGroupRepo();
  const sujetRepo = new MemorySujetRepo();
  const realisationRepo = new MemoryRealisationRepo();
  const authRepo = new MemoryAuthRepo();
  const notificationRepo = new MemoryNotificationRepo();
  const mail = new MemoryNotificationMail();
  const realtime = new MemoryRealtime();
  const notificationService = createNotificationService({ groupRepo, notificationRepo, authRepo, mail, realtime, webBaseUrl: "http://localhost:3000" });
  const service = createRealisationService({ groupRepo, sujetRepo, realisationRepo, notificationService });

  const group = await groupRepo.createGroup({ name: "Village" });
  const admin = await authRepo.createUser({ email: "admin@example.com", name: "Admin" });
  const resp = await authRepo.createUser({ email: "resp@example.com", name: "Responsable" });
  const helper = await authRepo.createUser({ email: "helper@example.com", name: "Aide" });
  await groupRepo.createMembership({ userId: admin.id, groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  await groupRepo.createMembership({ userId: resp.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: helper.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });

  const sujet = await sujetRepo.createSujet({
    projectId: "proj1",
    groupId: group.id,
    title: "Installer une aire de jeux",
    description: "Faut-il installer une aire de jeux ?",
    authorUserId: admin.id,
    status: "VALIDE",
  });

  return { service, notificationRepo, mail, adminId: admin.id, respId: resp.id, helperId: helper.id, sujet };
}

describe("realisationService — notifications (§4.2)", () => {
  it('"Désignation comme responsable" notifie le membre désigné, important, e-mail', async () => {
    const { service, notificationRepo, mail, adminId, respId, sujet } = await setup();
    const result = await service.designateResponsable({ sujetId: sujet.id, requestingUserId: adminId, userId: respId, now: NOW });
    expect(result.ok).toBe(true);

    const notifications = await notificationRepo.listForUser(respId);
    expect(notifications).toHaveLength(1);
    expect(notifications[0]!.important).toBe(true);
    expect(mail.sent).toHaveLength(1);
  });

  it('"Je peux aider" notifie le(s) responsable(s) de la tâche, sans e-mail par défaut (pas important)', async () => {
    const { service, notificationRepo, mail, adminId, respId, helperId, sujet } = await setup();
    const designated = await service.designateResponsable({ sujetId: sujet.id, requestingUserId: adminId, userId: respId, now: NOW });
    if (!designated.ok) throw new Error("setup failed");
    await service.respondToResponsable({ responsableId: designated.value.id, requestingUserId: respId, accept: true, now: NOW });

    const tache = await service.createTache({ sujetId: sujet.id, requestingUserId: respId, titre: "Monter les barrières", type: "SIMPLE", now: NOW });
    if (!tache.ok) throw new Error("setup failed");

    mail.sent.length = 0; // ignore l'e-mail de désignation ci-dessus
    const aide = await service.proposerAide({ tacheId: tache.value.id, requestingUserId: helperId, now: NOW });
    expect(aide.ok).toBe(true);

    const notifications = (await notificationRepo.listForUser(respId)).filter((n) => n.type === "AIDE_PROPOSEE");
    expect(notifications).toHaveLength(1);
    expect(notifications[0]!.important).toBe(false);
    expect(mail.sent).toHaveLength(0); // IMPORTANTES par défaut, et cette notification n'est pas importante
  });
});
