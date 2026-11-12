import { describe, expect, it } from "vitest";
import { createGroupService } from "../src/domain/groupService";
import type { HomeInvalidator } from "../src/domain/homeInvalidation";
import type { MembershipRole, MembershipStatus } from "../src/domain/types";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryModerationRepo } from "./support/memoryModerationRepo";

/** Tranche 17 : changement de rôle et transfert d'administration (service de domaine sur dépôts mémoire). */
const now = new Date("2026-11-01T10:00:00Z");

async function setup() {
  const moderationRepo = new MemoryModerationRepo();
  const repo = new MemoryGroupRepo({ sanctions: moderationRepo.sanctions, journal: moderationRepo.journal });
  const invalidations: Array<{ groupId: string; onlyUserIds?: string[] }> = [];
  const homeInvalidator: HomeInvalidator = { invalidate: async (i) => void invalidations.push({ groupId: i.groupId, onlyUserIds: i.onlyUserIds }) };
  const service = createGroupService({ repo, moderationRepo, homeInvalidator });
  const created = await service.createGroup({ userId: "admin", name: "Village du Lac" });
  if (!created.ok) throw new Error("setup");
  const groupId = created.value.group.id;
  const add = (userId: string, role: MembershipRole, status: MembershipStatus = "ACTIF") => repo.createMembership({ userId, groupId, role, status });
  return { repo, service, moderationRepo, invalidations, groupId, add };
}

const roleOf = (repo: MemoryGroupRepo, userId: string) => repo.memberships.find((m) => m.userId === userId)?.role;

describe("changeMemberRole", () => {
  it("promeut un membre en modérateur, écrit une seule entrée de journal sans PII, invalide l'accueil de l'intéressé", async () => {
    const { repo, service, moderationRepo, invalidations, groupId, add } = await setup();
    await add("marie", "MEMBRE");
    const result = await service.changeMemberRole({ groupId, requestingUserId: "admin", targetUserId: "marie", role: "MODERATEUR", now });
    expect(result).toEqual({ ok: true, value: { userId: "marie", role: "MODERATEUR", previousRole: "MEMBRE", changed: true } });
    expect(roleOf(repo, "marie")).toBe("MODERATEUR");
    expect(moderationRepo.journal).toHaveLength(1);
    expect(moderationRepo.journal[0]).toMatchObject({ groupId, type: "ROLE_MODIFIE", authorUserId: "admin", createdAt: now });
    expect(moderationRepo.journal[0]?.resumeJson).toEqual({ userId: "marie", avant: "MEMBRE", apres: "MODERATEUR" });
    expect(invalidations).toEqual([{ groupId, onlyUserIds: ["marie", "admin"] }]);
  });

  it("idempotent : le rôle déjà tenu donne un succès sans écriture, sans journal, sans invalidation", async () => {
    const { service, moderationRepo, invalidations, groupId, add } = await setup();
    await add("marie", "MODERATEUR");
    const result = await service.changeMemberRole({ groupId, requestingUserId: "admin", targetUserId: "marie", role: "MODERATEUR", now });
    expect(result).toEqual({ ok: true, value: { userId: "marie", role: "MODERATEUR", previousRole: "MODERATEUR", changed: false } });
    expect(moderationRepo.journal).toHaveLength(0);
    expect(invalidations).toHaveLength(0);
  });

  it("deux appels identiques en parallèle : un seul journal", async () => {
    const { service, moderationRepo, groupId, add } = await setup();
    await add("marie", "MEMBRE");
    const call = () => service.changeMemberRole({ groupId, requestingUserId: "admin", targetUserId: "marie", role: "MODERATEUR", now });
    const [a, b] = await Promise.all([call(), call()]);
    expect(a.ok && b.ok).toBe(true);
    expect(moderationRepo.journal).toHaveLength(1);
  });

  it("seul un administrateur actif : modérateur, membre, suspendu (statut ou sanction), en attente, parti, non-membre = FORBIDDEN, rien n'est écrit", async () => {
    const { repo, service, moderationRepo, groupId, add } = await setup();
    await add("marie", "MEMBRE");
    await add("modo", "MODERATEUR");
    await add("simple", "MEMBRE");
    await add("susp", "ADMINISTRATEUR", "SUSPENDU");
    await add("attente", "MEMBRE", "EN_ATTENTE");
    await add("parti", "ADMINISTRATEUR", "PARTI");
    await add("sanctionne", "ADMINISTRATEUR");
    moderationRepo.sanctions.push({
      id: "s1", userId: "sanctionne", groupId, niveau: "SUSPENSION", sujetId: null, expireAt: new Date("2026-12-01T00:00:00Z"),
    } as (typeof moderationRepo.sanctions)[number]);
    for (const actor of ["modo", "simple", "susp", "attente", "parti", "sanctionne", "inconnu"]) {
      const r = await service.changeMemberRole({ groupId, requestingUserId: actor, targetUserId: "marie", role: "ADMINISTRATEUR", now });
      expect(r.ok, actor).toBe(false);
      if (!r.ok) expect(r.error, actor).toBe("FORBIDDEN");
    }
    expect(roleOf(repo, "marie")).toBe("MEMBRE");
    expect(moderationRepo.journal).toHaveLength(0);
  });

  it("un groupe inconnu est refusé comme un non-membre (FORBIDDEN, même message)", async () => {
    const { service, groupId } = await setup();
    const known = await service.changeMemberRole({ groupId, requestingUserId: "nobody", targetUserId: "x", role: "MEMBRE", now });
    const unknown = await service.changeMemberRole({ groupId: "g-inconnu", requestingUserId: "admin", targetUserId: "x", role: "MEMBRE", now });
    expect(known).toEqual(unknown);
  });

  it("cible inconnue ou d'un autre groupe : NOT_FOUND ; cible non active : NOT_ACTIVE", async () => {
    const { repo, service, groupId, add } = await setup();
    const other = await repo.createGroup({ name: "Autre" });
    await repo.createMembership({ userId: "etranger", groupId: other.id, role: "MEMBRE", status: "ACTIF" });
    expect(await service.changeMemberRole({ groupId, requestingUserId: "admin", targetUserId: "personne", role: "MEMBRE", now })).toMatchObject({ ok: false, error: "NOT_FOUND" });
    expect(await service.changeMemberRole({ groupId, requestingUserId: "admin", targetUserId: "etranger", role: "MODERATEUR", now })).toMatchObject({ ok: false, error: "NOT_FOUND" });
    for (const status of ["SUSPENDU", "EN_ATTENTE", "PARTI", "INVITE"] as const) {
      await add(`u-${status}`, "MEMBRE", status);
      expect(await service.changeMemberRole({ groupId, requestingUserId: "admin", targetUserId: `u-${status}`, role: "MODERATEUR", now }), status).toMatchObject({ ok: false, error: "NOT_ACTIVE" });
    }
    expect(roleOf(repo, "etranger")).toBe("MEMBRE");
  });

  it("une cible sous suspension par sanction est NOT_ACTIVE", async () => {
    const { service, moderationRepo, groupId, add } = await setup();
    await add("marie", "MEMBRE");
    moderationRepo.sanctions.push({ id: "s1", userId: "marie", groupId, niveau: "SUSPENSION", sujetId: null, expireAt: new Date("2026-12-01T00:00:00Z") } as (typeof moderationRepo.sanctions)[number]);
    expect(await service.changeMemberRole({ groupId, requestingUserId: "admin", targetUserId: "marie", role: "MODERATEUR", now })).toMatchObject({ ok: false, error: "NOT_ACTIVE" });
  });

  it("R-03 : le seul administrateur ne peut pas se rétrograder (LAST_ADMIN) ; avec un autre administrateur actif il le peut", async () => {
    const { repo, service, moderationRepo, groupId, add } = await setup();
    await add("marie", "MEMBRE");
    const refused = await service.changeMemberRole({ groupId, requestingUserId: "admin", targetUserId: "admin", role: "MODERATEUR", now });
    expect(refused).toMatchObject({ ok: false, error: "LAST_ADMIN" });
    expect(roleOf(repo, "admin")).toBe("ADMINISTRATEUR");
    expect(moderationRepo.journal).toHaveLength(0);
    // Un autre administrateur SUSPENDU ou parti ne compte pas.
    await add("susp", "ADMINISTRATEUR", "SUSPENDU");
    await add("parti", "ADMINISTRATEUR", "PARTI");
    expect(await service.changeMemberRole({ groupId, requestingUserId: "admin", targetUserId: "admin", role: "MEMBRE", now })).toMatchObject({ ok: false, error: "LAST_ADMIN" });
    await service.changeMemberRole({ groupId, requestingUserId: "admin", targetUserId: "marie", role: "ADMINISTRATEUR", now });
    expect(await service.changeMemberRole({ groupId, requestingUserId: "admin", targetUserId: "admin", role: "MODERATEUR", now })).toMatchObject({ ok: true });
    expect(roleOf(repo, "admin")).toBe("MODERATEUR");
    expect(repo.memberships.filter((m) => m.role === "ADMINISTRATEUR" && m.status === "ACTIF")).toHaveLength(1);
  });

  it("deux administrateurs qui se rétrogradent simultanément : l'un des deux reste administrateur", async () => {
    const { repo, service, groupId, add } = await setup();
    await add("bob", "ADMINISTRATEUR");
    const results = await Promise.all([
      service.changeMemberRole({ groupId, requestingUserId: "admin", targetUserId: "bob", role: "MEMBRE", now }),
      service.changeMemberRole({ groupId, requestingUserId: "bob", targetUserId: "admin", role: "MEMBRE", now }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(repo.memberships.filter((m) => m.role === "ADMINISTRATEUR")).toHaveLength(1);
  });

  it("cible en suppression de compte : promotion en administrateur refusée, rétrogradation permise", async () => {
    const { repo, service, groupId, add } = await setup();
    await add("marie", "MODERATEUR");
    repo.deletionPendingUserIds.add("marie");
    expect(await service.changeMemberRole({ groupId, requestingUserId: "admin", targetUserId: "marie", role: "ADMINISTRATEUR", now })).toMatchObject({ ok: false, error: "TARGET_DELETION_PENDING" });
    expect(await service.changeMemberRole({ groupId, requestingUserId: "admin", targetUserId: "marie", role: "MEMBRE", now })).toMatchObject({ ok: true });
  });

  it("si l'écriture du journal échoue, le rôle ne change pas (transaction unique)", async () => {
    const { repo, service, moderationRepo, groupId, add } = await setup();
    await add("marie", "MEMBRE");
    const original = repo.runLockedRoleChange.bind(repo);
    repo.runLockedRoleChange = (g, fn) =>
      original(g, (tx) => fn({ ...tx, addRoleJournalEntry: async () => { throw new Error("journal indisponible"); } }));
    await expect(service.changeMemberRole({ groupId, requestingUserId: "admin", targetUserId: "marie", role: "MODERATEUR", now })).rejects.toThrow("journal indisponible");
    expect(roleOf(repo, "marie")).toBe("MEMBRE");
    expect(moderationRepo.journal).toHaveLength(0);
  });

  it("aucune adresse ni aucun nom dans le résumé du journal (clés exactes)", async () => {
    const { service, moderationRepo, groupId, add } = await setup();
    await add("marie", "MEMBRE");
    await service.changeMemberRole({ groupId, requestingUserId: "admin", targetUserId: "marie", role: "ADMINISTRATEUR", now });
    expect(Object.keys(moderationRepo.journal[0]?.resumeJson ?? {}).sort()).toEqual(["apres", "avant", "userId"]);
  });
});

describe("transferAdministration", () => {
  it("la cible devient administrateur, l'appelant modérateur, une seule entrée de journal (transfert: true)", async () => {
    const { repo, service, moderationRepo, invalidations, groupId, add } = await setup();
    await add("marie", "MEMBRE");
    const result = await service.transferAdministration({ groupId, requestingUserId: "admin", targetUserId: "marie", now });
    expect(result).toEqual({ ok: true, value: { userId: "marie", previousRole: "MEMBRE", formerAdministratorRole: "MODERATEUR" } });
    expect(roleOf(repo, "marie")).toBe("ADMINISTRATEUR");
    expect(roleOf(repo, "admin")).toBe("MODERATEUR");
    expect(moderationRepo.journal).toHaveLength(1);
    expect(moderationRepo.journal[0]?.resumeJson).toEqual({
      userId: "marie", avant: "MEMBRE", apres: "ADMINISTRATEUR", transfert: true, auteurAvant: "ADMINISTRATEUR", auteurApres: "MODERATEUR",
    });
    expect(invalidations).toEqual([{ groupId, onlyUserIds: ["marie", "admin"] }]);
  });

  it("refus typés : cible = soi, cible inconnue, cible non active, appelant non administrateur", async () => {
    const { repo, service, groupId, add } = await setup();
    await add("modo", "MODERATEUR");
    await add("attente", "MEMBRE", "EN_ATTENTE");
    expect(await service.transferAdministration({ groupId, requestingUserId: "admin", targetUserId: "admin", now })).toMatchObject({ ok: false, error: "SELF_TARGET" });
    expect(await service.transferAdministration({ groupId, requestingUserId: "admin", targetUserId: "personne", now })).toMatchObject({ ok: false, error: "NOT_FOUND" });
    expect(await service.transferAdministration({ groupId, requestingUserId: "admin", targetUserId: "attente", now })).toMatchObject({ ok: false, error: "NOT_ACTIVE" });
    expect(await service.transferAdministration({ groupId, requestingUserId: "modo", targetUserId: "admin", now })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(roleOf(repo, "admin")).toBe("ADMINISTRATEUR");
  });

  it("cible en suppression de compte : refusée ; déjà administrateur : le transfert reste valide, l'appelant se retire", async () => {
    const { repo, service, groupId, add } = await setup();
    await add("marie", "MEMBRE");
    await add("bob", "ADMINISTRATEUR");
    repo.deletionPendingUserIds.add("marie");
    expect(await service.transferAdministration({ groupId, requestingUserId: "admin", targetUserId: "marie", now })).toMatchObject({ ok: false, error: "TARGET_DELETION_PENDING" });
    expect(await service.transferAdministration({ groupId, requestingUserId: "admin", targetUserId: "bob", now })).toMatchObject({ ok: true, value: { previousRole: "ADMINISTRATEUR" } });
    expect(roleOf(repo, "admin")).toBe("MODERATEUR");
    expect(roleOf(repo, "bob")).toBe("ADMINISTRATEUR");
  });

  it("deux transferts simultanés vers deux cibles : un seul aboutit, il reste exactement les administrateurs attendus, un seul journal", async () => {
    const { repo, service, moderationRepo, groupId, add } = await setup();
    await add("marie", "MEMBRE");
    await add("paul", "MEMBRE");
    const results = await Promise.all([
      service.transferAdministration({ groupId, requestingUserId: "admin", targetUserId: "marie", now }),
      service.transferAdministration({ groupId, requestingUserId: "admin", targetUserId: "paul", now }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(repo.memberships.filter((m) => m.role === "ADMINISTRATEUR" && m.status === "ACTIF")).toHaveLength(1);
    expect(moderationRepo.journal).toHaveLength(1);
  });

  it("l'ancien administrateur peut ensuite quitter le groupe", async () => {
    const { service, groupId, add } = await setup();
    await add("marie", "MEMBRE");
    expect(await service.leaveGroup({ groupId, userId: "admin", now })).toMatchObject({ ok: false, error: "LAST_ADMIN" });
    await service.transferAdministration({ groupId, requestingUserId: "admin", targetUserId: "marie", now });
    expect(await service.leaveGroup({ groupId, userId: "admin", now })).toMatchObject({ ok: true });
  });
});
