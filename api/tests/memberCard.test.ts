import { describe, expect, it } from "vitest";
import { createMemberCardService } from "../src/domain/memberCardService";
import { MemoryAuthRepo } from "./support/memoryAuthRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryModerationRepo } from "./support/memoryModerationRepo";

const NOW = new Date("2026-10-26T10:00:00Z");

async function setup() {
  const sanctions: never[] = [];
  const moderationRepo = new MemoryModerationRepo({ sanctions });
  const groupRepo = new MemoryGroupRepo({ sanctions });
  const authRepo = new MemoryAuthRepo();
  const service = createMemberCardService({ groupRepo, authRepo, moderationRepo });
  const group = await groupRepo.createGroup({ name: "Village" });
  const other = await groupRepo.createGroup({ name: "Autre" });
  const users: Record<string, string> = {};
  for (const [key, name, role, status] of [
    ["admin", "Alice Admin", "ADMINISTRATEUR", "ACTIF"],
    ["modo", "Maxime Modo", "MODERATEUR", "ACTIF"],
    ["marie", "Marie Dupont", "MEMBRE", "ACTIF"],
    ["paul", "Paul Martin", "MEMBRE", "ACTIF"],
    ["pending", "Pat Attente", "MEMBRE", "EN_ATTENTE"],
    ["left", "Lea Partie", "MEMBRE", "PARTI"],
    ["suspended", "Sam Suspendu", "MEMBRE", "SUSPENDU"],
  ] as const) {
    const u = await authRepo.createUser({ email: `${key}@example.test`, name });
    users[key] = u.id;
    await groupRepo.createMembership({ userId: u.id, groupId: group.id, role, status });
  }
  const stranger = await authRepo.createUser({ email: "s@example.test", name: "Sam Etranger" });
  users.stranger = stranger.id;
  await groupRepo.createMembership({ userId: stranger.id, groupId: other.id, role: "MEMBRE", status: "ACTIF" });
  return { service, groupRepo, authRepo, moderationRepo, group, other, users };
}

describe("fiche d'un membre (partie A)", () => {
  it("un membre actif voit le nom, le role dans CE groupe, la date d'arrivee ; pas de groupes en commun ni de statistiques (R-1705, R-1706)", async () => {
    const { service, group, users } = await setup();
    const r = await service.get({ groupId: group.id, targetUserId: users.marie!, requestingUserId: users.paul!, now: NOW });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({ userId: users.marie, name: "Marie Dupont", role: "MEMBRE", self: false });
    expect(r.value.membreDepuis).toBeInstanceOf(Date);
    expect(Object.keys(r.value).sort()).toEqual(["actions", "membreDepuis", "name", "principalName", "role", "sanctionsEnCours", "self", "suspended", "userId"]);
    expect(JSON.stringify(r.value)).not.toMatch(/groupes?En?Commun|contributions|votes|statist|email/i);
    expect(r.value.principalName).toBeNull();
    expect(r.value.sanctionsEnCours).toBeNull();
  });
  it("le role est celui du groupe consulte (administrateur ici, simple membre ailleurs)", async () => {
    const { service, group, users } = await setup();
    const r = await service.get({ groupId: group.id, targetUserId: users.admin!, requestingUserId: users.paul!, now: NOW });
    expect(r.ok && r.value.role).toBe("ADMINISTRATEUR");
  });
  it("le nom du groupe prime ; l'administrateur voit aussi le nom principal, jamais un membre ordinaire", async () => {
    const { service, group, users, groupRepo } = await setup();
    const m = await groupRepo.findMembership(users.marie!, group.id, NOW);
    await groupRepo.setMembershipDisplayName(m!.id, "Mimi");
    const asMember = await service.get({ groupId: group.id, targetUserId: users.marie!, requestingUserId: users.paul!, now: NOW });
    expect(asMember.ok && asMember.value).toMatchObject({ name: "Mimi", principalName: null });
    const asAdmin = await service.get({ groupId: group.id, targetUserId: users.marie!, requestingUserId: users.admin!, now: NOW });
    expect(asAdmin.ok && asAdmin.value).toMatchObject({ name: "Mimi", principalName: "Marie Dupont" });
    const asModo = await service.get({ groupId: group.id, targetUserId: users.marie!, requestingUserId: users.modo!, now: NOW });
    expect(asModo.ok && asModo.value.principalName).toBeNull();
  });
  it("actions : l'administrateur et le moderateur peuvent moderer un autre membre, jamais eux-memes ; un membre ordinaire ne peut rien moderer", async () => {
    const { service, group, users } = await setup();
    const admin = await service.get({ groupId: group.id, targetUserId: users.marie!, requestingUserId: users.admin!, now: NOW });
    expect(admin.ok && admin.value.actions).toEqual({ canModerate: true, canSuspendOrExclude: true });
    const modo = await service.get({ groupId: group.id, targetUserId: users.marie!, requestingUserId: users.modo!, now: NOW });
    expect(modo.ok && modo.value.actions).toEqual({ canModerate: true, canSuspendOrExclude: false });
    const member = await service.get({ groupId: group.id, targetUserId: users.marie!, requestingUserId: users.paul!, now: NOW });
    expect(member.ok && member.value.actions).toEqual({ canModerate: false, canSuspendOrExclude: false });
    const self = await service.get({ groupId: group.id, targetUserId: users.admin!, requestingUserId: users.admin!, now: NOW });
    expect(self.ok && self.value).toMatchObject({ self: true, actions: { canModerate: false, canSuspendOrExclude: false } });
  });
  it("permissions negatives : un non-membre, un membre en attente, un ancien membre ne voient rien (403)", async () => {
    const { service, group, users } = await setup();
    for (const who of ["stranger", "pending", "left"]) {
      const r = await service.get({ groupId: group.id, targetUserId: users.marie!, requestingUserId: users[who]!, now: NOW });
      expect(r.ok, who).toBe(false);
      if (!r.ok) expect(r.error).toBe("FORBIDDEN");
    }
  });
  it("un membre suspendu (sanction en cours) ne voit rien", async () => {
    const { service, group, users, moderationRepo } = await setup();
    await moderationRepo.createSanction({ groupId: group.id, userId: users.paul!, niveau: "SUSPENSION", motif: "x", dureeJours: 7, sujetId: null, expireAt: new Date("2026-11-02T10:00:00Z"), appliedByUserId: users.admin!, now: NOW });
    const r = await service.get({ groupId: group.id, targetUserId: users.marie!, requestingUserId: users.paul!, now: NOW });
    expect(r.ok).toBe(false);
  });
  it("cibles sans fiche (404) : demande en attente, ancien membre, autre groupe, inconnu, compte supprime", async () => {
    const { service, group, users, authRepo } = await setup();
    for (const target of [users.pending!, users.left!, users.stranger!, "inconnu"]) {
      const r = await service.get({ groupId: group.id, targetUserId: target, requestingUserId: users.paul!, now: NOW });
      expect(r.ok, target).toBe(false);
      if (!r.ok) expect(r.error).toBe("NOT_FOUND");
    }
    const user = await authRepo.findUserById(users.marie!);
    if (user) user.deletedAt = NOW;
    const gone = await service.get({ groupId: group.id, targetUserId: users.marie!, requestingUserId: users.paul!, now: NOW });
    expect(gone.ok).toBe(false);
    if (!gone.ok) expect(gone.error).toBe("NOT_FOUND");
  });
  it("les sanctions en cours ne sont visibles que des administrateurs et moderateurs", async () => {
    const { service, group, users, moderationRepo } = await setup();
    await moderationRepo.createSanction({ groupId: group.id, userId: users.marie!, niveau: "AVERTISSEMENT", motif: "secret du motif", dureeJours: null, sujetId: null, expireAt: null, appliedByUserId: users.admin!, now: NOW });
    const asAdmin = await service.get({ groupId: group.id, targetUserId: users.marie!, requestingUserId: users.admin!, now: NOW });
    expect(asAdmin.ok && asAdmin.value.sanctionsEnCours).toEqual([{ niveau: "AVERTISSEMENT", expireAt: null }]);
    expect(JSON.stringify(asAdmin)).not.toContain("secret du motif");
    const asMember = await service.get({ groupId: group.id, targetUserId: users.marie!, requestingUserId: users.paul!, now: NOW });
    expect(asMember.ok && asMember.value.sanctionsEnCours).toBeNull();
  });
  it("un suspendu cible garde une fiche (sans statut visible d'un membre ordinaire)", async () => {
    const { service, group, users } = await setup();
    const r = await service.get({ groupId: group.id, targetUserId: users.suspended!, requestingUserId: users.paul!, now: NOW });
    expect(r.ok).toBe(true);
    expect(JSON.stringify(r)).not.toMatch(/SUSPEN/);
  });
});
