import { randomUUID } from "node:crypto";
import type {
  AnnouncementListFilter,
  AnnouncementQuota,
  AnnouncementPatch,
  AnnouncementRepository,
  NewAnnouncementData,
} from "../../src/domain/repositories";
import type { Announcement } from "../../src/domain/types";

export class MemoryAnnouncementRepo implements AnnouncementRepository {
  announcements: Announcement[] = [];
  views: Array<{ announcementId: string; userId: string; vuLeAt: Date }> = [];
  confirmations: Array<{ announcementId: string; userId: string; confirmeLeAt: Date }> = [];

  async create(data: NewAnnouncementData): Promise<Announcement> {
    const a: Announcement = {
      id: randomUUID(),
      groupId: data.groupId,
      projectId: data.projectId,
      createdByUserId: data.createdByUserId,
      titre: data.titre,
      texte: data.texte,
      niveau: data.niveau,
      epingleeAt: null,
      publishAt: data.publishAt,
      endsAt: data.endsAt,
      readConfirmationRequired: data.readConfirmationRequired,
      retireeAt: null,
      retireeParUserId: null,
      notifiedAt: null,
      notifyClaimedAt: null,
      createdAt: data.now,
      updatedAt: data.now,
    };
    this.announcements.push(a);
    return { ...a };
  }

  async createWithinQuota(data: NewAnnouncementData, quota: AnnouncementQuota): Promise<{ created: Announcement } | { exceeded: "AUTHOR" | "URGENT_GROUP" }> {
    // Aucun point d'attente entre le contrôle et l'écriture : atomique comme le verrou consultatif de la version Prisma.
    if (data.niveau === "URGENT" && quota.urgentGroup && (await this.countUrgentCreatedSince(data.groupId, quota.urgentGroup.since)) >= quota.urgentGroup.max) {
      return { exceeded: "URGENT_GROUP" };
    }
    if ((await this.countCreatedByAuthorSince(data.createdByUserId, quota.authorSince)) >= quota.authorMax) return { exceeded: "AUTHOR" };
    return { created: await this.create(data) };
  }

  async findById(id: string): Promise<Announcement | null> {
    const a = this.announcements.find((x) => x.id === id);
    return a ? { ...a } : null;
  }

  async updateIfNotRetired(id: string, patch: AnnouncementPatch, now: Date): Promise<Announcement | null> {
    const a = this.announcements.find((x) => x.id === id);
    if (!a || a.retireeAt !== null) return null;
    Object.assign(a, patch, { updatedAt: now });
    return { ...a };
  }

  async retireIfActive(id: string, byUserId: string | null, now: Date): Promise<Announcement | null> {
    const a = this.announcements.find((x) => x.id === id);
    if (!a || a.retireeAt !== null) return null;
    a.retireeAt = now;
    a.retireeParUserId = byUserId;
    a.updatedAt = now;
    return { ...a };
  }

  async setPinnedIfNotRetired(id: string, pinnedAt: Date | null, now: Date): Promise<Announcement | null> {
    const a = this.announcements.find((x) => x.id === id);
    if (!a || a.retireeAt !== null) return null;
    a.epingleeAt = pinnedAt;
    a.updatedAt = now;
    return { ...a };
  }

  async list(filter: AnnouncementListFilter): Promise<{ items: Announcement[]; total: number }> {
    const { groupId, section, projectId, niveau, q, viewer, now, limit, offset } = filter;
    const needle = q?.trim().toLowerCase();
    const matches = this.announcements
      .filter((a) => a.groupId === groupId)
      .filter((a) => {
        const published = a.publishAt.getTime() <= now.getTime();
        const ended = a.endsAt !== null && a.endsAt.getTime() <= now.getTime();
        const restricted = viewer.isAdministrator || a.createdByUserId === viewer.userId;
        if (section === "EN_COURS") return a.retireeAt === null && published && !ended;
        if (section === "ARCHIVEES") return a.retireeAt === null && published && ended;
        if (section === "PROGRAMMEES") return a.retireeAt === null && !published && restricted;
        return a.retireeAt !== null && restricted;
      })
      .filter((a) => (projectId ? a.projectId === projectId : true))
      .filter((a) => (niveau ? a.niveau === niveau : true))
      .filter((a) => (needle ? a.titre.toLowerCase().includes(needle) || a.texte.toLowerCase().includes(needle) : true))
      .sort((a, b) => b.publishAt.getTime() - a.publishAt.getTime() || (a.id < b.id ? 1 : -1));
    return { items: matches.slice(offset, offset + limit).map((a) => ({ ...a })), total: matches.length };
  }

  async listCurrentForGroup(groupId: string, now: Date, take: number): Promise<Announcement[]> {
    return this.announcements
      .filter(
        (a) =>
          a.groupId === groupId &&
          a.retireeAt === null &&
          a.publishAt.getTime() <= now.getTime() &&
          (a.endsAt === null || a.endsAt.getTime() > now.getTime()),
      )
      .sort((a, b) => b.publishAt.getTime() - a.publishAt.getTime())
      .slice(0, take)
      .map((a) => ({ ...a }));
  }

  async claimNotification(id: string, now: Date, retryAfterMs: number): Promise<Announcement | null> {
    const a = this.announcements.find((x) => x.id === id);
    if (!a || a.notifiedAt !== null || a.retireeAt !== null) return null;
    if (a.publishAt.getTime() > now.getTime()) return null;
    if (a.endsAt !== null && a.endsAt.getTime() <= now.getTime()) return null;
    if (a.notifyClaimedAt !== null && a.notifyClaimedAt.getTime() > now.getTime() - retryAfterMs) return null;
    a.notifyClaimedAt = now;
    return { ...a };
  }

  async completeNotification(id: string, claimedAt: Date, now: Date): Promise<boolean> {
    const a = this.announcements.find((x) => x.id === id);
    if (!a || a.notifiedAt !== null || a.notifyClaimedAt?.getTime() !== claimedAt.getTime()) return false;
    a.notifiedAt = now;
    return true;
  }

  async releaseNotificationClaim(id: string, claimedAt: Date): Promise<void> {
    const a = this.announcements.find((x) => x.id === id);
    if (a && a.notifiedAt === null && a.notifyClaimedAt?.getTime() === claimedAt.getTime()) a.notifyClaimedAt = null;
  }

  async listDueUnnotified(now: Date, limit: number, retryAfterMs: number): Promise<Announcement[]> {
    return this.announcements
      .filter(
        (a) =>
          (a.notifyClaimedAt === null || a.notifyClaimedAt.getTime() <= now.getTime() - retryAfterMs) &&
          a.notifiedAt === null &&
          a.retireeAt === null &&
          a.publishAt.getTime() <= now.getTime() &&
          (a.endsAt === null || a.endsAt.getTime() > now.getTime()),
      )
      .slice(0, limit)
      .map((a) => ({ ...a }));
  }

  async recordView(announcementId: string, userId: string, now: Date): Promise<void> {
    if (this.views.some((v) => v.announcementId === announcementId && v.userId === userId)) return;
    this.views.push({ announcementId, userId, vuLeAt: now });
  }

  async confirmRead(announcementId: string, userId: string, now: Date): Promise<boolean> {
    if (this.confirmations.some((c) => c.announcementId === announcementId && c.userId === userId)) return false;
    this.confirmations.push({ announcementId, userId, confirmeLeAt: now });
    return true;
  }

  async countViews(announcementId: string): Promise<number> {
    return this.views.filter((v) => v.announcementId === announcementId).length;
  }

  async listConfirmedUserIds(announcementId: string): Promise<string[]> {
    return this.confirmations.filter((c) => c.announcementId === announcementId).map((c) => c.userId);
  }

  async listConfirmedAmong(announcementIds: string[], userId: string): Promise<Set<string>> {
    const ids = new Set(announcementIds);
    return new Set(this.confirmations.filter((c) => c.userId === userId && ids.has(c.announcementId)).map((c) => c.announcementId));
  }

  async countUrgentCreatedSince(groupId: string, since: Date): Promise<number> {
    return this.announcements.filter((a) => a.groupId === groupId && a.niveau === "URGENT" && a.createdAt.getTime() > since.getTime()).length;
  }

  async countCreatedByAuthorSince(userId: string, since: Date): Promise<number> {
    return this.announcements.filter((a) => a.createdByUserId === userId && a.createdAt.getTime() > since.getTime()).length;
  }

  async countUrgentNotifiedSince(groupId: string, since: Date): Promise<number> {
    return this.announcements.filter(
      (a) => a.groupId === groupId && a.niveau === "URGENT" && a.notifiedAt !== null && a.notifiedAt.getTime() >= since.getTime(),
    ).length;
  }
}
