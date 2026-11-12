import { describe, expect, it } from "vitest";
import { createGroupService } from "../src/domain/groupService";
import { ROLE_REFUSAL_MESSAGES } from "../src/domain/rolePolicy";
import { buildAppHarness } from "./support/appHarness";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryModerationRepo } from "./support/memoryModerationRepo";

const now = new Date("2026-11-01T10:00:00Z");

describe("perdant d'une course : message clair", () => {
  it("un administrateur dont les droits changent entre le contrôle et le verrou reçoit « droits changés », pas le refus générique", async () => {
    const moderationRepo = new MemoryModerationRepo();
    const repo = new MemoryGroupRepo({ sanctions: moderationRepo.sanctions, journal: moderationRepo.journal });
    const service = createGroupService({ repo, moderationRepo });
    const created = await service.createGroup({ userId: "a", name: "G" });
    if (!created.ok) throw new Error("setup");
    const groupId = created.value.group.id;
    await repo.createMembership({ userId: "b", groupId, role: "ADMINISTRATEUR", status: "ACTIF" });
    // « a » est rétrogradé par « b » juste après le contrôle d'entrée de « a » : on simule en rétrogradant dans runLockedRoleChange.
    const original = repo.runLockedRoleChange.bind(repo);
    repo.runLockedRoleChange = (g, fn) =>
      original(g, async (tx) => {
        const m = await tx.findMembershipByUser("a");
        if (m) await tx.setRole(m.id, "MEMBRE");
        return fn(tx);
      });
    const r = await service.changeMemberRole({ groupId, requestingUserId: "a", targetUserId: "b", role: "MEMBRE", now });
    expect(r).toMatchObject({ ok: false, error: "FORBIDDEN", message: ROLE_REFUSAL_MESSAGES.RIGHTS_CHANGED });
    expect(ROLE_REFUSAL_MESSAGES.RIGHTS_CHANGED).toContain("rechargez la page");
    const am = repo.memberships.find((m) => m.userId === "a");
    if (am) am.role = "ADMINISTRATEUR";
    const t = await service.transferAdministration({ groupId, requestingUserId: "a", targetUserId: "b", now });
    expect(t).toMatchObject({ ok: false, message: ROLE_REFUSAL_MESSAGES.RIGHTS_CHANGED });
  });
});

describe("message de promotion refusée", () => {
  it("le texte public ne révèle rien de la suppression de compte", () => {
    expect(ROLE_REFUSAL_MESSAGES.TARGET_DELETION_PENDING).toBe("Cette personne ne peut pas devenir administrateur pour le moment.");
    expect(ROLE_REFUSAL_MESSAGES.TARGET_DELETION_PENDING).not.toMatch(/suppression|compte/i);
  });
});

describe("verrou de groupe tenu trop longtemps", () => {
  it("un délai de transaction (P2028) donne 503 BUSY avec Retry-After, jamais 500", async () => {
    const harness = buildAppHarness();
    const { authRepo, groupRepo } = harness.repos;
    const group = await groupRepo.createGroup({ name: "G" });
    const admin = await authRepo.createUser({ email: "a@example.test", name: "a" });
    const marie = await authRepo.createUser({ email: "m@example.test", name: "m" });
    await groupRepo.createMembership({ userId: admin.id, groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
    await groupRepo.createMembership({ userId: marie.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });
    groupRepo.runLockedRoleChange = async () => {
      throw Object.assign(new Error("Transaction already closed"), { code: "P2028" });
    };
    const cookie = await harness.cookieFor(admin.id);
    const res = await harness.app.request(`/groups/${group.id}/members/${marie.id}/role`, {
      method: "PATCH",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ role: "MODERATEUR" }),
    });
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("2");
    expect(((await res.json()) as { error: string }).error).toBe("BUSY");
    const tr = await harness.app.request(`/groups/${group.id}/transfer-administration`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ userId: marie.id }),
    });
    expect(tr.status).toBe(503);
  });
});

describe("suspension visible pour l'interface (participants et fiche)", () => {
  it("participants : suspended vrai pour une suspension en cours seulement ; fiche : suspended", async () => {
    const harness = buildAppHarness();
    const { authRepo, groupRepo, moderationRepo } = harness.repos;
    const group = await groupRepo.createGroup({ name: "G" });
    const make = async (key: string, role: "ADMINISTRATEUR" | "MEMBRE") => {
      const u = await authRepo.createUser({ email: `${key}@example.test`, name: key });
      await groupRepo.createMembership({ userId: u.id, groupId: group.id, role, status: "ACTIF" });
      return u;
    };
    const a = await make("a", "ADMINISTRATEUR");
    const b = await make("b", "ADMINISTRATEUR");
    const c = await make("c", "MEMBRE");
    const base = { groupId: group.id, niveau: "SUSPENSION" as const, motif: "m", dureeJours: 7, sujetId: null, appliedByUserId: a.id, createdAt: new Date() };
    await moderationRepo.createSanction({ ...base, userId: b.id, expireAt: new Date(Date.now() + 86_400_000), now: new Date() });
    await moderationRepo.createSanction({ ...base, userId: c.id, expireAt: new Date(Date.now() - 86_400_000), now: new Date() });
    const cookie = await harness.cookieFor(a.id);
    const list = (await (await harness.app.request(`/groups/${group.id}/participants`, { headers: { cookie } })).json()) as Array<{ userId: string; suspended: boolean }>;
    expect(Object.fromEntries(list.map((p) => [p.userId, p.suspended]))).toEqual({ [a.id]: false, [b.id]: true, [c.id]: false });
    const card = (await (await harness.app.request(`/groups/${group.id}/members/${b.id}/fiche`, { headers: { cookie } })).json()) as { suspended: boolean };
    expect(card.suspended).toBe(true);
    const card2 = (await (await harness.app.request(`/groups/${group.id}/members/${c.id}/fiche`, { headers: { cookie } })).json()) as { suspended: boolean };
    expect(card2.suspended).toBe(false);
  });
});
