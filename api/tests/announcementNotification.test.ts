import { beforeEach, describe, expect, it } from "vitest";
import { createNotificationService, type NotificationService } from "../src/domain/notificationService";
import { renderTitre } from "../src/domain/notificationLifecycle";
import { MemoryAuthRepo } from "./support/memoryAuthRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryNotificationMail } from "./support/memoryNotificationMail";
import { MemoryNotificationRepo } from "./support/memoryNotificationRepo";
import { MemoryRealtime } from "./support/memoryRealtime";

const NOW = new Date("2026-10-18T10:00:00Z");

describe("notification ANNONCE_PUBLIEE : titres et forcage e-mail de l'Urgent (R-1021)", () => {
  let notificationRepo: MemoryNotificationRepo;
  let mail: MemoryNotificationMail;
  let service: NotificationService;
  let groupId: string;
  let authRepo: MemoryAuthRepo;
  let groupRepo: MemoryGroupRepo;
  let adminId: string;
  let memberId: string;

  beforeEach(async () => {
    groupRepo = new MemoryGroupRepo();
    notificationRepo = new MemoryNotificationRepo();
    authRepo = new MemoryAuthRepo();
    mail = new MemoryNotificationMail();
    service = createNotificationService({
      groupRepo,
      notificationRepo,
      authRepo,
      mail,
      realtime: new MemoryRealtime(),
      webBaseUrl: "http://localhost:3000",
    });
    groupId = (await groupRepo.createGroup({ name: "Village" })).id;
    adminId = (await authRepo.createUser({ email: "admin@example.test", name: "Admin" })).id;
    memberId = (await authRepo.createUser({ email: "membre@example.test", name: "Membre" })).id;
  });

  async function emitAnnouncement(over: { niveau: "INFORMATION" | "IMPORTANT" | "URGENT"; forceEmail?: boolean; titre?: string }) {
    await service.emit({
      type: "ANNONCE_PUBLIEE",
      actorUserId: adminId,
      recipientUserIds: [memberId],
      groupId,
      lienUrl: "/groupes/g/annonces/a",
      important: over.niveau !== "INFORMATION",
      forceEmail: over.forceEmail,
      groupable: false,
      context: { annonceTitre: over.titre ?? "Coupure d'eau", annonceNiveau: over.niveau },
      now: NOW,
    });
  }

  it("le niveau est annonce en premier dans le titre", () => {
    expect(renderTitre("ANNONCE_PUBLIEE", null, { annonceTitre: "Coupure", annonceNiveau: "URGENT" })).toBe("Annonce urgente : Coupure");
    expect(renderTitre("ANNONCE_PUBLIEE", null, { annonceTitre: "Reunion", annonceNiveau: "IMPORTANT" })).toBe("Annonce importante : Reunion");
    expect(renderTitre("ANNONCE_PUBLIEE", null, { annonceTitre: "Marche", annonceNiveau: "INFORMATION" })).toBe("Annonce : Marche");
  });

  it("Information : notification du centre, aucun e-mail avec la preference par defaut (importantes)", async () => {
    await emitAnnouncement({ niveau: "INFORMATION" });
    const [n] = await notificationRepo.listForUser(memberId);
    expect(n).toMatchObject({ type: "ANNONCE_PUBLIEE", important: false });
    expect(mail.sent).toHaveLength(0);
  });

  it("Information : e-mail si le membre a choisi « toutes »", async () => {
    await notificationRepo.upsertPreference(memberId, "TOUTES", NOW);
    await emitAnnouncement({ niveau: "INFORMATION" });
    expect(mail.sent).toHaveLength(1);
  });

  it("Important : notification importante, e-mail avec la preference par defaut", async () => {
    await emitAnnouncement({ niveau: "IMPORTANT" });
    const [n] = await notificationRepo.listForUser(memberId);
    expect(n!.important).toBe(true);
    expect(mail.sent).toHaveLength(1);
  });

  it("Important : pas d'e-mail si le membre a choisi « aucune » (pas de forcage)", async () => {
    await notificationRepo.upsertPreference(memberId, "AUCUNE", NOW);
    await emitAnnouncement({ niveau: "IMPORTANT" });
    expect(mail.sent).toHaveLength(0);
  });

  it("Urgent force : e-mail envoye meme avec la preference generale « aucune »", async () => {
    await notificationRepo.upsertPreference(memberId, "AUCUNE", NOW);
    await emitAnnouncement({ niveau: "URGENT", forceEmail: true });
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]!.to).toBe("membre@example.test");
    expect(mail.sent[0]!.subject).toBe("Annonce urgente : Coupure d'eau");
  });

  it("Urgent force : e-mail envoye meme avec « aucune » pour ce groupe precis", async () => {
    await notificationRepo.upsertGroupPreference(memberId, groupId, "AUCUNE", NOW);
    await emitAnnouncement({ niveau: "URGENT", forceEmail: true });
    expect(mail.sent).toHaveLength(1);
  });

  it("le forcage ne contourne jamais l'absence d'adresse e-mail (utilisateur inconnu) : notification creee, aucun e-mail", async () => {
    await service.emit({
      type: "ANNONCE_PUBLIEE",
      actorUserId: adminId,
      recipientUserIds: ["utilisateur-sans-compte"],
      groupId,
      lienUrl: "/x",
      important: true,
      forceEmail: true,
      groupable: false,
      context: { annonceTitre: "T", annonceNiveau: "URGENT" },
      now: NOW,
    });
    expect(mail.sent).toHaveLength(0);
    expect(await notificationRepo.listForUser("utilisateur-sans-compte")).toHaveLength(1);
  });

  it("adresse e-mail vide ou invalide : notification creee, AUCUN e-mail en file et emailEnvoyeAt reste vide (tous les types)", async () => {
    for (const [i, email] of ["", "   ", "pas-une-adresse", "@x", "a@"].entries()) {
      const user = await authRepo.createUser({ email: `tmp${i}@example.test`, name: "Sans adresse" });
      authRepo.users.find((u) => u.id === user.id)!.email = email;
      await notificationRepo.upsertPreference(user.id, "TOUTES", NOW);
      for (const type of ["ANNONCE_PUBLIEE", "VOTE_FINAL_OUVERT"] as const) {
        await service.emit({
          type,
          actorUserId: adminId,
          recipientUserIds: [user.id],
          groupId,
          lienUrl: "/x",
          important: true,
          forceEmail: true,
          groupable: false,
          context: { annonceTitre: "T", annonceNiveau: "URGENT", sujetTitle: "S" },
          now: NOW,
        });
      }
      const list = await notificationRepo.listForUser(user.id);
      expect(list, JSON.stringify(email)).toHaveLength(2);
      expect(list.every((n) => n.emailEnvoyeAt === null)).toBe(true);
    }
    expect(mail.sent).toHaveLength(0);
  });

  it("sans forcage, l'Urgent respecte la preference « aucune »", async () => {
    await notificationRepo.upsertPreference(memberId, "AUCUNE", NOW);
    await emitAnnouncement({ niveau: "URGENT", forceEmail: false });
    expect(mail.sent).toHaveLength(0);
  });

  it("l'acteur n'est jamais notifie (R-1614), meme force", async () => {
    await service.emit({
      type: "ANNONCE_PUBLIEE",
      actorUserId: adminId,
      recipientUserIds: [adminId],
      groupId,
      lienUrl: "/x",
      important: true,
      forceEmail: true,
      groupable: false,
      context: { annonceTitre: "T", annonceNiveau: "URGENT" },
      now: NOW,
    });
    expect(mail.sent).toHaveLength(0);
    expect(await notificationRepo.listForUser(adminId)).toHaveLength(0);
  });

  it("deux annonces dans l'heure ne sont jamais regroupees (chaque titre reste lisible)", async () => {
    await emitAnnouncement({ niveau: "INFORMATION", titre: "Marche deplace" });
    await emitAnnouncement({ niveau: "URGENT", forceEmail: true, titre: "Alerte orages" });
    const list = await notificationRepo.listForUser(memberId);
    expect(list.map((n) => n.titre).sort()).toEqual(["Annonce : Marche deplace", "Annonce urgente : Alerte orages"]);
  });

  it("le sujet de l'e-mail ne contient jamais de saut de ligne (injection d'en-tete)", async () => {
    await notificationRepo.upsertPreference(memberId, "TOUTES", NOW);
    await emitAnnouncement({ niveau: "INFORMATION", titre: "Ligne1\r\nBcc: x@evil.test\u{2028}fin" });
    expect(mail.sent[0]!.subject).not.toMatch(/[\r\n\u{2028}\u{2029}]/u);
    expect(mail.sent[0]!.subject).toContain("Ligne1");
  });

  it("le sujet de l'e-mail est echappe dans la version HTML", async () => {
    await notificationRepo.upsertPreference(memberId, "TOUTES", NOW);
    await emitAnnouncement({ niveau: "INFORMATION", titre: "<script>alert(1)</script>" });
    expect(mail.sent[0]!.html).not.toContain("<script>");
    expect(mail.sent[0]!.html).toContain("&lt;script&gt;");
  });
});
