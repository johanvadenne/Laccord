import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { resolveMemberNames } from "../src/domain/memberNames";
import { createPrismaAuthRepo } from "../src/repositories/prismaAuthRepo";
import { createPrismaGroupRepo } from "../src/repositories/prismaGroupRepo";

/** Tranche 15 sur Postgres reel (laccord_test) : nom par groupe et reglage « nom et prenom exiges » (effacement atomique). */
const prisma = new PrismaClient();
const groupRepo = createPrismaGroupRepo(prisma);
const authRepo = createPrismaAuthRepo(prisma);
afterAll(async () => {
  await prisma.$disconnect();
});

describe("nom par groupe (Postgres)", () => {
  it("le nom choisi est propre au groupe ; exiger nom et prenom efface les noms du groupe seulement", async () => {
    const tag = randomUUID();
    const marie = await prisma.user.create({ data: { email: `${tag}-m@example.test`, name: "Marie Dupont" } });
    const g1 = await groupRepo.createGroup({ name: `G1-${tag}` });
    const g2 = await groupRepo.createGroup({ name: `G2-${tag}` });
    const m1 = await groupRepo.createMembership({ userId: marie.id, groupId: g1.id, role: "MEMBRE", status: "ACTIF" });
    const m2 = await groupRepo.createMembership({ userId: marie.id, groupId: g2.id, role: "MEMBRE", status: "ACTIF" });
    await groupRepo.setMembershipDisplayName(m1.id, "Mimi");
    await groupRepo.setMembershipDisplayName(m2.id, "Maya");
    expect((await resolveMemberNames({ authRepo, groupRepo }, g1.id, [marie.id])).get(marie.id)).toEqual({ name: "Mimi", principalName: "Marie Dupont" });

    const updated = await groupRepo.setGroupNomPrenomExiges(g1.id, true);
    expect(updated.nomPrenomExiges).toBe(true);
    expect((await prisma.membership.findUnique({ where: { id: m1.id } }))?.displayName).toBeNull();
    expect((await prisma.membership.findUnique({ where: { id: m2.id } }))?.displayName).toBe("Maya");
    expect((await resolveMemberNames({ authRepo, groupRepo }, g1.id, [marie.id])).get(marie.id)?.name).toBe("Marie Dupont");

    // le reglage coupe l'effet d'un nom qui serait reste stocke (garde de profondeur)
    await prisma.membership.update({ where: { id: m1.id }, data: { displayName: "Reste" } });
    expect((await resolveMemberNames({ authRepo, groupRepo }, g1.id, [marie.id])).get(marie.id)?.name).toBe("Marie Dupont");
  });
});

import { createProfileService } from "../src/domain/profileService";

describe("course sur l'unicite des noms (Postgres, verrou consultatif par groupe)", () => {
  it("20 paires de demandes simultanees « Zorglub N » / « zorglub  n » : exactement un gagnant par paire", { timeout: 120_000 }, async () => {
    const tag = randomUUID().slice(0, 8);
    const group = await groupRepo.createGroup({ name: `G-${tag}` });
    const a = await prisma.user.create({ data: { email: `a-${tag}@example.test`, name: `Alpha ${tag}` } });
    const b = await prisma.user.create({ data: { email: `b-${tag}@example.test`, name: `Bravo ${tag}` } });
    await groupRepo.createMembership({ userId: a.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });
    await groupRepo.createMembership({ userId: b.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });
    const profile = createProfileService({ authRepo, groupRepo });
    const now = new Date();
    for (let i = 0; i < 20; i += 1) {
      const [x, y] = await Promise.all([
        profile.setGroupName({ userId: a.id, groupId: group.id, name: `Zorglub Neuf ${i}`, now }),
        profile.setGroupName({ userId: b.id, groupId: group.id, name: `zorglub  neuf ${i}`, now }),
      ]);
      expect([x.ok, y.ok].filter(Boolean), `paire ${i}`).toHaveLength(1);
      await profile.setGroupName({ userId: a.id, groupId: group.id, name: null, now });
      await profile.setGroupName({ userId: b.id, groupId: group.id, name: null, now });
    }
  });
});
