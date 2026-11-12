import { beforeEach, describe, expect, it } from "vitest";
import { createNotificationService, type NotificationService } from "../src/domain/notificationService";
import { MemoryAuthRepo } from "./support/memoryAuthRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryNotificationMail } from "./support/memoryNotificationMail";
import { MemoryNotificationRepo } from "./support/memoryNotificationRepo";
import { MemoryRealtime } from "./support/memoryRealtime";

describe("notificationService", () => {
  let groupRepo: MemoryGroupRepo;
  let notificationRepo: MemoryNotificationRepo;
  let authRepo: MemoryAuthRepo;
  let mail: MemoryNotificationMail;
  let realtime: MemoryRealtime;
  let service: NotificationService;

  let groupId: string;
  let authorId: string; // A : reçoit la notification
  let replierId: string; // B : déclenche l'action

  beforeEach(async () => {
    groupRepo = new MemoryGroupRepo();
    notificationRepo = new MemoryNotificationRepo();
    // Le vrai depot evalue « membre actif non suspendu » dans le UPDATE ; le double en memoire interroge le depot de groupes.
    notificationRepo.isActiveIn = async (userId, gid, at) => (await groupRepo.findMembership(userId, gid, at))?.status === "ACTIF";
    authRepo = new MemoryAuthRepo();
    mail = new MemoryNotificationMail();
    realtime = new MemoryRealtime();
    service = createNotificationService({ groupRepo, notificationRepo, authRepo, mail, realtime, webBaseUrl: "http://localhost:3000" });

    const group = await groupRepo.createGroup({ name: "Village de Test" });
    groupId = group.id;

    const author = await authRepo.createUser({ email: "a@example.com", name: "Alice" });
    authorId = author.id;
    await groupRepo.createMembership({ userId: authorId, groupId, role: "MEMBRE", status: "ACTIF" });

    const replier = await authRepo.createUser({ email: "b@example.com", name: "Bruno" });
    replierId = replier.id;
    await groupRepo.createMembership({ userId: replierId, groupId, role: "MEMBRE", status: "ACTIF" });
  });

  const now = () => new Date("2026-10-14T10:00:00Z");

  it("R-1614 : l'acteur ne reçoit jamais de notification pour sa propre action, même s'il figure dans les destinataires", async () => {
    await service.emit({
      type: "REPONSE_CONTRIBUTION",
      actorUserId: replierId,
      recipientUserIds: [authorId, replierId],
      groupId,
      sujetId: "sujet-1",
      lienUrl: "/sujets/sujet-1",
      important: true,
      context: { sujetTitle: "Fermeture du parc" },
      now: now(),
    });

    const forAuthor = await notificationRepo.listForUser(authorId);
    const forReplier = await notificationRepo.listForUser(replierId);
    expect(forAuthor).toHaveLength(1);
    expect(forReplier).toHaveLength(0);
  });

  it("construit un titre qui/quoi/où et déclenche un événement temps réel ciblé sur le seul destinataire", async () => {
    await service.emit({
      type: "REPONSE_CONTRIBUTION",
      actorUserId: replierId,
      recipientUserIds: [authorId],
      groupId,
      sujetId: "sujet-1",
      lienUrl: "/sujets/sujet-1",
      important: true,
      context: { sujetTitle: "Fermeture du parc" },
      now: now(),
    });

    const [notification] = await notificationRepo.listForUser(authorId);
    expect(notification!.titre).toBe("Bruno a répondu à votre contribution sur « Fermeture du parc ».");

    expect(realtime.published).toHaveLength(1);
    expect(realtime.published[0]).toMatchObject({
      kind: "notification",
      targetUserIds: [authorId],
      payload: { groupId, sujetId: "sujet-1", unreadCount: 1 },
    });
  });

  it("R-1622 : en mode anonyme, jamais le nom réel de l'acteur dans le titre", async () => {
    await service.emit({
      type: "REPONSE_CONTRIBUTION",
      actorUserId: replierId,
      actorAnonyme: true,
      recipientUserIds: [authorId],
      groupId,
      sujetId: "sujet-1",
      lienUrl: "/sujets/sujet-1",
      important: true,
      context: { sujetTitle: "Fermeture du parc" },
      now: now(),
    });

    const [notification] = await notificationRepo.listForUser(authorId);
    expect(notification!.titre).not.toContain("Bruno");
    expect(notification!.titre).toContain("Un membre");
  });

  it("R-1610/1611 : trois événements groupables dans l'heure font une seule ligne avec un compteur", async () => {
    const t0 = now();
    for (let i = 0; i < 3; i++) {
      await service.emit({
        type: "REPONSE_CONTRIBUTION",
        actorUserId: replierId,
        recipientUserIds: [authorId],
        groupId,
        sujetId: "sujet-1",
        lienUrl: "/sujets/sujet-1",
        important: true,
        context: { sujetTitle: "Fermeture du parc" },
        now: new Date(t0.getTime() + i * 10 * 60 * 1000), // +0, +10, +20 minutes
      });
    }

    const notifications = await notificationRepo.listForUser(authorId);
    expect(notifications).toHaveLength(1);
    expect(notifications[0]!.groupedCount).toBe(3);
    expect(notifications[0]!.titre).toContain("3 nouvelles réponses");
    expect(await notificationRepo.countUnreadForUser(authorId)).toBe(1);
  });

  it("Bug Majeur #1 (feedback itération 1) : lienUrl suit le regroupement, pas figé sur le premier événement", async () => {
    const t0 = now();
    await service.emit({
      type: "REPONSE_CONTRIBUTION",
      actorUserId: replierId,
      recipientUserIds: [authorId],
      groupId,
      sujetId: "sujet-1",
      lienUrl: "/sujets/sujet-1#argument-X",
      important: true,
      context: { sujetTitle: "Fermeture du parc" },
      now: t0,
    });
    // Deux réponses supplémentaires dans la fenêtre, mais concernant un
    // autre argument du même sujet (ex. B répond deux fois à un second
    // Argument Y publié après le premier) : la clé de regroupement reste
    // type + sujetId (R-1610/1611), donc ces deux événements rejoignent la
    // ligne existante — mais `lienUrl` doit suivre le plus récent (Y), pas
    // rester figé sur le tout premier (X).
    for (let i = 0; i < 2; i++) {
      await service.emit({
        type: "REPONSE_CONTRIBUTION",
        actorUserId: replierId,
        recipientUserIds: [authorId],
        groupId,
        sujetId: "sujet-1",
        lienUrl: "/sujets/sujet-1#argument-Y",
        important: true,
        context: { sujetTitle: "Fermeture du parc" },
        now: new Date(t0.getTime() + (i + 1) * 5 * 60 * 1000),
      });
    }

    const notifications = await notificationRepo.listForUser(authorId);
    expect(notifications).toHaveLength(1);
    expect(notifications[0]!.groupedCount).toBe(3);
    expect(notifications[0]!.lienUrl).toBe("/sujets/sujet-1#argument-Y");
  });

  it("R-1610/1611 : hors de la fenêtre d'une heure, une nouvelle ligne distincte est créée", async () => {
    const t0 = now();
    await service.emit({
      type: "REPONSE_CONTRIBUTION",
      actorUserId: replierId,
      recipientUserIds: [authorId],
      groupId,
      sujetId: "sujet-1",
      lienUrl: "/sujets/sujet-1",
      important: true,
      context: { sujetTitle: "Fermeture du parc" },
      now: t0,
    });
    await service.emit({
      type: "REPONSE_CONTRIBUTION",
      actorUserId: replierId,
      recipientUserIds: [authorId],
      groupId,
      sujetId: "sujet-1",
      lienUrl: "/sujets/sujet-1",
      important: true,
      context: { sujetTitle: "Fermeture du parc" },
      now: new Date(t0.getTime() + 61 * 60 * 1000),
    });

    const notifications = await notificationRepo.listForUser(authorId);
    expect(notifications).toHaveLength(2);
  });

  it("R-1610/1611 : une notification déjà lue n'est plus jamais regroupée", async () => {
    const t0 = now();
    await service.emit({
      type: "REPONSE_CONTRIBUTION",
      actorUserId: replierId,
      recipientUserIds: [authorId],
      groupId,
      sujetId: "sujet-1",
      lienUrl: "/sujets/sujet-1",
      important: true,
      context: { sujetTitle: "Fermeture du parc" },
      now: t0,
    });
    const [first] = await notificationRepo.listForUser(authorId);
    await service.markRead({ notificationId: first!.id, requestingUserId: authorId, now: t0 });

    await service.emit({
      type: "REPONSE_CONTRIBUTION",
      actorUserId: replierId,
      recipientUserIds: [authorId],
      groupId,
      sujetId: "sujet-1",
      lienUrl: "/sujets/sujet-1",
      important: true,
      context: { sujetTitle: "Fermeture du parc" },
      now: new Date(t0.getTime() + 1000),
    });

    const notifications = await notificationRepo.listForUser(authorId);
    expect(notifications).toHaveLength(2);
    expect(notifications.filter((n) => n.luAt === null)).toHaveLength(1);
  });

  describe("préférences e-mail (R-1613)", () => {
    it("par défaut (IMPORTANTES), un e-mail est envoyé pour une notification importante", async () => {
      await service.emit({
        type: "SANCTION_APPLIQUEE",
        actorUserId: null,
        recipientUserIds: [authorId],
        groupId,
        lienUrl: "/moderation",
        important: true,
        context: { groupName: "Village de Test", niveau: "AVERTISSEMENT", motif: "Test" },
        now: now(),
      });
      expect(mail.sent).toHaveLength(1);
      expect(mail.sent[0]!.to).toBe("a@example.com");
    });

    it("préférence générale AUCUNE : jamais d'e-mail, même important", async () => {
      await service.setGeneralPreference({ userId: authorId, canalEmail: "AUCUNE", now: now() });
      await service.emit({
        type: "SANCTION_APPLIQUEE",
        actorUserId: null,
        recipientUserIds: [authorId],
        groupId,
        lienUrl: "/moderation",
        important: true,
        context: { groupName: "Village de Test", niveau: "AVERTISSEMENT", motif: "Test" },
        now: now(),
      });
      expect(mail.sent).toHaveLength(0);
      // Le centre garde toujours l'événement, indépendamment de la préférence (R-1613).
      expect(await notificationRepo.countUnreadForUser(authorId)).toBe(1);
    });

    it("préférence par groupe AUCUNE prime sur une préférence générale TOUTES, pour ce groupe précis seulement", async () => {
      await service.setGeneralPreference({ userId: authorId, canalEmail: "TOUTES", now: now() });
      await service.setGroupPreference({ userId: authorId, groupId, mode: "AUCUNE", now: now() });

      await service.emit({
        type: "COMPTE_RENDU_A_RELIRE",
        actorUserId: null,
        recipientUserIds: [authorId],
        groupId,
        sujetId: "sujet-1",
        lienUrl: "/sujets/sujet-1/compte-rendu",
        important: true,
        context: { sujetTitle: "Fermeture du parc" },
        now: now(),
      });

      expect(mail.sent).toHaveLength(0);
      const [notification] = await notificationRepo.listForUser(authorId);
      expect(notification).toBeDefined(); // toujours présente dans le centre
    });

    it("préférence par groupe DEFAUT retombe sur la préférence générale", async () => {
      await service.setGeneralPreference({ userId: authorId, canalEmail: "TOUTES", now: now() });
      await service.emit({
        type: "AIDE_PROPOSEE",
        actorUserId: null,
        recipientUserIds: [authorId],
        groupId,
        lienUrl: "/taches/t1",
        important: false,
        context: { tacheTitre: "Monter les barrières" },
        now: now(),
      });
      expect(mail.sent).toHaveLength(1); // TOUTES envoie même une notification non importante
    });

    it("IMPORTANTES n'envoie pas d'e-mail pour une notification non importante", async () => {
      await service.emit({
        type: "AIDE_PROPOSEE",
        actorUserId: null,
        recipientUserIds: [authorId],
        groupId,
        lienUrl: "/taches/t1",
        important: false,
        context: { tacheTitre: "Monter les barrières" },
        now: now(),
      });
      expect(mail.sent).toHaveLength(0);
    });
  });

  describe("permissions (centre de notifications)", () => {
    it("un utilisateur ne peut pas marquer comme lue la notification d'un autre", async () => {
      await service.emit({
        type: "REPONSE_CONTRIBUTION",
        actorUserId: replierId,
        recipientUserIds: [authorId],
        groupId,
        sujetId: "sujet-1",
        lienUrl: "/sujets/sujet-1",
        important: true,
        context: { sujetTitle: "Fermeture du parc" },
        now: now(),
      });
      const [notification] = await notificationRepo.listForUser(authorId);
      const result = await service.markRead({ notificationId: notification!.id, requestingUserId: replierId, now: now() });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe("FORBIDDEN");
    });

    it("un membre suspendu dans ce groupe ne peut plus marquer ses notifications comme lues", async () => {
      await service.emit({
        type: "REPONSE_CONTRIBUTION",
        actorUserId: replierId,
        recipientUserIds: [authorId],
        groupId,
        sujetId: "sujet-1",
        lienUrl: "/sujets/sujet-1",
        important: true,
        context: { sujetTitle: "Fermeture du parc" },
        now: now(),
      });
      const [notification] = await notificationRepo.listForUser(authorId);
      await groupRepo.updateMembershipStatus(
        (await groupRepo.findMembership(authorId, groupId, now()))!.id,
        "SUSPENDU",
      );
      const result = await service.markRead({ notificationId: notification!.id, requestingUserId: authorId, now: now() });
      expect(result.ok).toBe(false);
    });

    it('"Tout lire" marque toutes les notifications non lues, et un second appel concurrent ne fait rien de plus', async () => {
      for (let i = 0; i < 3; i++) {
        await service.emit({
          type: "REPONSE_CONTRIBUTION",
          actorUserId: replierId,
          recipientUserIds: [authorId],
          groupId,
          sujetId: `sujet-${i}`,
          lienUrl: `/sujets/sujet-${i}`,
          important: true,
          context: { sujetTitle: `Sujet ${i}` },
          now: now(),
        });
      }
      const [first, second] = await Promise.all([
        service.markAllRead({ requestingUserId: authorId, now: now() }),
        service.markAllRead({ requestingUserId: authorId, now: now() }),
      ]);
      expect(first.ok && second.ok).toBe(true);
      const total = (first.ok ? first.value.count : 0) + (second.ok ? second.value.count : 0);
      expect(total).toBe(3); // jamais compté deux fois, même en cas d'appel concurrent
      expect(await notificationRepo.countUnreadForUser(authorId)).toBe(0);
    });

    it(
      'Bug Critique #1 (feedback itération 1) : "Tout lire" SANS groupId ne marque jamais lue une ' +
        "notification d'un groupe où l'appelant n'est plus membre actif, même s'il a aussi des " +
        "notifications non lues dans un autre groupe où il est toujours actif",
      async () => {
        // Reproduit exactement le scénario de l'évaluateur : un compte
        // suspendu dans un groupe, des notifications non lues dans PLUSIEURS
        // groupes, puis un appel réel à "tout lire" SANS groupId (le chemin
        // par défaut du bouton web quand aucun filtre de groupe n'est actif).
        const { group: groupB } = await groupRepo.createGroupWithAdminMembership({
          name: "Second Village",
          adminUserId: authorId,
        });

        // Notification non lue dans le groupe d'origine (`groupId`), où A va être suspendu.
        await service.emit({
          type: "REPONSE_CONTRIBUTION",
          actorUserId: replierId,
          recipientUserIds: [authorId],
          groupId,
          sujetId: "sujet-1",
          lienUrl: "/sujets/sujet-1",
          important: true,
          context: { sujetTitle: "Fermeture du parc" },
          now: now(),
        });
        // Notification non lue dans un second groupe où A reste membre actif.
        await service.emit({
          type: "SANCTION_APPLIQUEE",
          actorUserId: null,
          recipientUserIds: [authorId],
          groupId: groupB.id,
          lienUrl: "/moderation",
          important: true,
          context: { groupName: "Second Village", niveau: "AVERTISSEMENT", motif: "Test" },
          now: now(),
        });

        // A est suspendu dans le groupe d'origine seulement.
        await groupRepo.updateMembershipStatus(
          (await groupRepo.findMembership(authorId, groupId, now()))!.id,
          "SUSPENDU",
        );

        const result = await service.markAllRead({ requestingUserId: authorId, now: now() });

        expect(result.ok).toBe(true);
        if (!result.ok) return;
        // Seule la notification du groupe où A est toujours actif est marquée lue.
        expect(result.value.count).toBe(1);

        const notifications = await notificationRepo.listForUser(authorId);
        const inSuspendedGroup = notifications.find((n) => n.groupId === groupId)!;
        const inActiveGroup = notifications.find((n) => n.groupId === groupB.id)!;
        expect(inSuspendedGroup.luAt).toBeNull(); // toujours non lue : garde appliquée, pas de régression.
        expect(inActiveGroup.luAt).not.toBeNull();
      },
    );
  });

  describe("regroupement par jour (centre de notifications)", () => {
    it("regroupe les notifications par jour calendaire", async () => {
      await service.emit({
        type: "REPONSE_CONTRIBUTION",
        actorUserId: replierId,
        recipientUserIds: [authorId],
        groupId,
        sujetId: "sujet-1",
        lienUrl: "/sujets/sujet-1",
        important: true,
        context: { sujetTitle: "Jour 1" },
        now: new Date("2026-10-13T08:00:00Z"),
      });
      await service.emit({
        type: "REPONSE_CONTRIBUTION",
        actorUserId: replierId,
        recipientUserIds: [authorId],
        groupId,
        sujetId: "sujet-2",
        lienUrl: "/sujets/sujet-2",
        important: true,
        context: { sujetTitle: "Jour 2" },
        now: new Date("2026-10-14T08:00:00Z"),
      });

      const { days } = await service.listForUser({ userId: authorId });
      expect(days).toHaveLength(2);
      expect(days[0]!.day).toBe("2026-10-14");
      expect(days[1]!.day).toBe("2026-10-13");
    });
  });
});
