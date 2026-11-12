import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { DELETION_DELAY_MS } from "../src/domain/accountDeletionService";
import { createGroupService } from "../src/domain/groupService";
import { createModerationService } from "../src/domain/moderationService";
import { createPrismaAccountDeletionRepo } from "../src/repositories/prismaAccountDeletionRepo";
import { createPrismaArgumentRepo } from "../src/repositories/prismaArgumentRepo";
import { createPrismaGroupRepo } from "../src/repositories/prismaGroupRepo";
import { createPrismaModerationRepo } from "../src/repositories/prismaModerationRepo";
import { createPrismaSujetRepo } from "../src/repositories/prismaSujetRepo";

/**
 * Tranche 17, R-03 avec un administrateur SUSPENDU par sanction (la suspension ne change pas memberships.status) : il ne compte pas comme
 * administrateur actif, pour le changement de rôle, le départ, l'exclusion, la suppression de compte et l'anonymisation.
 */
const prisma = new PrismaClient();
afterAll(async () => {
  await prisma.$disconnect();
});

const now = new Date("2026-11-01T10:00:00Z");
const later = new Date("2026-11-08T10:00:00Z");
const SUSPENSION_END = new Date("2026-11-08T00:00:00Z");

type Spec = { key: string; role: "ADMINISTRATEUR" | "MODERATEUR" | "MEMBRE"; createdAt?: string };

async function seedGroup(spec: Spec[]) {
  const tag = randomUUID().slice(0, 8);
  const group = await prisma.group.create({ data: { name: `S17S ${tag}` } });
  const users: Record<string, { id: string; membershipId: string }> = {};
  for (const [i, s] of spec.entries()) {
    const user = await prisma.user.create({ data: { email: `${s.key}-${tag}@example.test`, name: `${s.key} ${tag}` } });
    const m = await prisma.membership.create({
      data: { userId: user.id, groupId: group.id, role: s.role, status: "ACTIF", createdAt: new Date(s.createdAt ?? `2026-01-${String(i + 1).padStart(2, "0")}`) },
    });
    users[s.key] = { id: user.id, membershipId: m.id };
  }
  return { group, users };
}

function build() {
  const groupRepo = createPrismaGroupRepo(prisma);
  const moderationRepo = createPrismaModerationRepo(prisma);
  const service = createGroupService({ repo: groupRepo, moderationRepo });
  const mod = createModerationService({ groupRepo, sujetRepo: createPrismaSujetRepo(prisma), argumentRepo: createPrismaArgumentRepo(prisma), moderationRepo });
  return { groupRepo, service, mod };
}

async function suspend(groupId: string, userId: string, by: string, expireAt = SUSPENSION_END) {
  await prisma.sanction.create({ data: { groupId, userId, niveau: "SUSPENSION", motif: "x", dureeJours: 7, expireAt, appliedByUserId: by } });
}
const activeAdmins = (groupId: string) => prisma.membership.count({ where: { groupId, role: "ADMINISTRATEUR", status: "ACTIF" } });
const roleOf = async (groupId: string, userId: string) => (await prisma.membership.findUniqueOrThrow({ where: { userId_groupId: { userId, groupId } } })).role;

describe("administrateur suspendu par sanction", () => {
  it("suspension d'un administrateur puis auto-rétrogradation de l'autre : LAST_ADMIN, rien d'écrit", async () => {
    const { service } = build();
    const { group, users } = await seedGroup([{ key: "a", role: "ADMINISTRATEUR" }, { key: "b", role: "ADMINISTRATEUR" }, { key: "c", role: "MEMBRE" }]);
    await suspend(group.id, users.b!.id, users.a!.id);
    expect(await service.changeMemberRole({ groupId: group.id, requestingUserId: users.a!.id, targetUserId: users.a!.id, role: "MEMBRE", now })).toMatchObject({ ok: false, error: "LAST_ADMIN" });
    expect(await roleOf(group.id, users.a!.id)).toBe("ADMINISTRATEUR");
    expect(await prisma.moderationJournalEntry.count({ where: { groupId: group.id, type: "ROLE_MODIFIE" } })).toBe(0);
  });

  it("suspension puis départ : l'administrateur restant ne peut pas partir", async () => {
    const { groupRepo } = build();
    const { group, users } = await seedGroup([{ key: "a", role: "ADMINISTRATEUR" }, { key: "b", role: "ADMINISTRATEUR" }]);
    await suspend(group.id, users.b!.id, users.a!.id);
    expect(await groupRepo.leaveMembershipUnlessLastAdmin(users.a!.membershipId, now)).toEqual({ outcome: "LAST_ADMIN" });
    expect(await activeAdmins(group.id)).toBe(2);
  });

  it("suspension puis exclusion de l'administrateur restant : refusée", async () => {
    const { groupRepo } = build();
    const { group, users } = await seedGroup([{ key: "a", role: "ADMINISTRATEUR" }, { key: "b", role: "ADMINISTRATEUR" }]);
    await suspend(group.id, users.b!.id, users.a!.id);
    await expect(groupRepo.excludeMembership(users.a!.membershipId, now)).rejects.toThrow("LAST_ADMIN");
  });

  it("une suspension expirée ne compte plus : l'auto-rétrogradation redevient possible", async () => {
    const { service } = build();
    const { group, users } = await seedGroup([{ key: "a", role: "ADMINISTRATEUR" }, { key: "b", role: "ADMINISTRATEUR" }]);
    await suspend(group.id, users.b!.id, users.a!.id);
    expect(await service.changeMemberRole({ groupId: group.id, requestingUserId: users.a!.id, targetUserId: users.a!.id, role: "MEMBRE", now })).toMatchObject({ ok: false, error: "LAST_ADMIN" });
    expect(await service.changeMemberRole({ groupId: group.id, requestingUserId: users.a!.id, targetUserId: users.a!.id, role: "MEMBRE", now: later })).toMatchObject({ ok: true });
  });

  it("le service de modération refuse de suspendre le dernier administrateur effectif et l'accepte avec un autre", async () => {
    const { mod } = build();
    const { group, users } = await seedGroup([{ key: "a", role: "ADMINISTRATEUR" }, { key: "b", role: "ADMINISTRATEUR" }]);
    expect((await mod.applySanction({ groupId: group.id, targetUserId: users.b!.id, niveau: "SUSPENSION", motif: "m", dureeJours: 7, requestingUserId: users.a!.id, now })).ok).toBe(true);
    const second = await mod.applySanction({ groupId: group.id, targetUserId: users.a!.id, niveau: "SUSPENSION", motif: "m", dureeJours: 7, requestingUserId: users.b!.id, now });
    // b est suspendu : il ne peut de toute façon plus agir ; la règle protège aussi l'autre sens.
    expect(second.ok).toBe(false);
  });

  it("COURSE suspension d'un administrateur contre rétrogradation de l'autre (15 essais) : jamais zéro administrateur effectif", { timeout: 120_000 }, async () => {
    const { service, mod } = build();
    for (let i = 0; i < 15; i += 1) {
      const { group, users } = await seedGroup([{ key: "a", role: "ADMINISTRATEUR" }, { key: "b", role: "ADMINISTRATEUR" }, { key: "c", role: "MEMBRE" }]);
      await Promise.all([
        mod.applySanction({ groupId: group.id, targetUserId: users.b!.id, niveau: "SUSPENSION", motif: "m", dureeJours: 7, requestingUserId: users.a!.id, now }),
        service.changeMemberRole({ groupId: group.id, requestingUserId: users.a!.id, targetUserId: users.a!.id, role: "MEMBRE", now }),
      ]);
      const admins = await prisma.membership.findMany({ where: { groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" } });
      const suspended = await prisma.sanction.findMany({ where: { groupId: group.id, niveau: "SUSPENSION", expireAt: { gt: now } } });
      expect(admins.filter((m) => !suspended.some((x) => x.userId === m.userId)).length, `essai ${i}`).toBeGreaterThanOrEqual(1);
    }
  });

  it("anonymisation : l'héritier est un membre actif non suspendu", async () => {
    const repo = createPrismaAccountDeletionRepo(prisma);
    const { group, users } = await seedGroup([
      { key: "a", role: "ADMINISTRATEUR" },
      { key: "old", role: "MEMBRE", createdAt: "2026-01-02" },
      { key: "recent", role: "MEMBRE", createdAt: "2026-01-09" },
    ]);
    await prisma.user.update({ where: { id: users.a!.id }, data: { deletionRequestedAt: new Date(Date.now() - DELETION_DELAY_MS - 5000) } });
    await prisma.sanction.create({
      data: { groupId: group.id, userId: users.old!.id, niveau: "SUSPENSION", motif: "x", dureeJours: 365, expireAt: new Date(Date.now() + 86_400_000), appliedByUserId: users.a!.id },
    });
    expect(await repo.anonymize({ userId: users.a!.id, cutoff: new Date(), now: new Date() })).toBe(true);
    expect(await roleOf(group.id, users.recent!.id)).toBe("ADMINISTRATEUR");
    expect(await roleOf(group.id, users.old!.id)).toBe("MEMBRE");
  });

  it("suppression de compte : bloquée tant que l'autre administrateur est suspendu, libérée à l'expiration", async () => {
    const repo = createPrismaAccountDeletionRepo(prisma);
    const { group, users } = await seedGroup([{ key: "a", role: "ADMINISTRATEUR" }, { key: "b", role: "ADMINISTRATEUR" }, { key: "c", role: "MEMBRE" }]);
    await suspend(group.id, users.b!.id, users.a!.id);
    expect(await repo.lastAdminGroups(users.a!.id, now)).toEqual([{ id: group.id, name: group.name }]);
    expect(await repo.lastAdminGroups(users.a!.id, later)).toEqual([]);
  });
});
