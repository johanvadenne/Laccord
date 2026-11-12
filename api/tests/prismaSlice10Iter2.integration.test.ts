import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import pg from "pg";
import PgBoss from "pg-boss";
import { afterAll, describe, expect, it } from "vitest";
import { ANNOUNCEMENTS_MAX_PER_AUTHOR_PER_HOUR, createAnnouncementService } from "../src/domain/announcementService";
import { createEventNotifier } from "../src/domain/eventNotifier";
import { createEventService, EVENTS_MAX_PER_AUTHOR_PER_HOUR } from "../src/domain/eventService";
import { createHomeInvalidator } from "../src/domain/homeInvalidation";
import { createNotificationService } from "../src/domain/notificationService";
import { createPgBossEventScheduler, EVENT_REMINDER_QUEUE } from "../src/lib/eventQueue";
import { createPrismaAnnouncementRepo } from "../src/repositories/prismaAnnouncementRepo";
import { createPrismaAuthRepo } from "../src/repositories/prismaAuthRepo";
import { createPrismaEventRepo } from "../src/repositories/prismaEventRepo";
import { createPrismaGroupRepo } from "../src/repositories/prismaGroupRepo";
import { createPrismaHomeRepo } from "../src/repositories/prismaHomeRepo";
import { createPrismaModerationRepo } from "../src/repositories/prismaModerationRepo";
import { createPrismaNotificationRepo } from "../src/repositories/prismaNotificationRepo";
import { createPrismaProjectRepo } from "../src/repositories/prismaProjectRepo";
import { MemoryNotificationMail } from "./support/memoryNotificationMail";
import { MemoryRealtime } from "./support/memoryRealtime";

/**
 * Tranche 10, iteration 2 : defauts de concurrence et de robustesse reproduits sur la base Postgres reelle
 * (plafonds de creation atomiques, places des membres partis, rafale de reponses, avis fusionnes...).
 */
const prisma = new PrismaClient();
const eventRepo = createPrismaEventRepo(prisma);
const announcementRepo = createPrismaAnnouncementRepo(prisma);
const groupRepo = createPrismaGroupRepo(prisma);
const projectRepo = createPrismaProjectRepo(prisma);
const authRepo = createPrismaAuthRepo(prisma);
const notificationRepo = createPrismaNotificationRepo(prisma);
const moderationRepo = createPrismaModerationRepo(prisma);

afterAll(async () => {
  await prisma.$disconnect();
});

const NOW = new Date();
const DAY = 86_400_000;
const days = (n: number) => new Date(NOW.getTime() + n * DAY);

async function user(): Promise<string> {
  return (await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, name: `U-${randomUUID().slice(0, 6)}` } })).id;
}
async function group(): Promise<string> {
  return (await prisma.group.create({ data: { name: `G-${randomUUID().slice(0, 8)}` } })).id;
}
async function join(userId: string, groupId: string, role: "ADMINISTRATEUR" | "MODERATEUR" | "MEMBRE" = "MEMBRE") {
  await prisma.membership.create({ data: { userId, groupId, role, status: "ACTIF" } });
}

function build(mail = new MemoryNotificationMail()) {
  const realtime = new MemoryRealtime();
  const notificationService = createNotificationService({ groupRepo, notificationRepo, authRepo, mail, realtime, webBaseUrl: "http://localhost:3000" });
  const homeInvalidator = createHomeInvalidator({ groupRepo, realtime });
  const notifier = createEventNotifier({ groupRepo, eventRepo, notificationService, homeInvalidator, moderationRepo });
  const service = createEventService({ groupRepo, projectRepo, eventRepo, authRepo, notifier, homeInvalidator });
  const announcements = createAnnouncementService({ groupRepo, projectRepo, announcementRepo, authRepo, notificationService, homeInvalidator, moderationRepo });
  return { service, notifier, announcements, mail, realtime, notificationService };
}

async function seed(members = 0) {
  const groupId = await group();
  const admin = await user();
  await join(admin, groupId, "ADMINISTRATEUR");
  const memberIds: string[] = [];
  for (let i = 0; i < members; i++) {
    const m = await user();
    await join(m, groupId);
    memberIds.push(m);
  }
  return { groupId, admin, memberIds };
}

function base(groupId: string, admin: string, over: Record<string, unknown> = {}) {
  return {
    groupId,
    requestingUserId: admin,
    titre: "Repas",
    categorie: "FETE" as const,
    startsAt: days(20),
    endsAt: new Date(days(20).getTime() + 3 * 3_600_000),
    now: NOW,
    ...over,
  };
}

describe("EVAL-2 : plafonds de creation atomiques sous concurrence", () => {
  it("40 creations d'evenements paralleles par un auteur : exactement 20 reussissent", async () => {
    const { groupId, admin } = await seed();
    const { service } = build();
    const results = await Promise.all(Array.from({ length: 40 }, () => service.create(base(groupId, admin))));
    expect(results.filter((r) => r.ok)).toHaveLength(EVENTS_MAX_PER_AUTHOR_PER_HOUR);
    expect(results.filter((r) => !r.ok && r.error === "TOO_MANY_EVENTS")).toHaveLength(40 - EVENTS_MAX_PER_AUTHOR_PER_HOUR);
    expect(await prisma.event.count({ where: { createdByUserId: admin } })).toBe(EVENTS_MAX_PER_AUTHOR_PER_HOUR);
  }, 60_000);

  it("20 propositions paralleles d'un membre : au plus 5 par heure", async () => {
    const { groupId, memberIds } = await seed(1);
    const { service } = build();
    const results = await Promise.all(Array.from({ length: 20 }, () => service.propose(base(groupId, memberIds[0]!, { requestingUserId: memberIds[0]! }))));
    expect(results.filter((r) => r.ok)).toHaveLength(5);
  }, 60_000);

  it("40 annonces paralleles par un auteur : exactement le plafond", async () => {
    const { groupId, admin } = await seed();
    const { announcements } = build();
    const results = await Promise.all(
      Array.from({ length: 40 }, () => announcements.create({ groupId, requestingUserId: admin, titre: "T", texte: "X", niveau: "INFORMATION", now: NOW })),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(ANNOUNCEMENTS_MAX_PER_AUTHOR_PER_HOUR);
    expect(await prisma.announcement.count({ where: { createdByUserId: admin } })).toBe(ANNOUNCEMENTS_MAX_PER_AUTHOR_PER_HOUR);
  }, 60_000);

  it("10 annonces urgentes paralleles d'un meme groupe par plusieurs administrateurs : plafond du groupe respecte", async () => {
    const { groupId, admin } = await seed();
    const admin2 = await user();
    await join(admin2, groupId, "ADMINISTRATEUR");
    const { announcements } = build();
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        announcements.create({ groupId, requestingUserId: i % 2 === 0 ? admin : admin2, titre: "U", texte: "X", niveau: "URGENT", confirmeUrgent: true, now: NOW }),
      ),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(5);
  }, 60_000);
});

describe("TS-M5 : vue MOIS par chevauchement (base reelle)", () => {
  it("evenement a cheval sur deux mois dans les deux, evenement sans fin a 23 h 30 aussi, fin pile a minuit non", async () => {
    const { groupId, admin } = await seed();
    const { service } = build();
    const year = NOW.getUTCFullYear() + 1;
    const mk = async (titre: string, startsAt: Date, endsAt: Date | null) => {
      const r = await service.create(base(groupId, admin, { titre, startsAt, endsAt, now: new Date(Date.UTC(year - 1, 0, 1)) }));
      if (!r.ok) throw new Error(r.message);
    };
    await mk("Long", new Date(Date.UTC(year, 2, 29, 10)), new Date(Date.UTC(year, 3, 2, 10)));
    await mk("Tardif", new Date(Date.UTC(year, 5, 30, 21, 30)), null); // 23 h 30 a Paris en ete, fin 1 h 30 le 1er juillet
    await mk("Fin pile", new Date(Date.UTC(year, 7, 31, 20)), new Date(Date.UTC(year, 7, 31, 22))); // se termine a minuit Paris
    const titles = async (month: number) => {
      const r = await service.list({ groupId, requestingUserId: admin, section: "MOIS", month: { year, month }, now: NOW });
      if (!r.ok) throw new Error(r.message);
      return r.value.items.map((i) => i.event.titre);
    };
    expect(await titles(3)).toContain("Long");
    expect(await titles(4)).toContain("Long");
    expect(await titles(2)).not.toContain("Long");
    expect(await titles(6)).toContain("Tardif");
    expect(await titles(7)).toContain("Tardif");
    expect(await titles(8)).toContain("Fin pile");
    expect(await titles(9)).not.toContain("Fin pile");
  }, 30_000);
});

describe("DB-M1 : membre parti, exclu ou suspendu (base reelle)", () => {
  it("les places d'un membre PARTI ne comptent plus (totaux, reponses), et releaseSeatsOf fait avancer la liste d'attente", async () => {
    const { groupId, admin, memberIds } = await seed(3);
    const { service } = build();
    const created = await service.create(base(groupId, admin, { placesMax: 3, listeAttenteActive: true, personnesMax: 3 }));
    if (!created.ok) throw new Error(created.message);
    const id = created.value.id;
    await service.respond({ eventId: id, requestingUserId: memberIds[0]!, reponse: "VIENT", personnes: 3, now: NOW });
    await service.respond({ eventId: id, requestingUserId: memberIds[1]!, reponse: "VIENT", personnes: 2, now: new Date(NOW.getTime() + 5) });
    await prisma.membership.updateMany({ where: { userId: memberIds[0]!, groupId }, data: { status: "PARTI" } });

    const detail = await service.get({ eventId: id, requestingUserId: admin, now: NOW });
    expect(detail).toMatchObject({ ok: true, value: { placesRestantes: 3, totals: { vient: 0, enAttente: 2 } } });
    expect(await eventRepo.listResponses(id)).toHaveLength(1);

    await service.releaseSeatsOf({ groupId, userId: memberIds[0]!, now: NOW });
    expect(await prisma.eventResponse.findUnique({ where: { eventId_userId: { eventId: id, userId: memberIds[0]! } } })).toBeNull();
    expect(await prisma.eventResponse.findUnique({ where: { eventId_userId: { eventId: id, userId: memberIds[1]! } } })).toMatchObject({ reponse: "VIENT" });
  }, 30_000);

  it("le filet sweepInactiveSeats trouve les reponses de membres inactifs sur la base reelle", async () => {
    const { groupId, admin, memberIds } = await seed(2);
    const { service } = build();
    const created = await service.create(base(groupId, admin, { placesMax: 3, listeAttenteActive: true, personnesMax: 3 }));
    if (!created.ok) throw new Error(created.message);
    const id = created.value.id;
    await service.respond({ eventId: id, requestingUserId: memberIds[0]!, reponse: "VIENT", personnes: 3, now: NOW });
    await service.respond({ eventId: id, requestingUserId: memberIds[1]!, reponse: "VIENT", personnes: 1, now: new Date(NOW.getTime() + 5) });
    await prisma.membership.updateMany({ where: { userId: memberIds[0]!, groupId }, data: { status: "PARTI" } });
    expect(await eventRepo.listInactiveResponders(NOW, 500)).toEqual(expect.arrayContaining([{ eventId: id, groupId, userId: memberIds[0]! }]));
    const released = await service.sweepInactiveSeats({ now: NOW, limit: 500 });
    expect(released).toBeGreaterThanOrEqual(1);
    expect(await prisma.eventResponse.findFirst({ where: { eventId: id, userId: memberIds[1]! } })).toMatchObject({ reponse: "VIENT" });
  }, 30_000);
});

describe("DB-M2 : une rafale de reponses ne monopolise pas les connexions", () => {
  it("20 verrous d'un meme evenement : au plus une transaction attend le verrou consultatif en base (les autres font la queue en memoire)", async () => {
    const { groupId, admin } = await seed();
    const { service } = build();
    const created = await service.create(base(groupId, admin));
    if (!created.ok) throw new Error(created.message);
    const id = created.value.id;
    let maxWaiting = 0;
    let done = false;
    const sampler = (async () => {
      while (!done) {
        // Seul le verrou de CET evenement est compte : les autres fichiers de test tournent en parallele sur la meme base.
        const rows = await prisma.$queryRaw<Array<{ n: bigint }>>`SELECT count(*)::bigint AS n FROM pg_locks WHERE locktype = 'advisory' AND NOT granted AND database = (SELECT oid FROM pg_database WHERE datname = current_database()) AND ((classid::bigint << 32) | objid::bigint) = hashtextextended(${`event-seats:${id}`}, 0)`;
        maxWaiting = Math.max(maxWaiting, Number(rows[0]?.n ?? 0));
        await new Promise((r) => setTimeout(r, 10));
      }
    })();
    await Promise.all(Array.from({ length: 20 }, () => eventRepo.withSeatLock(id, async () => new Promise((r) => setTimeout(r, 60)))));
    done = true;
    await sampler;
    expect(maxWaiting).toBeLessThanOrEqual(1);
  }, 60_000);

  it("40 reponses simultanees pendant que l'accueil repond : l'accueil n'attend pas la fin de la rafale", async () => {
    const { groupId, admin, memberIds } = await seed(40);
    const { service } = build();
    const created = await service.create(base(groupId, admin, { placesMax: 10 }));
    if (!created.ok) throw new Error(created.message);
    const homeRepo = createPrismaHomeRepo(prisma);
    const burst = Promise.all(memberIds.map((m) => service.respond({ eventId: created.value.id, requestingUserId: m, reponse: "VIENT", now: NOW })));
    const startedAt = Date.now();
    const home = await homeRepo.loadHomeFacts(admin, NOW);
    const homeMs = Date.now() - startedAt;
    const results = await burst;
    expect(home.memberships.length).toBeGreaterThan(0);
    expect(homeMs).toBeLessThan(2500);
    expect(results.filter((r) => r.ok)).toHaveLength(10);
  }, 60_000);
});

describe("SEC-M2 : une seule tache de rappel par evenement (vrai pg-boss)", () => {
  it("replanifier remplace l'ancienne tache (annulee), replanifier a l'identique n'en cree pas de seconde", async () => {
    const boss = new PgBoss({ connectionString: process.env.DATABASE_URL! });
    boss.on("error", () => undefined);
    await boss.start();
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL!, max: 2 });
    try {
      const scheduler = createPgBossEventScheduler(boss, { sql: (text, values) => pool.query(text, values).then(() => undefined) });
      const eventId = randomUUID();
      const first = new Date(Date.now() + 40 * DAY);
      const second = new Date(Date.now() + 41 * DAY);
      await scheduler.scheduleReminder({ eventId, at: first });
      await scheduler.scheduleReminder({ eventId, at: first }); // a l'identique : pas de doublon
      await scheduler.scheduleReminder({ eventId, at: second }); // deplace : remplace
      const rows = await pool.query<{ state: string; startafter: Date }>(
        `SELECT state, startafter FROM pgboss.job WHERE name = $1 AND data->>'eventId' = $2 ORDER BY createdon`,
        [EVENT_REMINDER_QUEUE, eventId],
      );
      const live = rows.rows.filter((r) => r.state === "created");
      expect(live).toHaveLength(1);
      expect(live[0]!.startafter.getTime()).toBeGreaterThan(second.getTime() - 5000);
      expect(live[0]!.startafter.getTime()).toBeLessThan(second.getTime() + 5000);
      expect(rows.rows.filter((r) => r.state === "cancelled")).toHaveLength(1);
      await pool.query(`DELETE FROM pgboss.job WHERE name = $1 AND data->>'eventId' = $2`, [EVENT_REMINDER_QUEUE, eventId]);
    } finally {
      await pool.end();
      await boss.stop({ graceful: false });
    }
  }, 60_000);
});

describe("DB-mineurs : fuseau de session Postgres non-UTC (Europe/Paris, America/New_York)", () => {
  /** Execute le depot dans une transaction dont la session Postgres utilise `zone` : les colonnes sont des timestamp SANS fuseau (UTC). */
  async function inZone<T>(zone: string, fn: (repo: ReturnType<typeof createPrismaEventRepo>) => Promise<T>): Promise<T> {
    return prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL TIME ZONE '${zone}'`);
      // Le depot n'utilise ici que des requetes et des $executeRaw : un client de transaction convient (cast de test uniquement).
      return fn(createPrismaEventRepo(tx as unknown as PrismaClient));
    });
  }

  it.each(["Europe/Paris", "America/New_York"])("claimNotice / completeNotice / claimReminder comparent des instants UTC justes (session %s)", async (zone) => {
    const { groupId, admin } = await seed();
    const mk = async () => {
      const row = await prisma.event.create({
        data: {
          groupId,
          organizerUserId: admin,
          createdByUserId: admin,
          titre: "Fuseau",
          categorie: "FETE",
          startsAt: new Date(NOW.getTime() + 3 * DAY),
          noticeRevision: 1,
          noticedRevision: 0,
          rappelAt: null,
        },
      });
      return row.id;
    };

    // Revendication d'un avis : retry apres 10 minutes exactement, quel que soit le fuseau de session.
    const noticeId = await mk();
    const claimed = await inZone(zone, (repo) => repo.claimNotice(noticeId, NOW, 10 * 60_000));
    expect(claimed?.noticeClaimedAt?.getTime()).toBe(NOW.getTime());
    expect(await inZone(zone, (repo) => repo.claimNotice(noticeId, new Date(NOW.getTime() + 9 * 60_000), 10 * 60_000))).toBeNull();
    expect(await inZone(zone, (repo) => repo.claimNotice(noticeId, new Date(NOW.getTime() + 11 * 60_000), 10 * 60_000))).not.toBeNull();
    const second = new Date(NOW.getTime() + 11 * 60_000);
    expect(await inZone(zone, (repo) => repo.completeNotice(noticeId, second, 1))).toBe(true);
    expect((await prisma.event.findUnique({ where: { id: noticeId } }))?.noticedRevision).toBe(1);

    // Rappel : du seulement a partir de rappelAt (ni 2 h trop tot, ni trop tard).
    const reminderId = await mk();
    await prisma.event.update({ where: { id: reminderId }, data: { rappelAt: new Date(NOW.getTime() + 60_000) } });
    expect(await inZone(zone, (repo) => repo.claimReminder(reminderId, NOW, 10 * 60_000))).toBeNull(); // dans 1 minute : pas encore
    expect(await inZone(zone, (repo) => repo.claimReminder(reminderId, new Date(NOW.getTime() + 120_000), 10 * 60_000))).not.toBeNull();
    expect(await inZone(zone, (repo) => repo.claimReminder(reminderId, new Date(NOW.getTime() + 125_000), 10 * 60_000))).toBeNull(); // revendique : pas avant 10 minutes
  }, 30_000);
});
