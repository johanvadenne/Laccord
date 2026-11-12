import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import PgBoss from "pg-boss";
import { afterAll, describe, expect, it } from "vitest";
import { createExternalAccessService } from "../src/domain/externalAccessService";
import type { ExternalMailMessage, ExternalMailSender } from "../src/domain/externalMail";
import { createGroupService } from "../src/domain/groupService";
import { createHomeInvalidator } from "../src/domain/homeInvalidation";
import { createNotificationService } from "../src/domain/notificationService";
import { createPgBossExternalAccessScheduler, registerExternalAccessWorkers, EXTERNAL_MAIL_QUEUE } from "../src/lib/externalAccessQueue";
import { createPrismaAnnouncementRepo } from "../src/repositories/prismaAnnouncementRepo";
import { createPrismaAuthRepo } from "../src/repositories/prismaAuthRepo";
import { createPrismaEventRepo } from "../src/repositories/prismaEventRepo";
import { createPrismaExternalAccessRepo } from "../src/repositories/prismaExternalAccessRepo";
import { createPrismaGroupRepo } from "../src/repositories/prismaGroupRepo";
import { createPrismaModerationRepo } from "../src/repositories/prismaModerationRepo";
import { createPrismaNotificationRepo } from "../src/repositories/prismaNotificationRepo";
import { createPrismaPollRepo } from "../src/repositories/prismaPollRepo";
import { createPrismaProjectRepo } from "../src/repositories/prismaProjectRepo";
import { testCodec } from "./support/envelopeCodec";
import { KEYS, OPTOUT_KEY } from "./support/externalHarness";
import { MemoryNotificationMail } from "./support/memoryNotificationMail";
import { MemoryRealtime } from "./support/memoryRealtime";

/**
 * SEC-D sur un VRAI pg-boss : un transport qui leve une erreur contenant l'adresse du destinataire (comme nodemailer / un serveur SMTP
 * qui repond « 550 5.1.1 <adresse> ») ne laisse l'adresse dans AUCUNE table du schema pgboss (job, archive, schedule...).
 */
const prisma = new PrismaClient();
afterAll(async () => {
  await prisma.$disconnect();
});

class LeakyTransport implements ExternalMailSender {
  /** Destinataires des envois tentes (des taches anterieures de la base de dev peuvent aussi passer par ce travailleur). */
  recipients: string[] = [];
  async send(message: ExternalMailMessage): Promise<void> {
    this.recipients.push(message.to);
    throw Object.assign(new Error(`Can't send mail - all recipients were rejected: 550 5.1.1 <${message.to}>: Recipient address rejected`), {
      code: "EENVELOPE",
      responseCode: 550,
      response: `550 5.1.1 <${message.to}>: Recipient address rejected`,
      command: `RCPT TO:<${message.to}>`,
    });
  }
}

describe("aucune adresse dans le schema pgboss apres un echec d'envoi", () => {
  it("le travailleur relance une erreur neutre ; ni job, ni archive ne contiennent l'adresse", { timeout: 60_000 }, async () => {
    const boss = new PgBoss({ connectionString: process.env.DATABASE_URL! });
    boss.on("error", () => undefined);
    await boss.start();
    try {
      const groupRepo = createPrismaGroupRepo(prisma);
      const authRepo = createPrismaAuthRepo(prisma);
      const pollRepo = createPrismaPollRepo(prisma, testCodec);
      const realtime = new MemoryRealtime();
      const notificationService = createNotificationService({ groupRepo, notificationRepo: createPrismaNotificationRepo(prisma), authRepo, mail: new MemoryNotificationMail(), realtime, webBaseUrl: "http://localhost:3000" });
      const homeInvalidator = createHomeInvalidator({ groupRepo, realtime });
      const transport = new LeakyTransport();
      const moderationRepo = createPrismaModerationRepo(prisma);
      const service = createExternalAccessService({
        repo: createPrismaExternalAccessRepo(prisma, testCodec),
        groupRepo,
        projectRepo: createPrismaProjectRepo(prisma),
        authRepo,
        moderationRepo,
        announcementRepo: createPrismaAnnouncementRepo(prisma),
        eventRepo: createPrismaEventRepo(prisma),
        pollRepo,
        pollOptions: pollRepo,
        keys: KEYS,
    optOutKey: OPTOUT_KEY,
        mailSender: transport,
        scheduler: createPgBossExternalAccessScheduler(boss),
        groupJoin: createGroupService({ repo: groupRepo, moderationRepo, notificationService, homeInvalidator }),
        webBaseUrl: "http://localhost:3000",
      });
      await registerExternalAccessWorkers(boss, service, { sweepCron: null });

      const old = new Date(Date.now() - 3 * 86_400_000);
      const group = await prisma.group.create({ data: { name: `G12B-${randomUUID().slice(0, 8)}`, createdAt: old } });
      const admin = await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, name: "Alice", createdAt: old } });
      await prisma.membership.create({ data: { userId: admin.id, groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF", createdAt: new Date(Date.now() - 3 * 86_400_000) } });
      const event = await prisma.event.create({
        data: { groupId: group.id, organizerUserId: admin.id, createdByUserId: admin.id, titre: "Repas", categorie: "FETE", startsAt: new Date(Date.now() + 5 * 86_400_000), lieu: "Salle", status: "PUBLIE" },
      });
      const local = `fuite-${randomUUID().slice(0, 10)}`;
      const address = `${local}@${local.slice(-8)}.example.test`;
      const invited = await service.invite({ requestingUserId: admin.id, targetType: "EVENEMENT", targetId: event.id, email: address, displayName: "Marie", now: new Date() });
      expect(invited.ok).toBe(true);

      const deadline = Date.now() + 20_000;
      while (Date.now() < deadline && !transport.recipients.includes(address)) await new Promise((r) => setTimeout(r, 300));
      expect(transport.recipients).toContain(address);
      await new Promise((r) => setTimeout(r, 1_500));

      // L'etat de la tache est « retry » (echec) : on lit TOUT le schema pgboss.
      const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`SELECT tablename FROM pg_tables WHERE schemaname = 'pgboss'`;
      expect(tables.map((t) => t.tablename)).toContain("job");
      let failed = 0;
      for (const { tablename } of tables) {
        const hits = await prisma.$queryRawUnsafe<Array<{ n: number }>>(`SELECT COUNT(*)::int AS n FROM pgboss."${tablename.replace(/"/g, "")}" t WHERE t::text ILIKE $1`, `%${local}%`);
        expect({ table: tablename, hits: hits[0]?.n }).toEqual({ table: tablename, hits: 0 });
      }
      const jobs = await prisma.$queryRaw<Array<{ state: string; output: unknown }>>`SELECT state, output FROM pgboss.job WHERE name = ${EXTERNAL_MAIL_QUEUE} AND data->>'invitationId' = ${invited.ok ? invited.value.id : ""}`;
      for (const j of jobs) {
        if (j.state === "retry" || j.state === "failed") {
          failed++;
          expect(JSON.stringify(j.output)).toContain("MAIL_SEND_FAILED:550");
        }
      }
      expect(failed, JSON.stringify(jobs.map((j) => [j.state, j.output]))).toBeGreaterThan(0);
    } finally {
      await boss.stop({ graceful: false });
    }
  });
});
