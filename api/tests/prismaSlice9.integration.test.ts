import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import PgBoss from "pg-boss";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createAnnouncementService, NOTIFY_CLAIM_RETRY_MS } from "../src/domain/announcementService";
import { createHomeInvalidator } from "../src/domain/homeInvalidation";
import { createHomeService } from "../src/domain/homeService";
import { createNotificationService } from "../src/domain/notificationService";
import {
  createPgBossAnnouncementScheduler,
  PUBLISH_ANNOUNCEMENT_QUEUE,
  registerAnnouncementWorkers,
} from "../src/lib/announcementQueue";
import { createPrismaAnnouncementRepo } from "../src/repositories/prismaAnnouncementRepo";
import { createPrismaAuthRepo } from "../src/repositories/prismaAuthRepo";
import { createPrismaGroupRepo } from "../src/repositories/prismaGroupRepo";
import { createPrismaHomeRepo } from "../src/repositories/prismaHomeRepo";
import { createPrismaModerationRepo } from "../src/repositories/prismaModerationRepo";
import { createPrismaNotificationRepo } from "../src/repositories/prismaNotificationRepo";
import { createPrismaProjectRepo } from "../src/repositories/prismaProjectRepo";
import { MemoryNotificationMail } from "./support/memoryNotificationMail";
import { MemoryRealtime } from "./support/memoryRealtime";

/**
 * Tests d'integration contre la base Postgres reelle (tranche 9) : unicite des vues et des confirmations sous
 * concurrence, revendication atomique de la notification, recherche sure, filtres, accueil sans N+1, absence de
 * fuite entre groupes, contraintes de base, et publication programmee par un vrai pg-boss.
 */
const queries: string[] = [];
const prisma = new PrismaClient({ log: [{ emit: "event", level: "query" }] });
prisma.$on("query", (event) => {
  queries.push(event.query);
});

const announcementRepo = createPrismaAnnouncementRepo(prisma);
const groupRepo = createPrismaGroupRepo(prisma);
const projectRepo = createPrismaProjectRepo(prisma);
const authRepo = createPrismaAuthRepo(prisma);
const notificationRepo = createPrismaNotificationRepo(prisma);
const moderationRepo = createPrismaModerationRepo(prisma);
const homeRepo = createPrismaHomeRepo(prisma);
const homeService = createHomeService({ homeRepo, groupRepo, projectRepo });

afterAll(async () => {
  await prisma.$disconnect();
});

const NOW = new Date();
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

async function user(): Promise<string> {
  return (await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, name: "Test" } })).id;
}
async function group(): Promise<string> {
  return (await prisma.group.create({ data: { name: `G-${randomUUID().slice(0, 8)}` } })).id;
}
async function join(userId: string, groupId: string, role: "ADMINISTRATEUR" | "MODERATEUR" | "MEMBRE" = "MEMBRE") {
  await prisma.membership.create({ data: { userId, groupId, role, status: "ACTIF" } });
}
async function announce(groupId: string, authorId: string, over: Partial<Parameters<typeof announcementRepo.create>[0]> = {}) {
  return announcementRepo.create({
    groupId,
    projectId: null,
    createdByUserId: authorId,
    titre: "Titre",
    texte: "Texte",
    niveau: "INFORMATION",
    publishAt: at(-10),
    endsAt: null,
    readConfirmationRequired: false,
    now: at(-10),
    ...over,
  });
}

function buildService(realtime = new MemoryRealtime(), mail = new MemoryNotificationMail(), scheduler?: ReturnType<typeof createPgBossAnnouncementScheduler>) {
  const notificationService = createNotificationService({
    groupRepo,
    notificationRepo,
    authRepo,
    mail,
    realtime,
    webBaseUrl: "http://localhost:3000",
  });
  return {
    mail,
    realtime,
    service: createAnnouncementService({
      groupRepo,
      projectRepo,
      announcementRepo,
      authRepo,
      notificationService,
      homeInvalidator: createHomeInvalidator({ groupRepo, realtime }),
      scheduler,
      moderationRepo,
    }),
  };
}

describe("unicite sous concurrence reelle", () => {
  it("recordView : 20 appels concurrents = une seule ligne, premiere date conservee", async () => {
    const g = await group();
    const author = await user();
    const reader = await user();
    await join(author, g, "ADMINISTRATEUR");
    await join(reader, g);
    const a = await announce(g, author);
    await Promise.all(Array.from({ length: 20 }, (_, i) => announcementRepo.recordView(a.id, reader, at(i))));
    const rows = await prisma.announcementView.findMany({ where: { announcementId: a.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.vuLeAt.getTime()).toBeGreaterThanOrEqual(at(0).getTime());
  });

  it("confirmRead : 20 appels concurrents = une confirmation creee par exactement un appel", async () => {
    const g = await group();
    const author = await user();
    const reader = await user();
    await join(author, g, "ADMINISTRATEUR");
    await join(reader, g);
    const a = await announce(g, author, { readConfirmationRequired: true });
    const results = await Promise.all(Array.from({ length: 20 }, () => announcementRepo.confirmRead(a.id, reader, new Date())));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await prisma.announcementReadConfirmation.count({ where: { announcementId: a.id } })).toBe(1);
  });

  it("la base refuse deux vues ou deux confirmations pour le meme (annonce, utilisateur)", async () => {
    const g = await group();
    const u = await user();
    const a = await announce(g, u);
    await prisma.announcementView.create({ data: { announcementId: a.id, userId: u, vuLeAt: NOW } });
    await expect(prisma.announcementView.create({ data: { announcementId: a.id, userId: u, vuLeAt: NOW } })).rejects.toMatchObject({ code: "P2002" });
    await prisma.announcementReadConfirmation.create({ data: { announcementId: a.id, userId: u, confirmeLeAt: NOW } });
    await expect(
      prisma.announcementReadConfirmation.create({ data: { announcementId: a.id, userId: u, confirmeLeAt: NOW } }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("claimNotification : 15 appels concurrents, un seul gagne", async () => {
    const g = await group();
    const author = await user();
    await join(author, g, "ADMINISTRATEUR");
    const a = await announce(g, author);
    const claims = await Promise.all(Array.from({ length: 15 }, () => announcementRepo.claimNotification(a.id, NOW, NOTIFY_CLAIM_RETRY_MS)));
    expect(claims.filter((c) => c !== null)).toHaveLength(1);
  });

  it("publishDue concurrent : une seule notification par destinataire", async () => {
    const g = await group();
    const author = await user();
    const member = await user();
    await join(author, g, "ADMINISTRATEUR");
    await join(member, g);
    const a = await announce(g, author, { niveau: "IMPORTANT" });
    const { service } = buildService();
    const results = await Promise.all(Array.from({ length: 8 }, () => service.publishDue({ announcementId: a.id, now: NOW })));
    expect(results.filter((r) => r.notified)).toHaveLength(1);
    expect(await prisma.notification.count({ where: { userId: member, type: "ANNONCE_PUBLIEE" } })).toBe(1);
    expect(await prisma.notification.count({ where: { userId: author, type: "ANNONCE_PUBLIEE" } })).toBe(0);
  });
});

describe("diffusion : reprise apres crash, echec partiel, deduplication (base reelle)", () => {
  async function scene(niveau: "IMPORTANT" | "URGENT" = "IMPORTANT") {
    const g = await group();
    const admin = await user();
    const m1 = await user();
    const m2 = await user();
    await join(admin, g, "ADMINISTRATEUR");
    await join(m1, g);
    await join(m2, g);
    const a = await announce(g, admin, { niveau, publishAt: at(-1) });
    return { g, admin, m1, m2, a };
  }
  const count = (userId: string, announcementId: string) => prisma.notification.count({ where: { userId, announcementId } });

  it("crash simule entre la revendication et l'emission : pas « notifiee », reprise par le balayage apres le delai, une notification chacun", async () => {
    const { m1, m2, a } = await scene();
    expect(await announcementRepo.claimNotification(a.id, NOW, NOTIFY_CLAIM_RETRY_MS)).not.toBeNull(); // le processus meurt ici
    const row = await prisma.announcement.findUnique({ where: { id: a.id } });
    expect(row!.notifiedAt).toBeNull();
    expect(row!.notifyClaimedAt).not.toBeNull();

    const { service } = buildService();
    // Revendication fraiche : ni la tache ni le balayage ne la reprennent.
    expect(await service.publishDue({ announcementId: a.id, now: at(3) })).toEqual({ notified: false });
    expect((await announcementRepo.listDueUnnotified(at(3), 100000, NOTIFY_CLAIM_RETRY_MS)).map((x) => x.id)).not.toContain(a.id);
    // Revendication expiree : le balayage la voit et la reprend.
    expect((await announcementRepo.listDueUnnotified(at(11), 100000, NOTIFY_CLAIM_RETRY_MS)).map((x) => x.id)).toContain(a.id);
    const resumed = await service.publishDue({ announcementId: a.id, now: at(11) });
    expect(resumed).toEqual({ notified: true });
    expect(await count(m1, a.id)).toBe(1);
    expect(await count(m2, a.id)).toBe(1);
    expect((await prisma.announcement.findUnique({ where: { id: a.id } }))!.notifiedAt).not.toBeNull();
    expect(await service.publishDue({ announcementId: a.id, now: at(30) })).toEqual({ notified: false });
  });

  it("rejeu complet (emission faite, fin non enregistree) : aucune seconde notification ni second e-mail", async () => {
    const { m1, m2, a } = await scene("URGENT");
    const mail = new MemoryNotificationMail();
    const { service } = buildService(new MemoryRealtime(), mail);
    expect(await service.publishDue({ announcementId: a.id, now: NOW })).toEqual({ notified: true });
    const mails = mail.sent.length;
    expect(mails).toBe(2);
    await prisma.announcement.update({ where: { id: a.id }, data: { notifiedAt: null } }); // crash avant « terminee »
    expect(await service.publishDue({ announcementId: a.id, now: at(11) })).toEqual({ notified: true });
    expect(await count(m1, a.id)).toBe(1);
    expect(await count(m2, a.id)).toBe(1);
    expect(mail.sent).toHaveLength(mails);
  });

  it("l'unicite (personne, annonce) est garantie par la base, sous concurrence", async () => {
    const { g, m1, a } = await scene();
    const results = await Promise.all(
      Array.from({ length: 12 }, () =>
        notificationRepo.createForAnnouncementOnce({
          userId: m1,
          groupId: g,
          announcementId: a.id,
          titre: "Annonce importante : Titre",
          lienUrl: "/x",
          important: true,
          now: NOW,
        }),
      ),
    );
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(new Set(results.map((r) => r.notification.id)).size).toBe(1);
    expect(await count(m1, a.id)).toBe(1);
    // Les autres types de notification (sans annonce) ne sont pas concernes par l'unicite.
    await prisma.notification.createMany({
      data: [
        { userId: m1, groupId: g, type: "SANCTION_APPLIQUEE", titre: "a", lienUrl: "/x" },
        { userId: m1, groupId: g, type: "SANCTION_APPLIQUEE", titre: "b", lienUrl: "/x" },
      ],
    });
    await expect(
      prisma.notification.create({ data: { userId: m1, groupId: g, announcementId: a.id, type: "ANNONCE_PUBLIEE", titre: "dup", lienUrl: "/x" } }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("echec partiel (un destinataire en erreur) : les autres sont notifies, l'annonce est terminee", async () => {
    const { m1, m2, a } = await scene();
    const failingRepo: typeof notificationRepo = {
      ...notificationRepo,
      createForAnnouncementOnce: async (input) => {
        if (input.userId === m1) throw new Error("panne simulee");
        return notificationRepo.createForAnnouncementOnce(input);
      },
    };
    const notificationService = createNotificationService({
      groupRepo,
      notificationRepo: failingRepo,
      authRepo,
      mail: new MemoryNotificationMail(),
      realtime: new MemoryRealtime(),
      webBaseUrl: "http://localhost:3000",
    });
    const service = createAnnouncementService({ groupRepo, projectRepo, announcementRepo, authRepo, notificationService, moderationRepo });
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      expect(await service.publishDue({ announcementId: a.id, now: NOW })).toEqual({ notified: true });
    } finally {
      spy.mockRestore();
    }
    expect(await count(m1, a.id)).toBe(0);
    expect(await count(m2, a.id)).toBe(1);
    expect((await prisma.announcement.findUnique({ where: { id: a.id } }))!.notifiedAt).not.toBeNull();
  });

  it("echec total : revendication liberee, exception remontee, la nouvelle tentative aboutit", async () => {
    const { m1, m2, a } = await scene();
    const brokenRepo: typeof notificationRepo = {
      ...notificationRepo,
      createForAnnouncementOnce: async () => {
        throw new Error("base indisponible");
      },
    };
    const broken = createAnnouncementService({
      groupRepo,
      projectRepo,
      announcementRepo,
      authRepo,
      notificationService: createNotificationService({
        groupRepo,
        notificationRepo: brokenRepo,
        authRepo,
        mail: new MemoryNotificationMail(),
        realtime: new MemoryRealtime(),
        webBaseUrl: "http://localhost:3000",
      }),
      moderationRepo,
    });
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await expect(broken.publishDue({ announcementId: a.id, now: NOW })).rejects.toThrow();
    } finally {
      spy.mockRestore();
    }
    const row = await prisma.announcement.findUnique({ where: { id: a.id } });
    expect(row!.notifiedAt).toBeNull();
    expect(row!.notifyClaimedAt).toBeNull();
    const { service } = buildService();
    expect(await service.publishDue({ announcementId: a.id, now: at(1) })).toEqual({ notified: true });
    expect(await count(m1, a.id)).toBe(1);
    expect(await count(m2, a.id)).toBe(1);
  });

  it("la revendication ne peut etre terminee que par son detenteur (revendication reprise = ancienne terminaison sans effet)", async () => {
    const { a } = await scene();
    const first = await announcementRepo.claimNotification(a.id, NOW, NOTIFY_CLAIM_RETRY_MS);
    const second = await announcementRepo.claimNotification(a.id, at(11), NOTIFY_CLAIM_RETRY_MS);
    expect(first && second).toBeTruthy();
    expect(await announcementRepo.completeNotification(a.id, NOW, at(12))).toBe(false);
    expect(await announcementRepo.completeNotification(a.id, at(11), at(12))).toBe(true);
    expect(await announcementRepo.completeNotification(a.id, at(11), at(13))).toBe(false);
  });
});

describe("droits de l'auteur a l'heure de publication (base reelle)", () => {
  it("moderateur retrograde apres programmation : aucune notification, annonce retiree par le systeme, entree de journal en base", async () => {
    const g = await group();
    const admin = await user();
    const mod = await user();
    const member = await user();
    await join(admin, g, "ADMINISTRATEUR");
    await join(mod, g, "MODERATEUR");
    await join(member, g);
    const a = await announce(g, mod, { niveau: "INFORMATION", publishAt: at(-1) });
    await prisma.membership.updateMany({ where: { userId: mod, groupId: g }, data: { role: "MEMBRE" } });
    const mail = new MemoryNotificationMail();
    const { service } = buildService(new MemoryRealtime(), mail);
    expect(await service.publishDue({ announcementId: a.id, now: NOW })).toEqual({ notified: false });
    expect(await prisma.notification.count({ where: { announcementId: a.id } })).toBe(0);
    expect(mail.sent).toHaveLength(0);
    const row = await prisma.announcement.findUnique({ where: { id: a.id } });
    expect(row!.retireeAt).not.toBeNull();
    expect(row!.retireeParUserId).toBeNull();
    const journal = await prisma.moderationJournalEntry.findMany({ where: { groupId: g, type: "ANNONCE_RETIREE_SYSTEME" } });
    expect(journal).toHaveLength(1);
  });
});

describe("index partiel du balayage et cles etrangeres des auteurs (base reelle)", () => {
  it("index partiel (publishAt) WHERE notifiedAt IS NULL AND retireeAt IS NULL, sans doublon de l'ancien index", async () => {
    const rows = await prisma.$queryRaw<Array<{ indexname: string; indexdef: string }>>`
      SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'announcements'`;
    const partial = rows.find((r) => /WHERE/i.test(r.indexdef) && /notifiedAt/.test(r.indexdef));
    expect(partial, JSON.stringify(rows.map((r) => r.indexname))).toBeTruthy();
    expect(partial!.indexdef).toMatch(/\("publishAt"\)/);
    expect(partial!.indexdef).toMatch(/"retireeAt" IS NULL/);
    expect(partial!.indexdef).toMatch(/"notifiedAt" IS NULL/);
    expect(rows.some((r) => r.indexname === "announcements_notifiedAt_publishAt_idx")).toBe(false);
    expect(rows.some((r) => r.indexname === "announcements_retireeParUserId_idx")).toBe(true);
  });

  it("le balayage utilise l'index partiel (plan d'execution, tables petites : index force)", async () => {
    const plan = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL enable_seqscan = off`;
      return tx.$queryRaw<Array<{ "QUERY PLAN": string }>>`
        EXPLAIN SELECT id FROM announcements WHERE "notifiedAt" IS NULL AND "retireeAt" IS NULL AND "publishAt" <= now() ORDER BY "publishAt" LIMIT 50`;
    });
    expect(plan.map((p) => p["QUERY PLAN"]).join("\n")).toMatch(/announcements_publishAt_unnotified_idx/);
  });

  it("une annonce ne peut pas citer un auteur inexistant", async () => {
    const g = await group();
    await expect(
      prisma.announcement.create({ data: { groupId: g, createdByUserId: randomUUID(), titre: "t", texte: "x", publishAt: NOW } }),
    ).rejects.toMatchObject({ code: "P2003" });
  });

  it("un utilisateur auteur d'annonces ne peut pas etre supprime (historique conserve)", async () => {
    const g = await group();
    const u = await user();
    await announce(g, u);
    await expect(prisma.user.delete({ where: { id: u } })).rejects.toThrow(/announcements_createdByUserId_fkey/);
  });

  it("retireeParUserId inconnu refuse ; a la suppression de la personne qui a retire, la trace est remise a NULL", async () => {
    const g = await group();
    const author = await user();
    const mod = await user();
    const a = await announce(g, author);
    await expect(announcementRepo.retireIfActive(a.id, randomUUID(), NOW)).rejects.toThrow();
    await announcementRepo.retireIfActive(a.id, mod, NOW);
    expect((await prisma.announcement.findUnique({ where: { id: a.id } }))!.retireeParUserId).toBe(mod);
    await prisma.user.delete({ where: { id: mod } });
    const after = await prisma.announcement.findUnique({ where: { id: a.id } });
    expect(after!.retireeAt).not.toBeNull();
    expect(after!.retireeParUserId).toBeNull();
  });
});

describe("contraintes de base", () => {
  it("endsAt doit etre strictement posterieur a publishAt", async () => {
    const g = await group();
    const u = await user();
    await expect(announce(g, u, { publishAt: at(0), endsAt: at(0) })).rejects.toThrow();
    await expect(announce(g, u, { publishAt: at(0), endsAt: at(-1) })).rejects.toThrow();
    await expect(announce(g, u, { publishAt: at(0), endsAt: at(1) })).resolves.toBeTruthy();
  });

  it("longueurs bornees en base (titre 1-120, texte 1-5000)", async () => {
    const g = await group();
    const u = await user();
    await expect(announce(g, u, { titre: "" })).rejects.toThrow();
    await expect(announce(g, u, { titre: "x".repeat(121) })).rejects.toThrow();
    await expect(announce(g, u, { texte: "" })).rejects.toThrow();
    await expect(announce(g, u, { texte: "y".repeat(5001) })).rejects.toThrow();
  });

  it("supprimer un groupe supprime ses annonces, vues et confirmations (cascade)", async () => {
    const g = await group();
    const u = await user();
    const a = await announce(g, u);
    await announcementRepo.recordView(a.id, u, NOW);
    await announcementRepo.confirmRead(a.id, u, NOW);
    await prisma.group.delete({ where: { id: g } });
    expect(await prisma.announcement.count({ where: { id: a.id } })).toBe(0);
    expect(await prisma.announcementView.count({ where: { announcementId: a.id } })).toBe(0);
  });
});

describe("recherche, filtres, pagination (base reelle)", () => {
  it("jokers et quotes traites comme du texte, insensible a la casse", async () => {
    const g = await group();
    const u = await user();
    await join(u, g, "ADMINISTRATEUR");
    await announce(g, u, { titre: "Remise 50%", texte: "abc" });
    await announce(g, u, { titre: "Nom_avec_tiret", texte: "abc" });
    await announce(g, u, { titre: "Rien", texte: "d'Artagnan" });
    const { service } = buildService();
    const search = async (q: string) => {
      const r = await service.list({ groupId: g, requestingUserId: u, q, now: NOW });
      if (!r.ok) throw new Error(r.error);
      return r.value.items.map((i) => i.announcement.titre);
    };
    expect(await search("%")).toEqual(["Remise 50%"]);
    expect(await search("_")).toEqual(["Nom_avec_tiret"]);
    expect(await search("REMISE")).toEqual(["Remise 50%"]);
    expect(await search("d'art")).toEqual(["Rien"]);
    expect(await search("'; DROP TABLE announcements; --")).toEqual([]);
    expect(await search("\\")).toEqual([]);
    expect(await prisma.announcement.count({ where: { groupId: g } })).toBe(3);
  });

  it("sections en cours / archives / programmees / retirees, filtres projet et niveau, pagination", async () => {
    const g = await group();
    const admin = await user();
    const member = await user();
    await join(admin, g, "ADMINISTRATEUR");
    await join(member, g);
    const project = await prisma.project.create({ data: { groupId: g, name: "Lac", createdByUserId: admin } });
    await announce(g, admin, { titre: "en cours", publishAt: at(-5), endsAt: at(60) });
    await announce(g, admin, { titre: "archive", publishAt: at(-100), endsAt: at(-10) });
    await announce(g, admin, { titre: "borne", publishAt: at(-90), endsAt: NOW });
    await announce(g, admin, { titre: "programmee", publishAt: at(30) });
    const retired = await announce(g, admin, { titre: "retiree", projectId: project.id, niveau: "IMPORTANT" });
    await announcementRepo.retireIfActive(retired.id, admin, NOW);
    const { service } = buildService();
    const titles = async (who: string, section: "EN_COURS" | "ARCHIVEES" | "PROGRAMMEES" | "RETIREES") => {
      const r = await service.list({ groupId: g, requestingUserId: who, section, now: NOW });
      if (!r.ok) throw new Error(r.error);
      return r.value.items.map((i) => i.announcement.titre);
    };
    expect(await titles(member, "EN_COURS")).toEqual(["en cours"]);
    expect(await titles(member, "ARCHIVEES")).toEqual(["borne", "archive"]);
    expect(await titles(member, "PROGRAMMEES")).toEqual([]);
    expect(await titles(member, "RETIREES")).toEqual([]);
    expect(await titles(admin, "PROGRAMMEES")).toEqual(["programmee"]);
    expect(await titles(admin, "RETIREES")).toEqual(["retiree"]);

    const byProject = await service.list({ groupId: g, requestingUserId: admin, section: "RETIREES", projectId: project.id, now: NOW });
    expect(byProject.ok && byProject.value.items).toHaveLength(1);
    const byLevel = await service.list({ groupId: g, requestingUserId: admin, section: "RETIREES", niveau: "URGENT", now: NOW });
    expect(byLevel.ok && byLevel.value.items).toHaveLength(0);
    const page = await service.list({ groupId: g, requestingUserId: member, section: "ARCHIVEES", limit: 1, offset: 1, now: NOW });
    expect(page.ok && page.value).toMatchObject({ total: 2 });
    expect(page.ok && page.value.items).toHaveLength(1);
  });

  it("aucune fuite entre groupes ni vers un non-membre", async () => {
    const g1 = await group();
    const g2 = await group();
    const a1 = await user();
    const a2 = await user();
    const outsider = await user();
    await join(a1, g1, "ADMINISTRATEUR");
    await join(a2, g2, "ADMINISTRATEUR");
    const secret = await announce(g1, a1, { titre: "secret du groupe 1" });
    const { service } = buildService();
    const own = await service.list({ groupId: g2, requestingUserId: a2, now: NOW });
    expect(own.ok && own.value.items).toHaveLength(0);
    expect(await service.list({ groupId: g1, requestingUserId: a2, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await service.list({ groupId: g1, requestingUserId: outsider, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await service.get({ announcementId: secret.id, requestingUserId: a2, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await service.confirmRead({ announcementId: secret.id, requestingUserId: a2, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await service.recordView({ announcementId: secret.id, requestingUserId: outsider, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await prisma.announcementView.count({ where: { announcementId: secret.id } })).toBe(0);
  });
});

describe("accueil : action attendue et nombre de requetes constant", () => {
  async function seedGroupsWithAnnouncements(userId: string, count: number) {
    for (let i = 0; i < count; i++) {
      const g = await group();
      const author = await user();
      await join(userId, g);
      await join(author, g, "ADMINISTRATEUR");
      await announce(g, author, { titre: `A${i}`, niveau: i % 2 === 0 ? "URGENT" : "IMPORTANT", readConfirmationRequired: true });
    }
  }

  it("annonce a confirmer = action attendue ; disparait apres « J'ai lu », pour l'auteur, ou si retiree / terminee / programmee / projet clos", async () => {
    const g = await group();
    const author = await user();
    const reader = await user();
    await join(author, g, "ADMINISTRATEUR");
    await join(reader, g);
    const pending = await announce(g, author, { titre: "Coupure d'eau", niveau: "URGENT", readConfirmationRequired: true });
    await announce(g, author, { titre: "pas de confirmation", readConfirmationRequired: false });
    await announce(g, author, { titre: "terminee", readConfirmationRequired: true, publishAt: at(-100), endsAt: at(-1) });
    await announce(g, author, { titre: "programmee", readConfirmationRequired: true, publishAt: at(60) });
    const gone = await announce(g, author, { titre: "retiree", readConfirmationRequired: true });
    await announcementRepo.retireIfActive(gone.id, author, NOW);
    const closed = await prisma.project.create({ data: { groupId: g, name: "Clos", createdByUserId: author, status: "CLOS", closedAt: NOW } });
    await announce(g, author, { titre: "projet clos", readConfirmationRequired: true, projectId: closed.id });

    const facts = await homeRepo.loadHomeFacts(reader, NOW);
    expect(facts.pendingAnnouncements.map((a) => a.announcementId)).toEqual([pending.id]);
    const home = await homeService.getHome({ userId: reader, now: NOW });
    const item = home.find((h) => h.groupId === g)!;
    expect(item.actionsAttendues).toBe(1);
    expect(item.ligneInfo.texte).toBe("Annonce urgente : Coupure d'eau");

    expect((await homeRepo.loadHomeFacts(author, NOW)).pendingAnnouncements).toEqual([]);
    await announcementRepo.confirmRead(pending.id, reader, NOW);
    expect((await homeRepo.loadHomeFacts(reader, NOW)).pendingAnnouncements).toEqual([]);
  });

  it("un membre en attente ou d'un autre groupe ne voit aucune action", async () => {
    const g = await group();
    const author = await user();
    const pendingMember = await user();
    const stranger = await user();
    await join(author, g, "ADMINISTRATEUR");
    await prisma.membership.create({ data: { userId: pendingMember, groupId: g, role: "MEMBRE", status: "EN_ATTENTE" } });
    await announce(g, author, { readConfirmationRequired: true });
    expect((await homeRepo.loadHomeFacts(pendingMember, NOW)).pendingAnnouncements).toEqual([]);
    expect((await homeRepo.loadHomeFacts(stranger, NOW)).pendingAnnouncements).toEqual([]);
  });

  it("nombre de requetes CONSTANT avec 1 puis 20 groupes (16 = BEGIN + 14 lectures + COMMIT)", async () => {
    const solo = await user();
    await seedGroupsWithAnnouncements(solo, 1);
    const many = await user();
    await seedGroupsWithAnnouncements(many, 20);

    queries.length = 0;
    const soloFacts = await homeRepo.loadHomeFacts(solo, NOW);
    const soloCount = queries.length;
    queries.length = 0;
    const manyFacts = await homeRepo.loadHomeFacts(many, NOW);
    const manyCount = queries.length;

    expect(soloFacts.pendingAnnouncements).toHaveLength(1);
    expect(manyFacts.pendingAnnouncements).toHaveLength(20);
    expect(manyCount).toBe(soloCount);
    expect(manyCount).toBeLessThanOrEqual(16);
  });
});

describe("accueil : l'Urgent passe avant la troncature a 100 annonces a confirmer (base reelle)", () => {
  it("une annonce Urgent ancienne reste visible meme noyee sous plus de 100 annonces plus recentes", async () => {
    const g = await group();
    const author = await user();
    const reader = await user();
    await join(author, g, "ADMINISTRATEUR");
    await join(reader, g);
    const urgent = await announce(g, author, { titre: "Urgente ancienne", niveau: "URGENT", readConfirmationRequired: true, publishAt: at(-5000), now: at(-5000) });
    await prisma.announcement.createMany({
      data: Array.from({ length: 105 }, (_, i) => ({
        groupId: g,
        createdByUserId: author,
        titre: `Info ${i}`,
        texte: "t",
        niveau: i % 2 === 0 ? ("INFORMATION" as const) : ("IMPORTANT" as const),
        publishAt: at(-i - 1),
        readConfirmationRequired: true,
      })),
    });
    const facts = await homeRepo.loadHomeFacts(reader, NOW);
    expect(facts.pendingAnnouncements).toHaveLength(100);
    expect(facts.pendingAnnouncements[0]!.announcementId).toBe(urgent.id);
    expect(facts.pendingAnnouncements.some((a) => a.announcementId === urgent.id)).toBe(true);
    const home = await homeService.getHome({ userId: reader, now: NOW });
    expect(home.find((h) => h.groupId === g)!.ligneInfo.texte).toBe("Annonce urgente : Urgente ancienne");
  });
});

describe("liste et « a la une » : requetes constantes", () => {
  it("la liste de 30 annonces coute autant de requetes que celle de 1 (pas de N+1)", async () => {
    const g1 = await group();
    const g2 = await group();
    const admin1 = await user();
    const admin2 = await user();
    await join(admin1, g1, "ADMINISTRATEUR");
    await join(admin2, g2, "ADMINISTRATEUR");
    await announce(g1, admin1);
    for (let i = 0; i < 30; i++) await announce(g2, admin2, { titre: `A${i}`, publishAt: at(-i - 1) });
    const { service } = buildService();

    queries.length = 0;
    await service.list({ groupId: g1, requestingUserId: admin1, now: NOW });
    const one = queries.length;
    queries.length = 0;
    const many = await service.list({ groupId: g2, requestingUserId: admin2, now: NOW });
    expect(many.ok && many.value.items).toHaveLength(20);
    expect(queries.length).toBe(one);
  });
});

describe("publication programmee par un vrai pg-boss", () => {
  it("tache differee : notifie une fois a l'heure, meme envoyee deux fois ; retiree avant l'heure = rien", async () => {
    const boss = new PgBoss({ connectionString: process.env.DATABASE_URL! });
    boss.on("error", () => undefined);
    await boss.start();
    try {
      const g = await group();
      const admin = await user();
      const member = await user();
      await join(admin, g, "ADMINISTRATEUR");
      await join(member, g);
      const scheduler = createPgBossAnnouncementScheduler(boss);
      const { service } = buildService(new MemoryRealtime(), new MemoryNotificationMail(), scheduler);
      await registerAnnouncementWorkers(boss, service, { sweepCron: null });

      const soon = new Date(Date.now() + 2500);
      const created = await service.create({
        groupId: g,
        requestingUserId: admin,
        titre: "Programmee",
        texte: "Texte",
        niveau: "IMPORTANT",
        publishAt: soon,
        now: new Date(),
      });
      if (!created.ok) throw new Error(created.error);
      // Avant l'heure : rien.
      expect(await prisma.notification.count({ where: { userId: member, type: "ANNONCE_PUBLIEE" } })).toBe(0);
      // Double envoi de la meme tache.
      await boss.send(PUBLISH_ANNOUNCEMENT_QUEUE, { announcementId: created.value.id }, { startAfter: soon });

      const retired = await service.create({
        groupId: g,
        requestingUserId: admin,
        titre: "A retirer",
        texte: "Texte",
        niveau: "IMPORTANT",
        publishAt: new Date(Date.now() + 2500),
        now: new Date(),
      });
      if (!retired.ok) throw new Error(retired.error);
      await service.retire({ announcementId: retired.value.id, requestingUserId: admin, now: new Date() });

      const deadline = Date.now() + 20_000;
      while (Date.now() < deadline) {
        if ((await prisma.notification.count({ where: { userId: member, type: "ANNONCE_PUBLIEE" } })) >= 1) break;
        await new Promise((r) => setTimeout(r, 300));
      }
      await new Promise((r) => setTimeout(r, 2500));
      const notifications = await prisma.notification.findMany({ where: { userId: member, type: "ANNONCE_PUBLIEE" } });
      expect(notifications).toHaveLength(1);
      expect(notifications[0]!.titre).toBe("Annonce importante : Programmee");
      expect((await prisma.announcement.findUnique({ where: { id: created.value.id } }))!.notifiedAt).not.toBeNull();
      expect((await prisma.announcement.findUnique({ where: { id: retired.value.id } }))!.notifiedAt).toBeNull();
    } finally {
      await boss.stop({ graceful: false });
    }
  }, 40_000);
});
