import { describe, expect, it } from "vitest";
import { createGroupService } from "../src/domain/groupService";
import { createProfileService } from "../src/domain/profileService";
import { resolveMemberNames } from "../src/domain/memberNames";
import { MemoryAuthRepo } from "./support/memoryAuthRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemoryModerationRepo } from "./support/memoryModerationRepo";

const NOW = new Date("2026-10-26T10:00:00Z");

async function setup() {
  const groupRepo = new MemoryGroupRepo();
  const authRepo = new MemoryAuthRepo();
  const moderationRepo = new MemoryModerationRepo();
  const groupService = createGroupService({ repo: groupRepo, moderationRepo });
  const profile = createProfileService({ authRepo, groupRepo });
  const admin = await authRepo.createUser({ email: "admin@example.test", name: "Alice Durand" });
  const marie = await authRepo.createUser({ email: "marie@example.test", name: "Marie Dupont" });
  const outsider = await authRepo.createUser({ email: "out@example.test", name: "Olivier Dehors" });
  const created = await groupService.createGroup({ userId: admin.id, name: "Village de Saint-X" });
  if (!created.ok) throw new Error("setup");
  const group = created.value.group;
  const mMarie = await groupRepo.createMembership({ userId: marie.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  return { groupRepo, authRepo, moderationRepo, groupService, profile, admin, marie, outsider, group, mMarie };
}

describe("nom principal (R-1300)", () => {
  it("modifie le nom du profil, nettoye des espaces", async () => {
    const { profile, marie, authRepo } = await setup();
    const r = await profile.updateName({ userId: marie.id, name: "  Marie D.  " });
    expect(r.ok).toBe(true);
    expect((await authRepo.findUserById(marie.id))?.name).toBe("Marie D.");
  });
  it("refuse un nom reserve, un nom avec caractere bidi, un nom vide ou trop long", async () => {
    const { profile, marie } = await setup();
    for (const bad of ["Membre anonyme", "‮Marie", "   ", "x".repeat(81), "marie@example.test"]) {
      const r = await profile.updateName({ userId: marie.id, name: bad });
      expect(r.ok, bad).toBe(false);
      if (!r.ok) expect(r.error).toBe("INVALID_NAME");
    }
  });
  it("un compte supprime ne peut plus changer de nom", async () => {
    const { profile, marie, authRepo } = await setup();
    const user = await authRepo.findUserById(marie.id);
    if (user) user.deletedAt = NOW;
    const r = await profile.updateName({ userId: marie.id, name: "Autre" });
    expect(r.ok).toBe(false);
  });
});

describe("nom par groupe (R-1301 a R-1304)", () => {
  it("un membre actif choisit un surnom dans son groupe ; il est prioritaire sur le nom principal", async () => {
    const { profile, marie, group, groupRepo, authRepo } = await setup();
    const r = await profile.setGroupName({ userId: marie.id, groupId: group.id, name: "Mimi", now: NOW });
    expect(r.ok).toBe(true);
    const names = await resolveMemberNames({ groupRepo, authRepo }, group.id, [marie.id]);
    expect(names.get(marie.id)).toEqual({ name: "Mimi", principalName: "Marie Dupont" });
  });
  it("effacer le surnom restitue le nom principal", async () => {
    const { profile, marie, group, groupRepo, authRepo } = await setup();
    await profile.setGroupName({ userId: marie.id, groupId: group.id, name: "Mimi", now: NOW });
    const r = await profile.setGroupName({ userId: marie.id, groupId: group.id, name: null, now: NOW });
    expect(r.ok).toBe(true);
    expect((await resolveMemberNames({ groupRepo, authRepo }, group.id, [marie.id])).get(marie.id)?.name).toBe("Marie Dupont");
  });
  it("le nom d'un groupe n'affecte pas un autre groupe", async () => {
    const { profile, marie, group, groupRepo, authRepo, groupService, admin } = await setup();
    const other = await groupService.createGroup({ userId: admin.id, name: "Autre groupe" });
    if (!other.ok) throw new Error("setup");
    await groupRepo.createMembership({ userId: marie.id, groupId: other.value.group.id, role: "MEMBRE", status: "ACTIF" });
    await profile.setGroupName({ userId: marie.id, groupId: group.id, name: "Mimi", now: NOW });
    expect((await resolveMemberNames({ groupRepo, authRepo }, other.value.group.id, [marie.id])).get(marie.id)?.name).toBe("Marie Dupont");
  });
  it("interdit si le groupe exige nom et prenom (R-1302) et le reglage efface les surnoms existants", async () => {
    const { profile, marie, group, groupService, admin, groupRepo, authRepo } = await setup();
    await profile.setGroupName({ userId: marie.id, groupId: group.id, name: "Mimi", now: NOW });
    const set = await groupService.updateNomPrenomExiges({ groupId: group.id, requestingUserId: admin.id, value: true, now: NOW });
    expect(set.ok).toBe(true);
    expect((await resolveMemberNames({ groupRepo, authRepo }, group.id, [marie.id])).get(marie.id)?.name).toBe("Marie Dupont");
    const r = await profile.setGroupName({ userId: marie.id, groupId: group.id, name: "Mimi", now: NOW });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("FULL_NAME_REQUIRED");
    // l'effacement reste possible
    expect((await profile.setGroupName({ userId: marie.id, groupId: group.id, name: null, now: NOW })).ok).toBe(true);
  });
  it("le reglage est reserve aux administrateurs et inscrit au journal (R-1240)", async () => {
    const { groupService, marie, group, admin, moderationRepo } = await setup();
    const denied = await groupService.updateNomPrenomExiges({ groupId: group.id, requestingUserId: marie.id, value: true, now: NOW });
    expect(denied.ok).toBe(false);
    await groupService.updateNomPrenomExiges({ groupId: group.id, requestingUserId: admin.id, value: true, now: NOW });
    expect(moderationRepo.journal.at(-1)?.resumeJson).toMatchObject({ parametre: "nomPrenomExiges", avant: false, apres: true });
  });
  it("refus pour un non-membre, un membre en attente ; nom invalide refuse", async () => {
    const { profile, outsider, group, groupRepo, authRepo } = await setup();
    expect((await profile.setGroupName({ userId: outsider.id, groupId: group.id, name: "Zed", now: NOW })).ok).toBe(false);
    const pending = await authRepo.createUser({ email: "p@example.test", name: "Pat" });
    await groupRepo.createMembership({ userId: pending.id, groupId: group.id, role: "MEMBRE", status: "EN_ATTENTE" });
    const r = await profile.setGroupName({ userId: pending.id, groupId: group.id, name: "Zed", now: NOW });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("FORBIDDEN");
    const { profile: p2, marie, group: g2 } = await setup();
    const bad = await p2.setGroupName({ userId: marie.id, groupId: g2.id, name: "Un membre", now: NOW });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toBe("INVALID_NAME");
  });
  it("le nom principal accompagne le nom choisi (visible des seuls administrateurs cote route)", async () => {
    const { profile, marie, group, groupRepo, authRepo } = await setup();
    await profile.setGroupName({ userId: marie.id, groupId: group.id, name: "Mimi", now: NOW });
    const entry = (await resolveMemberNames({ groupRepo, authRepo }, group.id, [marie.id])).get(marie.id);
    expect(entry?.name).toBe("Mimi");
    expect(entry?.principalName).toBe("Marie Dupont");
  });
  it("listGroupNames rend les groupes actifs de la personne avec l'exigence du groupe", async () => {
    const { profile, marie, group } = await setup();
    await profile.setGroupName({ userId: marie.id, groupId: group.id, name: "Mimi", now: NOW });
    const list = await profile.listGroupNames({ userId: marie.id, now: NOW });
    expect(list).toEqual([{ groupId: group.id, groupName: "Village de Saint-X", displayName: "Mimi", nomPrenomExiges: false }]);
  });
});

describe("usurpation : un nom egal a celui d'un autre membre est refuse", () => {
  it("nom de groupe identique au nom principal d'un autre membre, avec homoglyphe cyrillique, casse ou accents", async () => {
    const { profile, marie, group } = await setup();
    for (const bad of ["Alice Durand", "alice durand", "Аlice Durand", "Аlісе Durand", "Alîce Durand"]) {
      const r = await profile.setGroupName({ userId: marie.id, groupId: group.id, name: bad, now: NOW });
      expect(r.ok, bad).toBe(false);
      if (!r.ok) expect(r.error).toBe("NAME_TAKEN");
    }
    expect((await profile.setGroupName({ userId: marie.id, groupId: group.id, name: "Alice D.", now: NOW })).ok).toBe(true);
  });
  it("egal au nom CHOISI par un autre membre dans ce groupe", async () => {
    const { profile, marie, admin, group } = await setup();
    await profile.setGroupName({ userId: admin.id, groupId: group.id, name: "La Cheffe", now: NOW });
    const r = await profile.setGroupName({ userId: marie.id, groupId: group.id, name: "la cheffe", now: NOW });
    expect(r.ok).toBe(false);
  });
  it("nom principal : refuse le nom d'un membre d'un de ses groupes, accepte un nom libre ; garder son propre nom reste possible", async () => {
    const { profile, marie } = await setup();
    const taken = await profile.updateName({ userId: marie.id, name: "Alice  DURAND" });
    expect(taken.ok).toBe(false);
    if (!taken.ok) expect(taken.error).toBe("NAME_TAKEN");
    expect((await profile.updateName({ userId: marie.id, name: "Marie Dupont" })).ok).toBe(true);
    expect((await profile.updateName({ userId: marie.id, name: "Marie Durand" })).ok).toBe(true);
  });
  it("le meme nom dans un groupe ou la personne n'est pas membre n'est pas un conflit", async () => {
    const { profile, marie, groupService, authRepo } = await setup();
    const stranger = await authRepo.createUser({ email: "z@example.test", name: "Zoe Ailleurs" });
    await groupService.createGroup({ userId: stranger.id, name: "Autre" });
    expect((await profile.updateName({ userId: marie.id, name: "Zoe Ailleurs" })).ok).toBe(true);
  });
});

describe("course sur l'unicite des noms", () => {
  it("deux membres choisissent « Zorglub Neuf » et « zorglub  neuf » en parallele : un seul gagne (nom par groupe)", async () => {
    const { profile, marie, authRepo, groupRepo, group } = await setup();
    const paul = await authRepo.createUser({ email: "paul@example.test", name: "Paul Martin" });
    await groupRepo.createMembership({ userId: paul.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });
    for (let i = 0; i < 5; i += 1) {
      const [a, b] = await Promise.all([
        profile.setGroupName({ userId: marie.id, groupId: group.id, name: `Zorglub Neuf${i}`, now: NOW }),
        profile.setGroupName({ userId: paul.id, groupId: group.id, name: `zorglub  neuf${i}`, now: NOW }),
      ]);
      expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
      await profile.setGroupName({ userId: marie.id, groupId: group.id, name: null, now: NOW });
      await profile.setGroupName({ userId: paul.id, groupId: group.id, name: null, now: NOW });
    }
  });
  it("nom principal et nom de groupe simultanes qui se confondent : un seul gagne", async () => {
    const { profile, marie, authRepo, groupRepo, group } = await setup();
    const paul = await authRepo.createUser({ email: "paul@example.test", name: "Paul Martin" });
    await groupRepo.createMembership({ userId: paul.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });
    const [a, b] = await Promise.all([profile.updateName({ userId: marie.id, name: "Nom Unique" }), profile.setGroupName({ userId: paul.id, groupId: group.id, name: "nom  unique", now: NOW })]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
  });
});
