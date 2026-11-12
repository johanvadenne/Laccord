import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { createAccountDeletionService, DELETION_DELAY_MS } from "../src/domain/accountDeletionService";
import { createGroupService } from "../src/domain/groupService";
import { createSessionService } from "../src/domain/sessionService";
import { createPrismaAccountDeletionRepo } from "../src/repositories/prismaAccountDeletionRepo";
import { createPrismaAuthRepo } from "../src/repositories/prismaAuthRepo";
import { createPrismaGroupRepo } from "../src/repositories/prismaGroupRepo";
import { createPrismaModerationRepo } from "../src/repositories/prismaModerationRepo";
import { createPrismaSessionRepo } from "../src/repositories/prismaSessionRepo";

/**
 * Tranche 17 sur Postgres réel (laccord_test) : changement de rôle et transfert sous le verrou du groupe, COURSES (rétrogradations croisées,
 * rétrogradation contre départ, contre anonymisation de compte, transferts simultanés), transaction unique rôle + journal, suppression de compte
 * débloquée par le transfert, invariant « au moins un administrateur actif par groupe ».
 */
const prisma = new PrismaClient();
afterAll(async () => {
  await prisma.$disconnect();
});

const now = new Date("2026-11-01T10:00:00Z");

function build() {
  const groupRepo = createPrismaGroupRepo(prisma);
  const moderationRepo = createPrismaModerationRepo(prisma);
  const invalidated: Array<{ groupId: string; onlyUserIds?: string[] }> = [];
  const service = createGroupService({ repo: groupRepo, moderationRepo, homeInvalidator: { invalidate: async (i) => void invalidated.push(i) } });
  return { groupRepo, service, invalidated };
}

async function seedGroup(spec: Array<{ key: string; role: "ADMINISTRATEUR" | "MODERATEUR" | "MEMBRE"; status?: "ACTIF" | "SUSPENDU" | "EN_ATTENTE" | "PARTI"; createdAt?: string }>) {
  const tag = randomUUID().slice(0, 8);
  const group = await prisma.group.create({ data: { name: `S17 ${tag}` } });
  const users: Record<string, { id: string; membershipId: string }> = {};
  for (const [i, s] of spec.entries()) {
    const user = await prisma.user.create({ data: { email: `${s.key}-${tag}@example.test`, name: `${s.key} ${tag}` } });
    const m = await prisma.membership.create({
      data: { userId: user.id, groupId: group.id, role: s.role, status: s.status ?? "ACTIF", createdAt: new Date(s.createdAt ?? `2026-01-${String(i + 1).padStart(2, "0")}`) },
    });
    users[s.key] = { id: user.id, membershipId: m.id };
  }
  return { group, users, tag };
}

const activeAdmins = (groupId: string) => prisma.membership.count({ where: { groupId, role: "ADMINISTRATEUR", status: "ACTIF" } });
const roleJournal = (groupId: string) => prisma.moderationJournalEntry.findMany({ where: { groupId, type: "ROLE_MODIFIE" }, orderBy: { createdAt: "asc" } });
const roleOf = async (groupId: string, userId: string) => (await prisma.membership.findUniqueOrThrow({ where: { userId_groupId: { userId, groupId } } })).role;

describe("changeMemberRole sur Postgres", () => {
  it("écrit le rôle et UNE entrée ROLE_MODIFIE sans PII, avec auteur, date, cible, avant et après", async () => {
    const { service } = build();
    const { group, users, tag } = await seedGroup([{ key: "admin", role: "ADMINISTRATEUR" }, { key: "marie", role: "MEMBRE" }]);
    const r = await service.changeMemberRole({ groupId: group.id, requestingUserId: users.admin!.id, targetUserId: users.marie!.id, role: "MODERATEUR", now });
    expect(r).toMatchObject({ ok: true, value: { previousRole: "MEMBRE", role: "MODERATEUR", changed: true } });
    expect(await roleOf(group.id, users.marie!.id)).toBe("MODERATEUR");
    const journal = await roleJournal(group.id);
    expect(journal).toHaveLength(1);
    expect(journal[0]).toMatchObject({ authorUserId: users.admin!.id, createdAt: now });
    expect(journal[0]!.resumeJson).toEqual({ userId: users.marie!.id, avant: "MEMBRE", apres: "MODERATEUR" });
    expect(JSON.stringify(journal[0]!.resumeJson)).not.toContain("example.test");
    expect(JSON.stringify(journal[0]!.resumeJson)).not.toContain(tag);
  });

  it("le même rôle demandé deux fois, en parallèle : un seul journal", async () => {
    const { service } = build();
    const { group, users } = await seedGroup([{ key: "admin", role: "ADMINISTRATEUR" }, { key: "marie", role: "MEMBRE" }]);
    const call = () => service.changeMemberRole({ groupId: group.id, requestingUserId: users.admin!.id, targetUserId: users.marie!.id, role: "MODERATEUR", now });
    const results = await Promise.all([call(), call(), call(), call()]);
    expect(results.every((x) => x.ok)).toBe(true);
    expect(results.filter((x) => x.ok && x.value.changed)).toHaveLength(1);
    expect(await roleJournal(group.id)).toHaveLength(1);
  });

  it("cible suspendue (statut ou sanction), en attente, partie : refus ; cible d'un autre groupe : introuvable", async () => {
    const { service } = build();
    const { group, users } = await seedGroup([
      { key: "admin", role: "ADMINISTRATEUR" },
      { key: "susp", role: "MEMBRE", status: "SUSPENDU" },
      { key: "attente", role: "MEMBRE", status: "EN_ATTENTE" },
      { key: "parti", role: "MEMBRE", status: "PARTI" },
      { key: "sanc", role: "MEMBRE" },
    ]);
    const other = await seedGroup([{ key: "chef", role: "ADMINISTRATEUR" }, { key: "etranger", role: "MEMBRE" }]);
    await prisma.sanction.create({
      data: { groupId: group.id, userId: users.sanc!.id, niveau: "SUSPENSION", motif: "x", dureeJours: 7, expireAt: new Date("2026-12-01T00:00:00Z"), appliedByUserId: users.admin!.id },
    });
    for (const key of ["susp", "attente", "parti", "sanc"]) {
      const r = await service.changeMemberRole({ groupId: group.id, requestingUserId: users.admin!.id, targetUserId: users[key]!.id, role: "MODERATEUR", now });
      expect(r, key).toMatchObject({ ok: false, error: "NOT_ACTIVE" });
    }
    expect(await service.changeMemberRole({ groupId: group.id, requestingUserId: users.admin!.id, targetUserId: other.users.etranger!.id, role: "MODERATEUR", now })).toMatchObject({ ok: false, error: "NOT_FOUND" });
    expect(await roleJournal(group.id)).toHaveLength(0);
  });

  it("cible en suppression de compte demandée : promotion refusée, rétrogradation permise", async () => {
    const { service } = build();
    const { group, users } = await seedGroup([{ key: "admin", role: "ADMINISTRATEUR" }, { key: "marie", role: "MODERATEUR" }]);
    await prisma.user.update({ where: { id: users.marie!.id }, data: { deletionRequestedAt: new Date("2026-10-30T00:00:00Z") } });
    expect(await service.changeMemberRole({ groupId: group.id, requestingUserId: users.admin!.id, targetUserId: users.marie!.id, role: "ADMINISTRATEUR", now })).toMatchObject({ ok: false, error: "TARGET_DELETION_PENDING" });
    expect(await service.changeMemberRole({ groupId: group.id, requestingUserId: users.admin!.id, targetUserId: users.marie!.id, role: "MEMBRE", now })).toMatchObject({ ok: true });
  });

  it("transaction unique : si le journal échoue, le rôle ne change pas (retour arrière)", async () => {
    const { groupRepo } = build();
    const { group, users } = await seedGroup([{ key: "admin", role: "ADMINISTRATEUR" }, { key: "marie", role: "MEMBRE" }]);
    await expect(
      groupRepo.runLockedRoleChange(group.id, async (tx) => {
        await tx.setRole(users.marie!.membershipId, "MODERATEUR");
        await tx.addRoleJournalEntry({ authorUserId: "auteur-qui-n-existe-pas", resumeJson: { userId: users.marie!.id, avant: "MEMBRE", apres: "MODERATEUR" }, now });
      }),
    ).rejects.toThrow();
    expect(await roleOf(group.id, users.marie!.id)).toBe("MEMBRE");
    expect(await roleJournal(group.id)).toHaveLength(0);
  });
});

describe("COURSES : jamais zéro administrateur actif", () => {
  it("rétrogradations croisées entre deux administrateurs (15 essais) : un seul aboutit, aucun deadlock", { timeout: 120_000 }, async () => {
    const { service } = build();
    for (let i = 0; i < 15; i += 1) {
      const { group, users } = await seedGroup([{ key: "a", role: "ADMINISTRATEUR" }, { key: "b", role: "ADMINISTRATEUR" }, { key: "c", role: "MEMBRE" }]);
      const results = await Promise.all([
        service.changeMemberRole({ groupId: group.id, requestingUserId: users.a!.id, targetUserId: users.b!.id, role: "MEMBRE", now }),
        service.changeMemberRole({ groupId: group.id, requestingUserId: users.b!.id, targetUserId: users.a!.id, role: "MEMBRE", now }),
      ]);
      expect(await activeAdmins(group.id), `essai ${i}`).toBe(1);
      expect(results.filter((r) => r.ok), `essai ${i}`).toHaveLength(1);
      // Le perdant a été refusé soit pour LAST_ADMIN (il a vu l'autre rétrogradé), soit pour FORBIDDEN (il n'est plus administrateur).
      const loser = results.find((r) => !r.ok);
      expect(loser && !loser.ok && ["LAST_ADMIN", "FORBIDDEN"].includes(loser.error)).toBe(true);
      expect(await roleJournal(group.id), `essai ${i}`).toHaveLength(1);
    }
  });

  it("N rétrogradations croisées entre trois administrateurs : au moins un administrateur subsiste", { timeout: 120_000 }, async () => {
    const { service } = build();
    for (let i = 0; i < 8; i += 1) {
      const { group, users } = await seedGroup([{ key: "a", role: "ADMINISTRATEUR" }, { key: "b", role: "ADMINISTRATEUR" }, { key: "c", role: "ADMINISTRATEUR" }]);
      const keys = ["a", "b", "c"] as const;
      const calls = keys.flatMap((from) =>
        keys.filter((to) => to !== from).map((to) => service.changeMemberRole({ groupId: group.id, requestingUserId: users[from]!.id, targetUserId: users[to]!.id, role: "MEMBRE", now })),
      );
      await Promise.all(calls);
      expect(await activeAdmins(group.id), `essai ${i}`).toBeGreaterThanOrEqual(1);
    }
  });

  it("rétrogradation contre départ simultanés (20 essais) : jamais zéro administrateur actif", { timeout: 120_000 }, async () => {
    const { service, groupRepo } = build();
    for (let i = 0; i < 20; i += 1) {
      const { group, users } = await seedGroup([{ key: "a", role: "ADMINISTRATEUR" }, { key: "b", role: "ADMINISTRATEUR" }, { key: "c", role: "MEMBRE" }]);
      await Promise.all([
        service.changeMemberRole({ groupId: group.id, requestingUserId: users.a!.id, targetUserId: users.b!.id, role: "MEMBRE", now }),
        groupRepo.leaveMembershipUnlessLastAdmin(users.a!.membershipId),
      ]);
      expect(await activeAdmins(group.id), `essai ${i}`).toBeGreaterThanOrEqual(1);
    }
  });

  it("rétrogradation contre anonymisation du compte de l'autre administrateur (10 essais) : le groupe garde un administrateur actif", { timeout: 120_000 }, async () => {
    const { service } = build();
    const repo = createPrismaAccountDeletionRepo(prisma);
    for (let i = 0; i < 10; i += 1) {
      const { group, users } = await seedGroup([{ key: "a", role: "ADMINISTRATEUR" }, { key: "b", role: "ADMINISTRATEUR" }, { key: "c", role: "MEMBRE" }]);
      await prisma.user.update({ where: { id: users.a!.id }, data: { deletionRequestedAt: new Date(Date.now() - DELETION_DELAY_MS - 5000) } });
      await Promise.all([
        repo.anonymize({ userId: users.a!.id, cutoff: new Date(), now: new Date() }),
        // b se rétrograde : il y a « un autre administrateur actif » (a) au moment du contrôle, ou a est déjà anonymisé et c est désigné héritier.
        service.changeMemberRole({ groupId: group.id, requestingUserId: users.b!.id, targetUserId: users.b!.id, role: "MEMBRE", now }),
      ]);
      expect(await activeAdmins(group.id), `essai ${i}`).toBeGreaterThanOrEqual(1);
    }
  });

  it("transferts simultanés vers deux cibles différentes, puis deux fois le même (10 essais) : un seul aboutit, un seul journal", { timeout: 120_000 }, async () => {
    const { service } = build();
    for (let i = 0; i < 10; i += 1) {
      const { group, users } = await seedGroup([{ key: "a", role: "ADMINISTRATEUR" }, { key: "b", role: "MEMBRE" }, { key: "c", role: "MEMBRE" }]);
      const results = await Promise.all([
        service.transferAdministration({ groupId: group.id, requestingUserId: users.a!.id, targetUserId: users.b!.id, now }),
        service.transferAdministration({ groupId: group.id, requestingUserId: users.a!.id, targetUserId: users.c!.id, now }),
        service.transferAdministration({ groupId: group.id, requestingUserId: users.a!.id, targetUserId: users.b!.id, now }),
      ]);
      expect(results.filter((r) => r.ok), `essai ${i}`).toHaveLength(1);
      expect(await activeAdmins(group.id), `essai ${i}`).toBe(1);
      expect(await roleOf(group.id, users.a!.id)).toBe("MODERATEUR");
      expect(await roleJournal(group.id), `essai ${i}`).toHaveLength(1);
    }
  });

  it("transfert contre rétrogradation de la cible par un autre administrateur : jamais zéro administrateur", { timeout: 120_000 }, async () => {
    const { service } = build();
    for (let i = 0; i < 10; i += 1) {
      const { group, users } = await seedGroup([{ key: "a", role: "ADMINISTRATEUR" }, { key: "b", role: "ADMINISTRATEUR" }, { key: "c", role: "MEMBRE" }]);
      await Promise.all([
        service.transferAdministration({ groupId: group.id, requestingUserId: users.a!.id, targetUserId: users.b!.id, now }),
        service.changeMemberRole({ groupId: group.id, requestingUserId: users.b!.id, targetUserId: users.b!.id, role: "MEMBRE", now }),
        service.changeMemberRole({ groupId: group.id, requestingUserId: users.b!.id, targetUserId: users.a!.id, role: "MEMBRE", now }),
      ]);
      expect(await activeAdmins(group.id), `essai ${i}`).toBeGreaterThanOrEqual(1);
    }
  });
});

describe("transfert d'administration sur Postgres", () => {
  it("atomique : cible administrateur, appelant modérateur, une entrée transfert:true", async () => {
    const { service, invalidated } = build();
    const { group, users } = await seedGroup([{ key: "a", role: "ADMINISTRATEUR" }, { key: "b", role: "MEMBRE" }]);
    expect(await service.transferAdministration({ groupId: group.id, requestingUserId: users.a!.id, targetUserId: users.b!.id, now })).toMatchObject({ ok: true });
    expect(await roleOf(group.id, users.b!.id)).toBe("ADMINISTRATEUR");
    expect(await roleOf(group.id, users.a!.id)).toBe("MODERATEUR");
    const journal = await roleJournal(group.id);
    expect(journal).toHaveLength(1);
    expect(journal[0]!.resumeJson).toMatchObject({ userId: users.b!.id, avant: "MEMBRE", apres: "ADMINISTRATEUR", transfert: true, auteurApres: "MODERATEUR" });
    expect(invalidated).toEqual([{ groupId: group.id, onlyUserIds: [users.b!.id, users.a!.id] }]);
  });

  it("transfert vers un administrateur existant : valide ; vers soi, un suspendu ou une personne en attente : refusé, rien n'est écrit", async () => {
    const { service } = build();
    const { group, users } = await seedGroup([
      { key: "a", role: "ADMINISTRATEUR" },
      { key: "b", role: "ADMINISTRATEUR" },
      { key: "susp", role: "MEMBRE", status: "SUSPENDU" },
      { key: "att", role: "MEMBRE", status: "EN_ATTENTE" },
    ]);
    for (const [key, error] of [["a", "SELF_TARGET"], ["susp", "NOT_ACTIVE"], ["att", "NOT_ACTIVE"]] as const) {
      expect(await service.transferAdministration({ groupId: group.id, requestingUserId: users.a!.id, targetUserId: users[key]!.id, now }), key).toMatchObject({ ok: false, error });
    }
    expect(await roleJournal(group.id)).toHaveLength(0);
    expect(await service.transferAdministration({ groupId: group.id, requestingUserId: users.a!.id, targetUserId: users.b!.id, now })).toMatchObject({ ok: true });
    expect(await activeAdmins(group.id)).toBe(1);
  });
});

describe("issue du dernier administrateur : départ et suppression de compte", () => {
  function deletionService() {
    const authRepo = createPrismaAuthRepo(prisma);
    const sessionService = createSessionService({ repo: createPrismaSessionRepo(prisma), serverKey: "test-key-0123456789abcdef0123456789" });
    const repo = createPrismaAccountDeletionRepo(prisma);
    const sent: string[] = [];
    return { repo, service: createAccountDeletionService({ repo, authRepo, sessionService, mail: { send: async (m) => void sent.push(m.to) } }) };
  }

  it("LAST_ADMIN (départ et suppression) avant transfert, puis départ ET suppression acceptés après", async () => {
    const { service } = build();
    const { service: deletion } = deletionService();
    const { group, users } = await seedGroup([{ key: "a", role: "ADMINISTRATEUR" }, { key: "b", role: "MEMBRE" }]);
    const email = (await prisma.user.findUniqueOrThrow({ where: { id: users.a!.id } })).email;
    expect(await service.leaveGroup({ groupId: group.id, userId: users.a!.id, now })).toMatchObject({ ok: false, error: "LAST_ADMIN" });
    const refused = await deletion.request({ userId: users.a!.id, sessionId: null, confirmation: email, now });
    expect(refused).toMatchObject({ ok: false, error: "LAST_ADMIN", groups: [{ id: group.id, name: group.name }] });
    await service.transferAdministration({ groupId: group.id, requestingUserId: users.a!.id, targetUserId: users.b!.id, now });
    const accepted = await deletion.request({ userId: users.a!.id, sessionId: null, confirmation: email, now });
    expect(accepted.ok).toBe(true);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: users.a!.id } })).deletionRequestedAt).not.toBeNull();
  });

  it("après transfert, l'ancien administrateur peut quitter le groupe", async () => {
    const { service } = build();
    const { group, users } = await seedGroup([{ key: "a", role: "ADMINISTRATEUR" }, { key: "b", role: "MEMBRE" }]);
    await service.transferAdministration({ groupId: group.id, requestingUserId: users.a!.id, targetUserId: users.b!.id, now });
    expect(await service.leaveGroup({ groupId: group.id, userId: users.a!.id, now })).toMatchObject({ ok: true });
    expect(await activeAdmins(group.id)).toBe(1);
  });

  it("administrateur SEUL dans son groupe : le départ est refusé (LAST_ADMIN), la suppression de compte est acceptée (aucun autre membre actif)", async () => {
    const { service } = build();
    const { service: deletion } = deletionService();
    const { group, users } = await seedGroup([{ key: "solo", role: "ADMINISTRATEUR" }]);
    const email = (await prisma.user.findUniqueOrThrow({ where: { id: users.solo!.id } })).email;
    expect(await service.leaveGroup({ groupId: group.id, userId: users.solo!.id, now })).toMatchObject({ ok: false, error: "LAST_ADMIN" });
    expect((await deletion.request({ userId: users.solo!.id, sessionId: null, confirmation: email, now })).ok).toBe(true);
  });

  it("désignation automatique de l'héritier (tranche 15) inchangée : le journal n'est pas ROLE_MODIFIE", async () => {
    const { repo } = { repo: createPrismaAccountDeletionRepo(prisma) };
    const { group, users } = await seedGroup([{ key: "a", role: "ADMINISTRATEUR" }, { key: "b", role: "MEMBRE" }]);
    await prisma.user.update({ where: { id: users.a!.id }, data: { deletionRequestedAt: new Date(Date.now() - DELETION_DELAY_MS - 5000) } });
    expect(await repo.anonymize({ userId: users.a!.id, cutoff: new Date(), now: new Date() })).toBe(true);
    expect(await roleOf(group.id, users.b!.id)).toBe("ADMINISTRATEUR");
    expect(await prisma.moderationJournalEntry.count({ where: { groupId: group.id, type: "ADMINISTRATEUR_DESIGNE_AUTO" } })).toBe(1);
    expect(await roleJournal(group.id)).toHaveLength(0);
  });
});

describe("invariant global", () => {
  it("aucun groupe créé par ces tests n'a des membres actifs mais aucun administrateur actif (hors groupes sans membre actif)", async () => {
    const rows = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT g."id" FROM "groups" g
      WHERE g."name" LIKE 'S17 %'
        AND EXISTS (SELECT 1 FROM "memberships" m WHERE m."groupId" = g."id" AND m."status" = 'ACTIF')
        AND NOT EXISTS (SELECT 1 FROM "memberships" a WHERE a."groupId" = g."id" AND a."role" = 'ADMINISTRATEUR' AND a."status" = 'ACTIF')`;
    // Les groupes dont le seul administrateur a été anonymisé sans héritier (aucun autre membre actif) n'ont pas de membre actif : exclus par la clause EXISTS.
    expect(rows).toEqual([]);
  });
});
