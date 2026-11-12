import { randomUUID } from "node:crypto";
import type { NotificationRepository } from "../../src/domain/repositories";
import type {
  GroupNotificationMode,
  GroupNotificationPreference,
  Notification,
  NotificationCanalEmail,
  NotificationPreference,
  NotificationType,
} from "../../src/domain/types";

export class MemoryNotificationRepo implements NotificationRepository {
  notifications: Notification[] = [];
  preferences: NotificationPreference[] = [];
  groupPreferences: GroupNotificationPreference[] = [];
  /** Test : utilisateurs pour lesquels toute création de notification échoue (panne simulée). */
  failForUserIds = new Set<string>();

  async findLatestForGroupingKey(input: {
    userId: string;
    type: NotificationType;
    groupId: string;
    sujetId: string | null;
  }): Promise<Notification | null> {
    const matches = this.notifications
      .filter(
        (n) =>
          n.userId === input.userId &&
          n.type === input.type &&
          n.groupId === input.groupId &&
          n.sujetId === input.sujetId,
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return matches[0] ?? null;
  }

  async create(data: {
    userId: string;
    groupId: string;
    sujetId: string | null;
    type: NotificationType;
    titre: string;
    lienUrl: string;
    important: boolean;
    now: Date;
  }): Promise<Notification> {
    const notification: Notification = {
      id: randomUUID(),
      userId: data.userId,
      groupId: data.groupId,
      sujetId: data.sujetId,
      type: data.type,
      titre: data.titre,
      lienUrl: data.lienUrl,
      important: data.important,
      groupedCount: 1,
      createdAt: data.now,
      updatedAt: data.now,
      luAt: null,
      emailEnvoyeAt: null,
      announcementId: null,
      dedupKey: null,
    };
    this.notifications.push(notification);
    return notification;
  }

  async incrementGroupIfUnread(id: string, data: { titre: string; lienUrl: string; now: Date }): Promise<Notification | null> {
    const notification = this.notifications.find((n) => n.id === id);
    if (!notification || notification.luAt !== null) return null;
    notification.groupedCount += 1;
    notification.titre = data.titre;
    notification.lienUrl = data.lienUrl;
    notification.createdAt = data.now;
    notification.updatedAt = data.now;
    return notification;
  }

  /**
   * Même séquence "lire -> décider -> écrire" que la version Prisma (voir
   * doc de l'interface), sans verrou puisque ce dépôt en mémoire n'a jamais
   * de véritable concurrence (JavaScript mono-thread, aucun `await` entre la
   * lecture et l'écriture ci-dessous) — la course réelle (revue #6) n'est
   * couverte que par le test d'intégration contre la vraie base Postgres
   * (prismaSlice6.integration.test.ts), pas par ce dépôt de test.
   */
  async createOrIncrementGrouped(input: {
    userId: string;
    type: NotificationType;
    groupId: string;
    sujetId: string | null;
    lienUrl: string;
    important: boolean;
    now: Date;
    isGroupable: (existing: Notification) => boolean;
    renderTitre: (groupedCount: number) => string;
  }): Promise<Notification> {
    const { userId, type, groupId, sujetId, lienUrl, important, now, isGroupable, renderTitre } = input;
    const existing = await this.findLatestForGroupingKey({ userId, type, groupId, sujetId });
    if (existing && isGroupable(existing)) {
      const groupedCount = existing.groupedCount + 1;
      const updated = await this.incrementGroupIfUnread(existing.id, { titre: renderTitre(groupedCount), lienUrl, now });
      if (updated) return updated;
    }
    return this.create({ userId, groupId, sujetId, type, titre: renderTitre(1), lienUrl, important, now });
  }

  async createForAnnouncementOnce(input: {
    userId: string;
    groupId: string;
    announcementId: string;
    titre: string;
    lienUrl: string;
    important: boolean;
    now: Date;
  }): Promise<{ notification: Notification; created: boolean }> {
    if (this.failForUserIds.has(input.userId)) throw new Error(`panne simulee pour ${input.userId}`);
    const existing = this.notifications.find((n) => n.userId === input.userId && n.announcementId === input.announcementId);
    if (existing) return { notification: existing, created: false };
    const notification = await this.create({
      userId: input.userId,
      groupId: input.groupId,
      sujetId: null,
      type: "ANNONCE_PUBLIEE",
      titre: input.titre,
      lienUrl: input.lienUrl,
      important: input.important,
      now: input.now,
    });
    notification.announcementId = input.announcementId;
    return { notification, created: true };
  }

  async createOnceByKey(input: {
    userId: string;
    groupId: string;
    type: NotificationType;
    dedupKey: string;
    titre: string;
    lienUrl: string;
    important: boolean;
    now: Date;
  }): Promise<{ notification: Notification; created: boolean }> {
    if (this.failForUserIds.has(input.userId)) throw new Error(`panne simulee pour ${input.userId}`);
    const existing = this.notifications.find((n) => n.userId === input.userId && n.dedupKey === input.dedupKey);
    if (existing) return { notification: existing, created: false };
    const notification = await this.create({
      userId: input.userId,
      groupId: input.groupId,
      sujetId: null,
      type: input.type,
      titre: input.titre,
      lienUrl: input.lienUrl,
      important: input.important,
      now: input.now,
    });
    notification.dedupKey = input.dedupKey;
    return { notification, created: true };
  }

  async findById(id: string): Promise<Notification | null> {
    return this.notifications.find((n) => n.id === id) ?? null;
  }

  /**
   * Test : « membre actif non suspendu de ce groupe ? » (le vrai depot le lit en base dans le meme UPDATE). Par defaut, tout groupe compte.
   */
  isActiveIn: (userId: string, groupId: string, now: Date) => Promise<boolean> = async () => true;

  async listForUser(userId: string, groupId?: string | null, page?: { limit: number; offset: number }): Promise<Notification[]> {
    const all = this.notifications
      .filter((n) => n.userId === userId && (groupId ? n.groupId === groupId : true))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1));
    return page ? all.slice(page.offset, page.offset + page.limit) : all;
  }

  async countForUser(userId: string, groupId?: string | null): Promise<number> {
    return this.notifications.filter((n) => n.userId === userId && (groupId ? n.groupId === groupId : true)).length;
  }

  async markAllReadForActiveMemberships(userId: string, now: Date): Promise<number> {
    let count = 0;
    for (const n of this.notifications) {
      if (n.userId !== userId || n.luAt !== null) continue;
      if (!(await this.isActiveIn(userId, n.groupId, now))) continue;
      // Relu apres l'attente : comme le UPDATE ... WHERE luAt IS NULL du vrai depot, un appel concurrent ne compte jamais deux fois.
      if (n.luAt !== null) continue;
      n.luAt = now;
      count += 1;
    }
    return count;
  }

  async countUnreadForUser(userId: string): Promise<number> {
    return this.notifications.filter((n) => n.userId === userId && n.luAt === null).length;
  }

  async markReadIfOwned(id: string, userId: string, now: Date): Promise<Notification | null> {
    const notification = this.notifications.find((n) => n.id === id && n.userId === userId);
    if (!notification) return null;
    if (notification.luAt !== null) return null; // idempotent : déjà lue, no-op signalé par null (même convention que les autres garde optimistes)
    notification.luAt = now;
    return notification;
  }

  async markAllReadForUser(userId: string, now: Date, groupId?: string | null, excludeGroupIds?: string[]): Promise<number> {
    const excluded = new Set(excludeGroupIds ?? []);
    const targets = this.notifications.filter(
      (n) =>
        n.userId === userId &&
        n.luAt === null &&
        (groupId ? n.groupId === groupId : !excluded.has(n.groupId)),
    );
    for (const n of targets) n.luAt = now;
    return targets.length;
  }

  async markTypeReadForGroup(groupId: string, type: Notification["type"], now: Date): Promise<number> {
    const targets = this.notifications.filter((n) => n.groupId === groupId && n.type === type && n.luAt === null);
    for (const n of targets) n.luAt = now;
    return targets.length;
  }

  async getPreference(userId: string): Promise<NotificationPreference | null> {
    return this.preferences.find((p) => p.userId === userId) ?? null;
  }

  async upsertPreference(userId: string, canalEmail: NotificationCanalEmail, now: Date): Promise<NotificationPreference> {
    const existing = this.preferences.find((p) => p.userId === userId);
    if (existing) {
      existing.canalEmail = canalEmail;
      existing.updatedAt = now;
      return existing;
    }
    const created: NotificationPreference = { userId, canalEmail, createdAt: now, updatedAt: now };
    this.preferences.push(created);
    return created;
  }

  async getGroupPreference(userId: string, groupId: string): Promise<GroupNotificationPreference | null> {
    return this.groupPreferences.find((p) => p.userId === userId && p.groupId === groupId) ?? null;
  }

  async listGroupPreferencesForUser(userId: string): Promise<GroupNotificationPreference[]> {
    return this.groupPreferences.filter((p) => p.userId === userId);
  }

  async upsertGroupPreference(
    userId: string,
    groupId: string,
    mode: GroupNotificationMode,
    now: Date,
  ): Promise<GroupNotificationPreference> {
    const existing = this.groupPreferences.find((p) => p.userId === userId && p.groupId === groupId);
    if (existing) {
      existing.mode = mode;
      existing.updatedAt = now;
      return existing;
    }
    const created: GroupNotificationPreference = { id: randomUUID(), userId, groupId, mode, createdAt: now, updatedAt: now };
    this.groupPreferences.push(created);
    return created;
  }

  async markEmailSent(id: string, now: Date): Promise<void> {
    const notification = this.notifications.find((n) => n.id === id);
    if (notification) notification.emailEnvoyeAt = now;
  }
}
