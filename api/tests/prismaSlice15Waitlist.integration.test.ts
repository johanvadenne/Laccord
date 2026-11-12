import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { createAccountDeletionService, DELETION_DELAY_MS } from "../src/domain/accountDeletionService";
import { createEventNotifier } from "../src/domain/eventNotifier";
import { createEventService } from "../src/domain/eventService";
import { createHomeInvalidator } from "../src/domain/homeInvalidation";
import { createNotificationService } from "../src/domain/notificationService";
import { createSessionService } from "../src/domain/sessionService";
import { createPrismaAccountDeletionRepo } from "../src/repositories/prismaAccountDeletionRepo";
import { createPrismaAuthRepo } from "../src/repositories/prismaAuthRepo";
import { createPrismaEventRepo } from "../src/repositories/prismaEventRepo";
import { createPrismaGroupRepo } from "../src/repositories/prismaGroupRepo";
import { createPrismaModerationRepo } from "../src/repositories/prismaModerationRepo";
import { createPrismaNotificationRepo } from "../src/repositories/prismaNotificationRepo";
import { createPrismaProjectRepo } from "../src/repositories/prismaProjectRepo";
import { createPrismaSessionRepo } from "../src/repositories/prismaSessionRepo";
import { MemoryNotificationMail } from "./support/memoryNotificationMail";
import { MemoryRealtime } from "./support/memoryRealtime";

/**
 * Suppression de compte et liste d'attente d'un evenement a venir, sur Postgres reel : la place de la personne supprimee est liberee ET la
 * premiere personne en attente est promue ; si l'annulation l'emporte, rien ne change.
 */
const prisma = new PrismaClient();
afterAll(async () => {
  await prisma.$disconnect();
});

function build() {
  const groupRepo = createPrismaGroupRepo(prisma);
  const authRepo = createPrismaAuthRepo(prisma);
  const eventRepo = createPrismaEventRepo(prisma);
  const moderationRepo = createPrismaModerationRepo(prisma);
  const realtime = new MemoryRealtime();
  const notificationService = createNotificationService({ groupRepo, notificationRepo: createPrismaNotificationRepo(prisma), authRepo, mail: new MemoryNotificationMail(), realtime, webBaseUrl: "http://localhost:3000" });
  const homeInvalidator = createHomeInvalidator({ groupRepo, realtime });
  const notifier = createEventNotifier({ groupRepo, eventRepo, notificationService, homeInvalidator, moderationRepo });
  const eventService = createEventService({ groupRepo, projectRepo: createPrismaProjectRepo(prisma), eventRepo, authRepo, notifier, homeInvalidator, moderationRepo });
  const sessionService = createSessionService({ repo: createPrismaSessionRepo(prisma), serverKey: "test-key-0123456789abcdef0123456789" });
  const sent: string[] = [];
  const service = createAccountDeletionService({
    repo: createPrismaAccountDeletionRepo(prisma),
    authRepo,
    sessionService,
    mail: { send: async (m) => void sent.push(m.subject) },
    notificationService,
    memberInactivity: { onMemberInactive: (i) => eventService.releaseSeatsOf(i) },
  });
  return { service, sent };
}

async function seed() {
  const tag = randomUUID().slice(0, 8);
  const admin = await prisma.user.create({ data: { email: `adm-${tag}@example.test`, name: `Adm ${tag}` } });
  const h = await prisma.user.create({ data: { email: `h-${tag}@example.test`, name: `Hache ${tag}` } });
  const carol = await prisma.user.create({ data: { email: `carol-${tag}@example.test`, name: `Carol ${tag}` } });
  const dave = await prisma.user.create({ data: { email: `dave-${tag}@example.test`, name: `Dave ${tag}` } });
  const group = await prisma.group.create({ data: { name: `G ${tag}` } });
  for (const [u, role] of [[admin, "ADMINISTRATEUR"], [h, "MEMBRE"], [carol, "MEMBRE"], [dave, "MEMBRE"]] as const) await prisma.membership.create({ data: { userId: u.id, groupId: group.id, role, status: "ACTIF" } });
  const upcoming = await prisma.event.create({ data: { groupId: group.id, organizerUserId: admin.id, createdByUserId: admin.id, titre: `Atelier ${tag}`, startsAt: new Date(Date.now() + 10 * 86_400_000), placesMax: 1, listeAttenteActive: true } });
  const t0 = Date.now() - 3_600_000;
  await prisma.eventResponse.create({ data: { eventId: upcoming.id, userId: h.id, reponse: "VIENT", respondedAt: new Date(t0) } });
  await prisma.eventResponse.create({ data: { eventId: upcoming.id, userId: carol.id, reponse: "EN_ATTENTE", respondedAt: new Date(t0 + 1000) } });
  await prisma.eventResponse.create({ data: { eventId: upcoming.id, userId: dave.id, reponse: "EN_ATTENTE", respondedAt: new Date(t0 + 2000) } });
  await prisma.user.update({ where: { id: h.id }, data: { deletionRequestedAt: new Date(Date.now() - DELETION_DELAY_MS - 5000) } });
  return { h, carol, dave, upcoming };
}

const statusOf = async (eventId: string, userId: string) => (await prisma.eventResponse.findFirst({ where: { eventId, userId } }))?.reponse ?? null;

describe("suppression de compte et liste d'attente (Postgres)", () => {
  it("la place de la personne supprimee est liberee, la premiere en attente est promue, la suivante reste en attente", { timeout: 60_000 }, async () => {
    const { service } = build();
    const { h, carol, dave, upcoming } = await seed();
    expect(await service.execute({ userId: h.id, now: new Date() })).toBe(true);
    expect(await statusOf(upcoming.id, h.id)).toBeNull();
    expect(await statusOf(upcoming.id, carol.id)).toBe("VIENT");
    expect(await statusOf(upcoming.id, dave.id)).toBe("EN_ATTENTE");
    expect((await prisma.user.findUniqueOrThrow({ where: { id: h.id } })).deletedAt).not.toBeNull();
  });

  it("si la liberation immediate echoue, le filet periodique reprend (membre « parti ») : carol est promue ensuite", { timeout: 60_000 }, async () => {
    const groupRepo = createPrismaGroupRepo(prisma);
    void groupRepo;
    const { h, carol, upcoming } = await seed();
    const authRepo = createPrismaAuthRepo(prisma);
    const failing = createAccountDeletionService({
      repo: createPrismaAccountDeletionRepo(prisma),
      authRepo,
      sessionService: createSessionService({ repo: createPrismaSessionRepo(prisma), serverKey: "test-key-0123456789abcdef0123456789" }),
      mail: { send: async () => undefined },
      memberInactivity: { onMemberInactive: async () => { throw new Error("panne"); } },
    });
    const spy = console.error;
    console.error = () => undefined;
    try {
      expect(await failing.execute({ userId: h.id, now: new Date() })).toBe(true);
    } finally {
      console.error = spy;
    }
    expect(await statusOf(upcoming.id, h.id)).toBe("VIENT"); // place encore occupee par un compte anonymise
    // filet : un autre passage de l'API (sweepInactiveSeats)
    const eventRepo = createPrismaEventRepo(prisma);
    const realtime = new MemoryRealtime();
    const notificationService = createNotificationService({ groupRepo: createPrismaGroupRepo(prisma), notificationRepo: createPrismaNotificationRepo(prisma), authRepo, mail: new MemoryNotificationMail(), realtime, webBaseUrl: "http://localhost:3000" });
    const homeInvalidator = createHomeInvalidator({ groupRepo: createPrismaGroupRepo(prisma), realtime });
    const moderationRepo = createPrismaModerationRepo(prisma);
    const notifier = createEventNotifier({ groupRepo: createPrismaGroupRepo(prisma), eventRepo, notificationService, homeInvalidator, moderationRepo });
    const eventService = createEventService({ groupRepo: createPrismaGroupRepo(prisma), projectRepo: createPrismaProjectRepo(prisma), eventRepo, authRepo, notifier, homeInvalidator, moderationRepo });
    await eventService.sweepInactiveSeats({ now: new Date(), limit: 1000 });
    expect(await statusOf(upcoming.id, h.id)).toBeNull();
    expect(await statusOf(upcoming.id, carol.id)).toBe("VIENT");
  });

  it("annulation concurrente : soit annulee (rien ne change), soit executee (carol promue) ; jamais un etat melange", { timeout: 60_000 }, async () => {
    for (let i = 0; i < 4; i += 1) {
      const { service } = build();
      const { h, carol, upcoming } = await seed();
      const [cancelled, executed] = await Promise.all([service.cancel({ userId: h.id, now: new Date() }), service.execute({ userId: h.id, now: new Date() })]);
      const user = await prisma.user.findUniqueOrThrow({ where: { id: h.id } });
      if (cancelled.ok) {
        expect(executed).toBe(false);
        expect(user.deletedAt).toBeNull();
        expect(await statusOf(upcoming.id, h.id)).toBe("VIENT");
        expect(await statusOf(upcoming.id, carol.id)).toBe("EN_ATTENTE");
      } else {
        expect(executed).toBe(true);
        expect(user.deletedAt).not.toBeNull();
        expect(await statusOf(upcoming.id, h.id)).toBeNull();
        expect(await statusOf(upcoming.id, carol.id)).toBe("VIENT");
      }
    }
  });
});
