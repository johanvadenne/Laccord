import type { PrismaClient } from "@prisma/client";
import type { CreatorStepsRepository } from "../domain/creatorStepsService";

export function createPrismaCreatorStepsRepo(prisma: PrismaClient): CreatorStepsRepository {
  return {
    async facts(groupId) {
      const [invitations, activeMembers, projects, announcements, parameterChanges] = await Promise.all([
        prisma.invitation.count({ where: { groupId } }),
        prisma.membership.count({ where: { groupId, status: "ACTIF" } }),
        prisma.project.count({ where: { groupId } }),
        prisma.announcement.count({ where: { groupId } }),
        prisma.moderationJournalEntry.count({ where: { groupId, type: "PARAMETRE_MODIFIE" } }),
      ]);
      return { invitations, activeMembers, projects, announcements, parameterChanges };
    },
  };
}
