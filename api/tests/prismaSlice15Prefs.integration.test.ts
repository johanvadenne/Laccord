import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { createPreferencesService } from "../src/domain/preferencesService";
import { createPrismaPreferencesRepo } from "../src/repositories/prismaPreferencesRepo";

const prisma = new PrismaClient();
afterAll(async () => {
  await prisma.$disconnect();
});

describe("preferences sur Postgres reel", () => {
  it("persistance, ajout atomique d'une explication (30 appels paralleles = 1 occurrence), reinitialisation", async () => {
    const service = createPreferencesService({ repo: createPrismaPreferencesRepo(prisma) });
    const u = await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, name: "Pref" } });
    const now = new Date();
    await service.update(u.id, { theme: "SOMBRE", palette: "CONTRASTE_ELEVE" }, now);
    await Promise.all(Array.from({ length: 30 }, () => service.markSeen(u.id, "VOTE", now)));
    await service.markSeen(u.id, "SUJET", now);
    const p = await service.get(u.id);
    expect(p).toMatchObject({ theme: "SOMBRE", palette: "CONTRASTE_ELEVE", bullesNouveautes: true });
    expect([...p.decouverteVue].sort()).toEqual(["SUJET", "VOTE"]);
    expect((await service.resetDiscovery(u.id, now)).decouverteVue).toEqual([]);
    // suppression de la personne : la ligne de preferences part avec elle (ON DELETE CASCADE)
    await prisma.user.delete({ where: { id: u.id } });
    expect(await prisma.userPreference.count({ where: { userId: u.id } })).toBe(0);
  });
});
