import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Prisma, PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { createPrismaNotificationRepo } from "../src/repositories/prismaNotificationRepo";

/** Notifications sur Postgres reel (tranche 14) : pagination bornee, « Tout lire » en UNE requete, garde « membre actif non suspendu ». */
const prisma = new PrismaClient({ log: [{ emit: "event", level: "query" }] });
const statements: string[] = [];
(prisma as unknown as { $on: (e: string, cb: (q: { query: string }) => void) => void }).$on("query", (q) => statements.push(q.query));
const repo = createPrismaNotificationRepo(prisma);

afterAll(async () => {
  await prisma.$disconnect();
});

const NOW = new Date("2026-10-26T10:00:00Z");

async function seed() {
  const user = (await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, name: "N" } })).id;
  const admin = (await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, name: "A" } })).id;
  const mk = async (status: "ACTIF" | "SUSPENDU" | "PARTI") => {
    const g = (await prisma.group.create({ data: { name: `N-${randomUUID().slice(0, 6)}` } })).id;
    await prisma.membership.create({ data: { userId: user, groupId: g, role: "MEMBRE", status } });
    return g;
  };
  return { user, admin, active: await mk("ACTIF"), active2: await mk("ACTIF"), left: await mk("PARTI"), suspendedMembership: await mk("SUSPENDU") };
}

async function notify(userId: string, groupId: string, n: number, base = NOW.getTime()) {
  for (let i = 0; i < n; i++) {
    await prisma.notification.create({
      data: { userId, groupId, type: "RESULTATS_DISPONIBLES", titre: `T${i}`, lienUrl: "/x", createdAt: new Date(base - i * 1000) },
    });
  }
}

describe("notifications (Postgres reel)", () => {
  it("pagination bornee : pages disjointes, ordre stable, total exact", async () => {
    const { user, active } = await seed();
    await notify(user, active, 25);
    const p1 = await repo.listForUser(user, null, { limit: 10, offset: 0 });
    const p2 = await repo.listForUser(user, null, { limit: 10, offset: 10 });
    const p3 = await repo.listForUser(user, null, { limit: 10, offset: 20 });
    expect([p1.length, p2.length, p3.length]).toEqual([10, 10, 5]);
    const ids = [...p1, ...p2, ...p3].map((n) => n.id);
    expect(new Set(ids).size).toBe(25);
    expect(p1[0]!.titre).toBe("T0"); // plus recent d'abord
    expect(await repo.countForUser(user, null)).toBe(25);
    expect(await repo.countForUser(user, active)).toBe(25);
    expect(await repo.countForUser(user, randomUUID())).toBe(0);
  });

  it("memes horodatages : l'ordre reste stable d'une page a l'autre (departage par identifiant)", async () => {
    const { user, active } = await seed();
    for (let i = 0; i < 12; i++) await prisma.notification.create({ data: { userId: user, groupId: active, type: "RESULTATS_DISPONIBLES", titre: `M${i}`, lienUrl: "/x", createdAt: NOW } });
    const a = [...(await repo.listForUser(user, null, { limit: 6, offset: 0 })), ...(await repo.listForUser(user, null, { limit: 6, offset: 6 }))];
    expect(new Set(a.map((n) => n.id)).size).toBe(12);
  });

  it("« Tout lire » global : UNE seule instruction SQL, groupes non actifs ou suspendus exclus", async () => {
    const { user, admin, active, active2, left, suspendedMembership } = await seed();
    const suspendedBySanction = active2;
    await prisma.sanction.create({
      data: { groupId: suspendedBySanction, userId: user, niveau: "SUSPENSION", motif: "Test", appliedByUserId: admin, expireAt: new Date(NOW.getTime() + 86_400_000) },
    });
    await notify(user, active, 3);
    await notify(user, suspendedBySanction, 2);
    await notify(user, left, 2);
    await notify(user, suspendedMembership, 2);
    statements.length = 0;
    const count = await repo.markAllReadForActiveMemberships(user, NOW);
    const writes = statements.filter((s) => !/^\s*(BEGIN|COMMIT)/i.test(s));
    expect(writes).toHaveLength(1);
    expect(count).toBe(3);
    expect(await prisma.notification.count({ where: { userId: user, luAt: null } })).toBe(6);
    expect(await prisma.notification.count({ where: { userId: user, groupId: active, luAt: { not: null } } })).toBe(3);
    // Idempotent
    expect(await repo.markAllReadForActiveMemberships(user, NOW)).toBe(0);
  });

  it("une suspension expiree ne bloque plus ; 20 appels simultanes marquent chaque ligne exactement une fois", async () => {
    const { user, admin, active } = await seed();
    await prisma.sanction.create({ data: { groupId: active, userId: user, niveau: "SUSPENSION", motif: "Passee", appliedByUserId: admin, expireAt: new Date(NOW.getTime() - 1000) } });
    await notify(user, active, 40);
    const counts = await Promise.all(Array.from({ length: 20 }, () => repo.markAllReadForActiveMemberships(user, NOW)));
    expect(counts.reduce((a, b) => a + b, 0)).toBe(40);
    expect(await repo.countUnreadForUser(user)).toBe(0);
  });

  it("n'agit que sur la personne demandee", async () => {
    const a = await seed();
    const b = await seed();
    await notify(a.user, a.active, 2);
    await notify(b.user, b.active, 2);
    await repo.markAllReadForActiveMemberships(a.user, NOW);
    expect(await repo.countUnreadForUser(b.user)).toBe(2);
    void Prisma;
  });
});

describe("notifications : bornes et perimetre (evaluation 001)", () => {
  it("« Tout lire » : une notification d'un groupe SANS ligne d'adhesion reste non lue (perimetre = membre ACTIF), documente", async () => {
    const { user, active } = await seed();
    const orphanGroup = (await prisma.group.create({ data: { name: `SansAdhesion-${randomUUID().slice(0, 6)}` } })).id;
    await notify(user, active, 1);
    await notify(user, orphanGroup, 2);
    expect(await repo.markAllReadForActiveMemberships(user, NOW)).toBe(1);
    expect(await repo.countUnreadForUser(user)).toBe(2);
  });
});
