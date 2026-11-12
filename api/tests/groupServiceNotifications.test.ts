import { describe, expect, it } from "vitest";
import { createGroupService } from "../src/domain/groupService";
import { createNotificationService } from "../src/domain/notificationService";
import { MemoryAuthRepo } from "./support/memoryAuthRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryNotificationMail } from "./support/memoryNotificationMail";
import { MemoryNotificationRepo } from "./support/memoryNotificationRepo";
import { MemoryRealtime } from "./support/memoryRealtime";

async function buildService() {
  const repo = new MemoryGroupRepo();
  const authRepo = new MemoryAuthRepo();
  const notificationRepo = new MemoryNotificationRepo();
  const mail = new MemoryNotificationMail();
  const realtime = new MemoryRealtime();
  const notificationService = createNotificationService({ groupRepo: repo, notificationRepo, authRepo, mail, realtime, webBaseUrl: "http://localhost:3000" });
  const service = createGroupService({ repo, notificationService });

  const admin = await authRepo.createUser({ email: "admin@example.com", name: "Admin" });
  const applicant = await authRepo.createUser({ email: "applicant@example.com", name: "Candidat" });
  return { repo, service, notificationRepo, mail, adminId: admin.id, applicantId: applicant.id };
}

describe("groupService — notifications (§4.4)", () => {
  it('"Nouvelle demande d\'adhésion" notifie les administrateurs, jamais le candidat lui-même', async () => {
    const { service, notificationRepo, adminId, applicantId } = await buildService();
    const created = await service.createGroup({ userId: adminId, name: "Village du Lac" });
    if (!created.ok) throw new Error("setup failed");
    const invitation = await service.createInvitation({ groupId: created.value.group.id, requestingUserId: adminId, now: new Date() });
    if (!invitation.ok) throw new Error("setup failed");

    const joined = await service.joinViaInvitation({ token: invitation.value.token, userId: applicantId, now: new Date() });
    expect(joined.ok).toBe(true);

    const adminNotifications = await notificationRepo.listForUser(adminId);
    expect(adminNotifications).toHaveLength(1);
    // Le lien doit mener à une page qui existe côté web : celle des demandes d'adhésion.
    expect(adminNotifications[0]?.lienUrl).toBe(`/groupes/${created.value.group.id}/membres`);
    expect(await notificationRepo.listForUser(applicantId)).toHaveLength(0);
  });

  it('"Adhésion acceptée" notifie le demandeur, important, e-mail, jamais l\'administrateur qui valide', async () => {
    const { service, notificationRepo, mail, adminId, applicantId } = await buildService();
    const created = await service.createGroup({ userId: adminId, name: "Village du Lac" });
    if (!created.ok) throw new Error("setup failed");
    const invitation = await service.createInvitation({ groupId: created.value.group.id, requestingUserId: adminId, now: new Date() });
    if (!invitation.ok) throw new Error("setup failed");
    const joined = await service.joinViaInvitation({ token: invitation.value.token, userId: applicantId, now: new Date() });
    if (!joined.ok) throw new Error("setup failed");

    mail.sent.length = 0; // ignore l'e-mail "nouvelle demande" envoyé à l'administrateur
    const validated = await service.validateMembership({
      groupId: created.value.group.id,
      membershipId: joined.value.id,
      requestingUserId: adminId,
      now: new Date(),
    });
    expect(validated.ok).toBe(true);

    const notifications = (await notificationRepo.listForUser(applicantId)).filter((n) => n.type === "ADHESION_DECISION");
    expect(notifications).toHaveLength(1);
    expect(notifications[0]!.important).toBe(true);
    expect(notifications[0]!.titre).toContain("acceptée");
    expect(mail.sent).toHaveLength(1);
    expect(await notificationRepo.listForUser(adminId)).toHaveLength(1); // seulement la notif "nouvelle demande", pas de notif pour sa propre validation
  });
});
