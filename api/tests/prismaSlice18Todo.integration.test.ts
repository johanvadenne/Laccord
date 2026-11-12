import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { createHomeService } from "../src/domain/homeService";
import { createPrismaGroupRepo } from "../src/repositories/prismaGroupRepo";
import { createPrismaHomeRepo } from "../src/repositories/prismaHomeRepo";
import { createPrismaProjectRepo } from "../src/repositories/prismaProjectRepo";

/**
 * Tranche 18 : GET /accueil/a-faire sur Postgres réel. Périmètre (actif seulement ; en attente, parti, suspendu
 * par sanction, projet clos, échéance passée exclus), total = somme des actionsAttendues de l'accueil, aucune fuite
 * entre utilisateurs, nombre de requêtes identique avec 1 et avec 10 groupes.
 */
const queries: string[] = [];
const prisma = new PrismaClient({ log: [{ emit: "event", level: "query" }] });
prisma.$on("query", (event) => {
  queries.push(event.query);
});
const homeRepo = createPrismaHomeRepo(prisma);
const service = createHomeService({ homeRepo, groupRepo: createPrismaGroupRepo(prisma), projectRepo: createPrismaProjectRepo(prisma) });

afterAll(async () => {
  await prisma.$disconnect();
});

const HOUR = 3_600_000;
const tag = () => randomUUID().slice(0, 8);

async function user() {
  return (await prisma.user.create({ data: { email: `${randomUUID()}@example.org` } })).id;
}
async function group(name: string) {
  return (await prisma.group.create({ data: { name: `${name}-${tag()}` } })).id;
}
async function join(userId: string, groupId: string, role: "ADMINISTRATEUR" | "MODERATEUR" | "MEMBRE" = "MEMBRE", status: "ACTIF" | "EN_ATTENTE" | "PARTI" = "ACTIF") {
  await prisma.membership.create({ data: { userId, groupId, role, status } });
}
async function project(groupId: string, authorId: string, name: string, status: "EN_COURS" | "CLOS" = "EN_COURS") {
  return (await prisma.project.create({ data: { groupId, name, createdByUserId: authorId, status, closedAt: status === "CLOS" ? new Date() : null, closedByUserId: status === "CLOS" ? authorId : null } })).id;
}
async function voteFinal(groupId: string, projectId: string, authorId: string, title: string, deadline: Date) {
  return (
    await prisma.sujet.create({ data: { projectId, groupId, title, description: "d", authorUserId: authorId, status: "VOTE_FINAL", voteFinalDeadline: deadline } })
  ).id;
}

describe("getTodo sur Postgres", () => {
  it("périmètre : actif seulement, projet clos et échéance passée exclus, noms de projet fournis, total = pastilles", async () => {
    const now = new Date();
    const me = await user();
    const author = await user();
    const gOk = await group("Ok");
    const gWait = await group("Attente");
    const gGone = await group("Parti");
    const gSusp = await group("Suspendu");
    await join(me, gOk, "ADMINISTRATEUR");
    await join(author, gOk, "ADMINISTRATEUR");
    await join(me, gWait, "MEMBRE", "EN_ATTENTE");
    await join(me, gGone, "MEMBRE", "PARTI");
    await join(me, gSusp);
    for (const g of [gWait, gGone, gSusp]) await join(author, g, "ADMINISTRATEUR");
    await prisma.sanction.create({
      data: { groupId: gSusp, userId: me, niveau: "SUSPENSION", motif: "test", expireAt: new Date(now.getTime() + 24 * HOUR), appliedByUserId: author },
    });

    const pOk = await project(gOk, author, "Fête du village");
    const pClosed = await project(gOk, author, "Projet clos", "CLOS");
    const sOk = await voteFinal(gOk, pOk, author, "Fermer la rue", new Date(now.getTime() + 20 * HOUR));
    await voteFinal(gOk, pOk, author, "Échéance passée", new Date(now.getTime() - HOUR));
    await voteFinal(gOk, pClosed, author, "Dans un projet clos", new Date(now.getTime() + 20 * HOUR));
    for (const g of [gWait, gGone, gSusp]) {
      const p = await project(g, author, "Autre");
      await voteFinal(g, p, author, `Hors périmètre ${g}`, new Date(now.getTime() + 20 * HOUR));
    }
    // Demandes d'adhésion à valider dans le groupe dont je suis administrateur.
    const candidate = await user();
    await join(candidate, gOk, "MEMBRE", "EN_ATTENTE");

    const todo = await service.getTodo({ userId: me, now });
    const titles = todo.actions.map((a) => a.title);
    expect(titles).toContain("Fermer la rue");
    expect(titles.join("|")).not.toMatch(/Échéance passée|projet clos|Hors périmètre/);
    const vote = todo.actions.find((a) => a.id === `VOTE_FINAL:${sOk}`);
    expect(vote).toMatchObject({ groupId: gOk, projectId: pOk, projectName: "Fête du village" });
    expect(todo.actions.find((a) => a.kind === "ADHESION")).toMatchObject({ groupId: gOk, count: 1 });
    expect(new Set(todo.actions.map((a) => a.groupId))).toEqual(new Set([gOk]));

    const home = await service.getHome({ userId: me, now });
    expect(todo.total).toBe(home.reduce((s, g) => s + g.actionsAttendues, 0));
  });

  it("aucune fuite : les actions d'un autre utilisateur n'apparaissent pas", async () => {
    const now = new Date();
    const a = await user();
    const b = await user();
    const gA = await group("A");
    const gB = await group("B");
    await join(a, gA, "ADMINISTRATEUR");
    await join(b, gB, "ADMINISTRATEUR");
    await voteFinal(gA, await project(gA, a, "PA"), a, "Sujet de A", new Date(now.getTime() + HOUR));
    await voteFinal(gB, await project(gB, b, "PB"), b, "Sujet de B", new Date(now.getTime() + HOUR));
    // L'auteur du sujet est administrateur et n'a pas voté : son action existe, jamais celle de l'autre.
    const todoA = await service.getTodo({ userId: a, now });
    const todoB = await service.getTodo({ userId: b, now });
    expect(todoA.actions.map((x) => x.title)).toEqual(["Sujet de A"]);
    expect(todoB.actions.map((x) => x.title)).toEqual(["Sujet de B"]);
    expect(JSON.stringify(todoA)).not.toContain(gB);
  });

  it("le nombre de requêtes est identique avec 1 groupe et avec 10 groupes (mesuré)", async () => {
    const now = new Date();
    async function seed(count: number) {
      const me = await user();
      const author = await user();
      for (let i = 0; i < count; i++) {
        const g = await group(`N${i}`);
        await join(me, g);
        await join(author, g, "ADMINISTRATEUR");
        const p = await project(g, author, `Projet ${i}`);
        await voteFinal(g, p, author, `Vote ${i}`, new Date(now.getTime() + (i + 1) * HOUR));
      }
      return me;
    }
    const solo = await seed(1);
    const many = await seed(10);

    queries.length = 0;
    const one = await service.getTodo({ userId: solo, now });
    const soloCount = queries.length;
    queries.length = 0;
    const ten = await service.getTodo({ userId: many, now });
    const manyCount = queries.length;

    expect(one.actions).toHaveLength(1);
    expect(ten.actions).toHaveLength(10);
    expect(new Set(ten.actions.map((x) => x.projectName)).size).toBe(10);
    expect(manyCount).toBe(soloCount);
    // 16 requêtes pour les faits de l'accueil (BEGIN + 14 lectures + COMMIT) + 1 lecture des noms de projet.
    expect(manyCount).toBe(17);
  });
});
