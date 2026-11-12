import type { Prisma, PrismaClient } from "@prisma/client";
import { LastAdminError, type GroupRepository } from "../domain/repositories";
import { hasOtherActiveAdmin, lockGroupMembership } from "./groupMembershipLock";
import { removePinForGroup } from "./pinLock";

export function createPrismaGroupRepo(prisma: PrismaClient): GroupRepository {
  return {
    async createGroup(data) {
      return prisma.group.create({ data: { name: data.name, type: data.type ?? "village" } });
    },

    async createGroupWithAdminMembership(data) {
      // R-251 : une seule transaction pour le groupe ET le membership
      // administrateur, pour ne jamais laisser un groupe orphelin sans
      // administrateur si la seconde écriture échouait isolément.
      return prisma.$transaction(async (tx) => {
        const group = await tx.group.create({
          data: { name: data.name, type: data.type ?? "village" },
        });
        const membership = await tx.membership.create({
          data: {
            userId: data.adminUserId,
            groupId: group.id,
            role: "ADMINISTRATEUR",
            status: "ACTIF",
          },
        });
        return { group, membership };
      });
    },

    async findGroupById(id) {
      return prisma.group.findUnique({ where: { id } });
    },

    async updateGroupAnonymatMode(groupId, mode) {
      return prisma.group.update({ where: { id: groupId }, data: { anonymatMode: mode } });
    },

    async updateGroupAnnouncementSettings(groupId, patch) {
      return prisma.group.update({ where: { id: groupId }, data: patch });
    },

    async updateGroupPollSettings(groupId, patch) {
      return prisma.group.update({ where: { id: groupId }, data: patch });
    },

    async updateGroupSeuilMasquageAuto(groupId, seuil) {
      return prisma.group.update({ where: { id: groupId }, data: { seuilMasquageAuto: seuil } });
    },

    async createMembership(data) {
      try {
        return await prisma.membership.create({
          data: {
            userId: data.userId,
            groupId: data.groupId,
            role: data.role,
            status: data.status,
          },
        });
      } catch (err: unknown) {
        // P2002 = violation de contrainte unique Prisma (ici (userId, groupId), R-02).
        if (typeof err === "object" && err !== null && "code" in err && err.code === "P2002") {
          throw new Error("UNIQUE_CONSTRAINT: (userId, groupId) already exists");
        }
        throw err;
      }
    },

    async findMembership(userId, groupId, now) {
      // `now` est obligatoire au niveau du type depuis la tranche 5 (voir
      // repositories.ts) : ce garde-fou ne doit jamais "fail open" en
      // silence si un appelant JS non typé parvenait malgré tout à
      // contourner le compilateur. On échoue bruyamment plutôt que de
      // renvoyer un membership non vérifié pour une suspension active.
      if (!now) {
        throw new Error("findMembership() appelé sans `now` : paramètre obligatoire, la vérification de suspension ne doit jamais être désactivée silencieusement.");
      }
      const membership = await prisma.membership.findUnique({ where: { userId_groupId: { userId, groupId } } });
      if (!membership || membership.status !== "ACTIF") return membership;
      // Tranche 5 : voir la doc de l'interface — seul point où l'extension
      // "membre Actif suspendu" est appliquée, pour que tous les appelants
      // (existants et futurs) de findMembership() en bénéficient.
      const activeSuspension = await prisma.sanction.findFirst({
        where: { userId, groupId, niveau: "SUSPENSION", expireAt: { gt: now } },
      });
      if (activeSuspension) return { ...membership, status: "SUSPENDU" };
      return membership;
    },

    async findMembershipById(id) {
      return prisma.membership.findUnique({ where: { id } });
    },

    async updateMembershipStatus(id, status, now = new Date()) {
      const probe = await prisma.membership.findUnique({ where: { id } });
      // Seul un administrateur Actif qui cesse de l être peut vider le groupe de ses administrateurs.
      if (!probe || probe.role !== "ADMINISTRATEUR" || probe.status !== "ACTIF" || status === "ACTIF") {
        return prisma.membership.update({ where: { id }, data: { status } });
      }
      return prisma.$transaction(async (tx) => {
        await lockGroupMembership(tx, probe.groupId);
        const current = await tx.membership.findUniqueOrThrow({ where: { id } });
        if (current.role === "ADMINISTRATEUR" && current.status === "ACTIF" && !(await hasOtherActiveAdmin(tx, current.groupId, current.id, now))) {
          throw new LastAdminError();
        }
        return tx.membership.update({ where: { id }, data: { status } });
      });
    },

    async excludeMembership(membershipId, now) {
      const probe = await prisma.membership.findUnique({ where: { id: membershipId } });
      if (!probe) return null;
      return prisma.$transaction(async (tx) => {
        await lockGroupMembership(tx, probe.groupId);
        const current = await tx.membership.findUnique({ where: { id: membershipId } });
        if (!current || (current.status !== "ACTIF" && current.status !== "SUSPENDU")) return null;
        if (current.role === "ADMINISTRATEUR" && current.status === "ACTIF" && !(await hasOtherActiveAdmin(tx, current.groupId, current.id, now))) {
          throw new LastAdminError();
        }
        const excluded = await tx.membership.update({ where: { id: membershipId }, data: { status: "PARTI", exclu: true } });
        // Ordre des verrous : groupe puis épingles. Pas d'épingle orpheline sur un groupe dont on est exclu.
        await removePinForGroup(tx, current.userId, current.groupId);
        return excluded;
      });
    },

    async updateMembershipStatusIfCurrent(id, from, to) {
      const result = await prisma.membership.updateMany({
        where: { id, status: from },
        data: { status: to },
      });
      if (result.count !== 1) return null;
      return prisma.membership.findUnique({ where: { id } });
    },

    async leaveMembershipUnlessLastAdmin(membershipId, now = new Date()) {
      const probe = await prisma.membership.findUnique({ where: { id: membershipId } });
      if (!probe) return { outcome: "NOT_ACTIVE" as const };
      return prisma.$transaction(async (tx) => {
        // Verrou consultatif par groupe : deux administrateurs qui quittent
        // simultanément sont sérialisés, le second voit le premier parti.
        await lockGroupMembership(tx, probe.groupId);
        const current = await tx.membership.findUnique({ where: { id: membershipId } });
        if (!current || (current.status !== "ACTIF" && current.status !== "SUSPENDU")) {
          return { outcome: "NOT_ACTIVE" as const };
        }
        if (current.role === "ADMINISTRATEUR" && current.status === "ACTIF") {
          if (!(await hasOtherActiveAdmin(tx, current.groupId, current.id, now))) return { outcome: "LAST_ADMIN" as const };
        }
        const membership = await tx.membership.update({ where: { id: current.id }, data: { status: "PARTI" } });
        // Ordre des verrous : groupe puis épingles. Une épingle posée en concurrence est retirée ici, jamais orpheline.
        await removePinForGroup(tx, current.userId, current.groupId);
        return { outcome: "LEFT" as const, membership };
      });
    },

    async runLockedRoleChange(groupId, fn) {
      return prisma.$transaction(
        async (tx) => {
          // Verrou AVANT toute lecture : deux changements de rôle, ou un changement de rôle et un départ, sont sérialisés.
          await lockGroupMembership(tx, groupId);
          return fn({
            findMembershipByUser: (userId) => tx.membership.findUnique({ where: { userId_groupId: { userId, groupId } } }),
            hasActiveSuspension: async (userId, now) =>
              (await tx.sanction.count({ where: { userId, groupId, niveau: "SUSPENSION", expireAt: { gt: now } } })) > 0,
            isAccountDeletionPending: async (userId) => {
              const user = await tx.user.findUnique({ where: { id: userId }, select: { deletionRequestedAt: true, deletedAt: true } });
              return !!user && user.deletionRequestedAt !== null && user.deletedAt === null;
            },
            hasOtherActiveAdmin: (exceptMembershipId, now) => hasOtherActiveAdmin(tx, groupId, exceptMembershipId, now),
            setRole: async (membershipId, role) => {
              await tx.membership.update({ where: { id: membershipId }, data: { role } });
            },
            addRoleJournalEntry: async ({ authorUserId, resumeJson, now }) => {
              await tx.moderationJournalEntry.create({
                data: { groupId, type: "ROLE_MODIFIE", authorUserId, resumeJson: resumeJson as Prisma.InputJsonValue, createdAt: now },
              });
            },
          });
        },
        { maxWait: 10_000, timeout: 20_000 },
      );
    },

    async withMembershipLock(groupId, fn) {
      // Transaction qui ne fait que TENIR le verrou le temps de fn() (même schéma que withNamesLock).
      return prisma.$transaction(
        async (tx) => {
          await lockGroupMembership(tx, groupId);
          return fn();
        },
        { maxWait: 10_000, timeout: 20_000 },
      );
    },

    async hasOtherEffectiveAdmin(groupId, exceptMembershipId, now) {
      return hasOtherActiveAdmin(prisma, groupId, exceptMembershipId, now);
    },

    async deleteMembershipIfPending(membershipId) {
      const result = await prisma.membership.deleteMany({ where: { id: membershipId, status: "EN_ATTENTE" } });
      return result.count === 1;
    },

    async refuseMembershipIfPending(membershipId, now) {
      const result = await prisma.membership.updateMany({
        where: { id: membershipId, status: "EN_ATTENTE" },
        data: { status: "PARTI", refuseAt: now, refusVuAt: null },
      });
      if (result.count !== 1) return null;
      return prisma.membership.findUnique({ where: { id: membershipId } });
    },

    async acknowledgeRefusal(membershipId, now) {
      await prisma.membership.updateMany({
        where: { id: membershipId, refuseAt: { not: null }, refusVuAt: null },
        data: { refusVuAt: now },
      });
      const membership = await prisma.membership.findUnique({ where: { id: membershipId } });
      return membership && membership.refuseAt ? membership : null;
    },

    async reopenFormerMembership(membershipId) {
      const result = await prisma.membership.updateMany({
        where: { id: membershipId, status: "PARTI", exclu: false },
        data: { status: "EN_ATTENTE", role: "MEMBRE", refuseAt: null, refusVuAt: null },
      });
      if (result.count !== 1) return null;
      return prisma.membership.findUnique({ where: { id: membershipId } });
    },

    async listMembershipsForUser(userId) {
      return prisma.membership.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
    },

    async listMembershipsForGroupByStatus(groupId, status) {
      return prisma.membership.findMany({
        where: { groupId, status },
        orderBy: { createdAt: "asc" },
      });
    },

    async listMembershipsForGroup(groupId) {
      return prisma.membership.findMany({ where: { groupId }, orderBy: { createdAt: "asc" } });
    },

    async withNamesLock(groupIds, fn) {
      const sorted = [...new Set(groupIds)].sort();
      if (sorted.length === 0) return fn();
      // Transaction qui ne fait que TENIR les verrous le temps de fn() (les lectures et ecritures de fn passent par le client normal).
      return prisma.$transaction(
        async (tx) => {
          for (const id of sorted) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`names:${id}`}, 0))`;
          return fn();
        },
        { maxWait: 10_000, timeout: 20_000 },
      );
    },

    async findMembershipsByUserIds(groupId, userIds) {
      if (userIds.length === 0) return [];
      return prisma.membership.findMany({ where: { groupId, userId: { in: userIds } } });
    },

    async setMembershipDisplayName(membershipId, displayName) {
      return prisma.membership.update({ where: { id: membershipId }, data: { displayName } });
    },

    async setGroupNomPrenomExiges(groupId, value) {
      return prisma.$transaction(async (tx) => {
        const group = await tx.group.update({ where: { id: groupId }, data: { nomPrenomExiges: value } });
        if (value) await tx.membership.updateMany({ where: { groupId, displayName: { not: null } }, data: { displayName: null } });
        return group;
      });
    },

    async closeCreatorSteps(groupId, now) {
      await prisma.group.updateMany({ where: { id: groupId, etapesFermeesAt: null }, data: { etapesFermeesAt: now } });
    },

    async createInvitation(data) {
      return prisma.invitation.create({
        data: {
          groupId: data.groupId,
          token: data.token,
          expiresAt: data.expiresAt,
          createdByUserId: data.createdByUserId,
        },
      });
    },

    async findInvitationByToken(token) {
      return prisma.invitation.findUnique({ where: { token } });
    },

    async findInvitationById(id) {
      return prisma.invitation.findUnique({ where: { id } });
    },

    async revokeInvitation(id, revokedAt) {
      return prisma.invitation.update({ where: { id }, data: { revokedAt } });
    },

    async listActiveInvitations(groupId, now) {
      return prisma.invitation.findMany({
        where: { groupId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
    },
  };
}
