import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import type { AnnouncementListFilter, AnnouncementRepository } from "../domain/repositories";

/**
 * Annonces (tranche 9). Toutes les transitions sont des UPDATE conditionnels (optimistes) et les vues /
 * confirmations des INSERT ... ON CONFLICT DO NOTHING : unicité (annonce, utilisateur) garantie par la base,
 * y compris sous concurrence réelle. Aucune requête n'est construite par concaténation : la recherche passe par
 * `contains` sur un motif dont les jokers sont échappés (voir `escapeLikePattern`) et tout le reste est paramétré.
 */
/**
 * Prisma n'échappe PAS les jokers de `contains` (constaté par test : `%` correspondait à tout). On échappe donc
 * explicitement `\`, `%` et `_` (caractère d'échappement par défaut de LIKE/ILIKE).
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (c) => "\\" + c);
}

export function createPrismaAnnouncementRepo(prisma: PrismaClient): AnnouncementRepository {
  function currentWhere(now: Date): Prisma.AnnouncementWhereInput {
    return {
      retireeAt: null,
      publishAt: { lte: now },
      OR: [{ endsAt: null }, { endsAt: { gt: now } }],
    };
  }

  /** Pas de revendication, ou une revendication expirée (le travailleur qui l'avait posée a disparu). */
  function claimableWhere(now: Date, retryAfterMs: number): Prisma.AnnouncementWhereInput {
    return { OR: [{ notifyClaimedAt: null }, { notifyClaimedAt: { lte: new Date(now.getTime() - retryAfterMs) } }] };
  }

  function listWhere(filter: AnnouncementListFilter): Prisma.AnnouncementWhereInput {
    const { groupId, section, projectId, niveau, q, viewer, now } = filter;
    const restricted: Prisma.AnnouncementWhereInput = viewer.isAdministrator ? {} : { createdByUserId: viewer.userId };
    let sectionWhere: Prisma.AnnouncementWhereInput;
    if (section === "EN_COURS") sectionWhere = currentWhere(now);
    else if (section === "ARCHIVEES") sectionWhere = { retireeAt: null, publishAt: { lte: now }, endsAt: { lte: now } };
    else if (section === "PROGRAMMEES") sectionWhere = { retireeAt: null, publishAt: { gt: now }, ...restricted };
    else sectionWhere = { retireeAt: { not: null }, ...restricted };

    const and: Prisma.AnnouncementWhereInput[] = [sectionWhere];
    if (q) {
      const pattern = escapeLikePattern(q);
      and.push({
        OR: [{ titre: { contains: pattern, mode: "insensitive" } }, { texte: { contains: pattern, mode: "insensitive" } }],
      });
    }
    return {
      groupId,
      ...(projectId ? { projectId } : {}),
      ...(niveau ? { niveau } : {}),
      AND: and,
    };
  }

  return {
    async create(data) {
      return prisma.announcement.create({
        data: {
          groupId: data.groupId,
          projectId: data.projectId,
          createdByUserId: data.createdByUserId,
          titre: data.titre,
          texte: data.texte,
          niveau: data.niveau,
          publishAt: data.publishAt,
          endsAt: data.endsAt,
          readConfirmationRequired: data.readConfirmationRequired,
          createdAt: data.now,
          updatedAt: data.now,
        },
      });
    },

    async createWithinQuota(data, quota) {
      return prisma.$transaction(
        async (tx) => {
          // Même ordre de verrous partout (auteur puis groupe) : pas d'interblocage.
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`announce-create:author:${data.createdByUserId}`}, 0))`;
          if (data.niveau === "URGENT" && quota.urgentGroup) {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`announce-create:urgent-group:${data.groupId}`}, 0))`;
            const urgent = await tx.announcement.count({ where: { groupId: data.groupId, niveau: "URGENT", createdAt: { gt: quota.urgentGroup.since } } });
            if (urgent >= quota.urgentGroup.max) return { exceeded: "URGENT_GROUP" as const };
          }
          const recent = await tx.announcement.count({ where: { createdByUserId: data.createdByUserId, createdAt: { gt: quota.authorSince } } });
          if (recent >= quota.authorMax) return { exceeded: "AUTHOR" as const };
          const created = await tx.announcement.create({
            data: {
              groupId: data.groupId,
              projectId: data.projectId,
              createdByUserId: data.createdByUserId,
              titre: data.titre,
              texte: data.texte,
              niveau: data.niveau,
              publishAt: data.publishAt,
              endsAt: data.endsAt,
              readConfirmationRequired: data.readConfirmationRequired,
              createdAt: data.now,
              updatedAt: data.now,
            },
          });
          return { created };
        },
        { maxWait: 10_000, timeout: 10_000 },
      );
    },

    async findById(id) {
      return prisma.announcement.findUnique({ where: { id } });
    },

    async updateIfNotRetired(id, patch, now) {
      const result = await prisma.announcement.updateMany({
        where: { id, retireeAt: null },
        data: { ...patch, updatedAt: now },
      });
      if (result.count !== 1) return null;
      return prisma.announcement.findUnique({ where: { id } });
    },

    async retireIfActive(id, byUserId, now) {
      const result = await prisma.announcement.updateMany({
        where: { id, retireeAt: null },
        data: { retireeAt: now, retireeParUserId: byUserId, updatedAt: now },
      });
      if (result.count !== 1) return null;
      return prisma.announcement.findUnique({ where: { id } });
    },

    async setPinnedIfNotRetired(id, pinnedAt, now) {
      const result = await prisma.announcement.updateMany({
        where: { id, retireeAt: null },
        data: { epingleeAt: pinnedAt, updatedAt: now },
      });
      if (result.count !== 1) return null;
      return prisma.announcement.findUnique({ where: { id } });
    },

    async list(filter) {
      const where = listWhere(filter);
      const [total, items] = await prisma.$transaction([
        prisma.announcement.count({ where }),
        prisma.announcement.findMany({
          where,
          orderBy: [{ publishAt: "desc" }, { id: "desc" }],
          skip: filter.offset,
          take: filter.limit,
        }),
      ]);
      return { items, total };
    },

    async listCurrentForGroup(groupId, now, take) {
      return prisma.announcement.findMany({
        where: { groupId, ...currentWhere(now) },
        orderBy: [{ publishAt: "desc" }, { id: "desc" }],
        take,
      });
    },

    async claimNotification(id, now, retryAfterMs) {
      // Un seul UPDATE conditionnel : deux appels concurrents ne peuvent pas gagner tous les deux.
      const result = await prisma.announcement.updateMany({
        where: { id, notifiedAt: null, AND: [currentWhere(now), claimableWhere(now, retryAfterMs)] },
        data: { notifyClaimedAt: now },
      });
      if (result.count !== 1) return null;
      return prisma.announcement.findUnique({ where: { id } });
    },

    async completeNotification(id, claimedAt, now) {
      const result = await prisma.announcement.updateMany({
        where: { id, notifiedAt: null, notifyClaimedAt: claimedAt },
        data: { notifiedAt: now },
      });
      return result.count === 1;
    },

    async releaseNotificationClaim(id, claimedAt) {
      await prisma.announcement.updateMany({
        where: { id, notifiedAt: null, notifyClaimedAt: claimedAt },
        data: { notifyClaimedAt: null },
      });
    },

    async listDueUnnotified(now, limit, retryAfterMs) {
      return prisma.announcement.findMany({
        where: { notifiedAt: null, AND: [currentWhere(now), claimableWhere(now, retryAfterMs)] },
        orderBy: { publishAt: "asc" },
        take: limit,
      });
    },

    async recordView(announcementId, userId, now) {
      await prisma.$executeRaw`
        INSERT INTO "announcement_views" ("id", "announcementId", "userId", "vuLeAt")
        VALUES (${randomUUID()}, ${announcementId}, ${userId}, ${now})
        ON CONFLICT ("announcementId", "userId") DO NOTHING`;
    },

    async confirmRead(announcementId, userId, now) {
      const inserted = await prisma.$executeRaw`
        INSERT INTO "announcement_read_confirmations" ("id", "announcementId", "userId", "confirmeLeAt")
        VALUES (${randomUUID()}, ${announcementId}, ${userId}, ${now})
        ON CONFLICT ("announcementId", "userId") DO NOTHING`;
      return inserted === 1;
    },

    async countViews(announcementId) {
      return prisma.announcementView.count({ where: { announcementId } });
    },

    async listConfirmedUserIds(announcementId) {
      const rows = await prisma.announcementReadConfirmation.findMany({ where: { announcementId }, select: { userId: true } });
      return rows.map((r) => r.userId);
    },

    async listConfirmedAmong(announcementIds, userId) {
      if (announcementIds.length === 0) return new Set();
      const rows = await prisma.announcementReadConfirmation.findMany({
        where: { userId, announcementId: { in: announcementIds } },
        select: { announcementId: true },
      });
      return new Set(rows.map((r) => r.announcementId));
    },

    async countUrgentCreatedSince(groupId, since) {
      return prisma.announcement.count({ where: { groupId, niveau: "URGENT", createdAt: { gt: since } } });
    },

    async countCreatedByAuthorSince(userId, since) {
      return prisma.announcement.count({ where: { createdByUserId: userId, createdAt: { gt: since } } });
    },

    async countUrgentNotifiedSince(groupId, since) {
      return prisma.announcement.count({ where: { groupId, niveau: "URGENT", notifiedAt: { gte: since } } });
    },
  };
}
