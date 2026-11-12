import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { createPrismaGroupRepo } from "../src/repositories/prismaGroupRepo";

/** Tranche 19 : liens d'invitation actifs sur Postgres réel (ni révoqués ni expirés, un seul groupe, plus récent d'abord). */
const prisma = new PrismaClient();
const repo = createPrismaGroupRepo(prisma);

afterAll(async () => {
  await prisma.$disconnect();
});

const tag = () => randomUUID().slice(0, 8);

describe("listActiveInvitations sur Postgres", () => {
  it("ne renvoie que les invitations actives du groupe demandé, la plus récente d'abord", async () => {
    const author = await prisma.user.create({ data: { email: `${randomUUID()}@example.org` } });
    const group = await prisma.group.create({ data: { name: `G-${tag()}` } });
    const other = await prisma.group.create({ data: { name: `Autre-${tag()}` } });
    const now = new Date();
    const mk = (groupId: string, token: string, over: { revokedAt?: Date | null; expiresAt?: Date | null; createdAt?: Date } = {}) =>
      prisma.invitation.create({ data: { groupId, token: `${token}-${tag()}`, createdByUserId: author.id, revokedAt: over.revokedAt ?? null, expiresAt: over.expiresAt ?? null, createdAt: over.createdAt ?? now } });
    const old = await mk(group.id, "ancienne", { createdAt: new Date(now.getTime() - 86_400_000) });
    await mk(group.id, "revoquee", { revokedAt: now });
    await mk(group.id, "expiree", { expiresAt: new Date(now.getTime() - 1000) });
    const future = await mk(group.id, "future", { expiresAt: new Date(now.getTime() + 3_600_000), createdAt: new Date(now.getTime() - 1000) });
    await mk(other.id, "autre-groupe");

    const list = await repo.listActiveInvitations(group.id, now);
    expect(list.map((i) => i.id)).toEqual([future.id, old.id]);
    expect(list.every((i) => i.groupId === group.id && i.revokedAt === null)).toBe(true);
    expect(await repo.listActiveInvitations(`inconnu-${tag()}`, now)).toEqual([]);
  });
});
