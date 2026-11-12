import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createHomeInvalidator } from "../src/domain/homeInvalidation";
import { createProjectService } from "../src/domain/projectService";
import { createSujetService } from "../src/domain/sujetService";
import { env } from "../src/env";
import { startRealtimeListener } from "../src/lib/pgListen";
import { createPgRealtimePort } from "../src/lib/pgRealtime";
import { addSseConnection } from "../src/lib/sseHub";
import { createPrismaGroupRepo } from "../src/repositories/prismaGroupRepo";
import { createPrismaProjectRepo } from "../src/repositories/prismaProjectRepo";
import { createPrismaSujetRepo } from "../src/repositories/prismaSujetRepo";

/**
 * Postgres réel + LISTEN/NOTIFY réel + sseHub (tranche 8, M1) : ouvrir un vote d'intérêt
 * prévient exactement les membres actifs du groupe, jamais un non-membre, un membre en
 * attente, un ancien membre, ni un membre d'un autre groupe.
 */
const prisma = new PrismaClient();
const groupRepo = createPrismaGroupRepo(prisma);
const projectRepo = createPrismaProjectRepo(prisma);
const sujetRepo = createPrismaSujetRepo(prisma);
const realtime = createPgRealtimePort(env.databaseUrl);
const listener = startRealtimeListener(env.databaseUrl);
const homeInvalidator = createHomeInvalidator({ groupRepo, realtime });
const sujetService = createSujetService({ groupRepo, projectRepo, sujetRepo, homeInvalidator });
const projectService = createProjectService({ groupRepo, projectRepo, sujetRepo, homeInvalidator });

async function waitUntil(predicate: () => boolean, timeoutMs = 3000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error("waitUntil: condition jamais remplie.");
    await new Promise((r) => setTimeout(r, 20));
  }
}

beforeAll(async () => {
  const probe = randomUUID();
  let ready = false;
  const off = addSseConnection(probe, () => {
    ready = true;
  });
  for (let i = 0; i < 100 && !ready; i++) {
    await realtime.publish({ kind: "home", targetUserIds: [probe], payload: { groupId: "sonde" } });
    await new Promise((r) => setTimeout(r, 50));
  }
  off();
  if (!ready) throw new Error("LISTEN non actif.");
}, 15_000);

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
});
afterAll(async () => {
  await listener.stop();
  await realtime.close();
  await prisma.$disconnect();
});

async function user(): Promise<string> {
  return (await prisma.user.create({ data: { email: `${randomUUID()}@example.org` } })).id;
}

function listen(userId: string): Array<{ event: string; data: unknown }> {
  const received: Array<{ event: string; data: unknown }> = [];
  cleanups.push(addSseConnection(userId, (event, data) => received.push({ event, data })));
  return received;
}

async function world() {
  const [admin, member, pending, former, outsider, otherGroupMember] = await Promise.all([user(), user(), user(), user(), user(), user()]);
  const group = await prisma.group.create({ data: { name: `G-${randomUUID().slice(0, 8)}` } });
  const other = await prisma.group.create({ data: { name: `O-${randomUUID().slice(0, 8)}` } });
  await prisma.membership.createMany({
    data: [
      { userId: admin, groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" },
      { userId: member, groupId: group.id, role: "MEMBRE", status: "ACTIF" },
      { userId: pending, groupId: group.id, role: "MEMBRE", status: "EN_ATTENTE" },
      { userId: former, groupId: group.id, role: "MEMBRE", status: "PARTI" },
      { userId: otherGroupMember, groupId: other.id, role: "MEMBRE", status: "ACTIF" },
    ],
  });
  const project = await projectRepo.createProject({ groupId: group.id, name: "P", createdByUserId: admin });
  const sujet = await sujetRepo.createSujet({
    projectId: project.id, groupId: group.id, title: "S", description: "D", authorUserId: admin, status: "PROPOSE",
  });
  return { admin, member, pending, former, outsider, otherGroupMember, group, project, sujet };
}

describe("événement SSE `home` — Postgres réel", () => {
  it("ouvrir un vote d'intérêt prévient les membres actifs et personne d'autre", async () => {
    const w = await world();
    const inbox = Object.fromEntries(
      Object.entries({ admin: w.admin, member: w.member, pending: w.pending, former: w.former, outsider: w.outsider, other: w.otherGroupMember }).map(
        ([k, id]) => [k, listen(id)],
      ),
    );
    const result = await sujetService.openVoteInteret({ sujetId: w.sujet.id, requestingUserId: w.admin, now: new Date() });
    expect(result.ok).toBe(true);
    await waitUntil(() => inbox.admin!.length > 0 && inbox.member!.length > 0);
    // Laisse le temps à un envoi indu d'arriver avant de conclure à son absence.
    await new Promise((r) => setTimeout(r, 300));
    expect(inbox.admin).toEqual([{ event: "home", data: { groupId: w.group.id } }]);
    expect(inbox.member).toEqual([{ event: "home", data: { groupId: w.group.id } }]);
    expect(inbox.pending).toHaveLength(0);
    expect(inbox.former).toHaveLength(0);
    expect(inbox.outsider).toHaveLength(0);
    expect(inbox.other).toHaveLength(0);
  });

  it("clôturer un projet prévient les membres actifs ; un refus (membre simple) n'émet rien", async () => {
    const w = await world();
    const member = listen(w.member);
    const outsider = listen(w.outsider);
    const denied = await projectService.closeProject({ projectId: w.project.id, requestingUserId: w.member, now: new Date() });
    expect(denied.ok).toBe(false);
    const denied2 = await projectService.closeProject({ projectId: w.project.id, requestingUserId: w.outsider, now: new Date() });
    expect(denied2.ok).toBe(false);
    await new Promise((r) => setTimeout(r, 300));
    expect(member).toHaveLength(0);
    expect(outsider).toHaveLength(0);
    const closed = await projectService.closeProject({ projectId: w.project.id, requestingUserId: w.admin, now: new Date() });
    expect(closed.ok).toBe(true);
    await waitUntil(() => member.length > 0);
    await new Promise((r) => setTimeout(r, 200));
    expect(member).toHaveLength(1);
    expect(outsider).toHaveLength(0);
  });
});
