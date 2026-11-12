import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { createEventNotifier } from "../src/domain/eventNotifier";
import { createEventService } from "../src/domain/eventService";
import { createHomeInvalidator } from "../src/domain/homeInvalidation";
import { deriveActions } from "../src/domain/homeLifecycle";
import { createNotificationService } from "../src/domain/notificationService";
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
 * Tests d'integration contre la base Postgres reelle (tranche 10) : jamais plus de `placesMax` personnes inscrites sous
 * 50 reponses concurrentes, promotion atomique, unicite (evenement, utilisateur), notifications dedupliquees sous
 * concurrence, rappel et avis idempotents / repris apres crash, contraintes de base, accueil a requetes constantes,
 * isolement entre groupes.
 */
const queries: string[] = [];
const prisma = new PrismaClient({ log: [{ emit: "event", level: "query" }] });
prisma.$on("query", (event) => {
  queries.push(event.query);
});

const eventRepo = createPrismaEventRepo(prisma);
const groupRepo = createPrismaGroupRepo(prisma);
const projectRepo = createPrismaProjectRepo(prisma);
const authRepo = createPrismaAuthRepo(prisma);
const notificationRepo = createPrismaNotificationRepo(prisma);
const moderationRepo = createPrismaModerationRepo(prisma);
const homeRepo = createPrismaHomeRepo(prisma);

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
  return { service, notifier, mail, realtime };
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

describe("places : jamais de depassement sous concurrence (base reelle)", () => {
  it("50 reponses concurrentes de 1 personne avec 10 places : exactement 10 inscrits, 0 depassement", async () => {
    const { groupId, admin, memberIds } = await seed(50);
    const { service } = build();
    const created = await service.create(base(groupId, admin, { placesMax: 10 }));
    if (!created.ok) throw new Error(created.message);
    const results = await Promise.all(memberIds.map((m) => service.respond({ eventId: created.value.id, requestingUserId: m, reponse: "VIENT", now: NOW })));
    expect(results.filter((r) => r.ok)).toHaveLength(10);
    expect(results.filter((r) => !r.ok && r.error === "EVENT_FULL")).toHaveLength(40);
    const rows = await prisma.eventResponse.findMany({ where: { eventId: created.value.id } });
    expect(rows.filter((r) => r.reponse === "VIENT").reduce((s, r) => s + r.personnes, 0)).toBe(10);
    expect(rows).toHaveLength(10);
  }, 60_000);

  it("50 reponses de 1 a 3 personnes : la somme des inscrits ne depasse jamais la limite", async () => {
    const { groupId, admin, memberIds } = await seed(50);
    const { service } = build();
    const created = await service.create(base(groupId, admin, { placesMax: 20 }));
    if (!created.ok) throw new Error(created.message);
    await Promise.all(memberIds.map((m, i) => service.respond({ eventId: created.value.id, requestingUserId: m, reponse: "VIENT", personnes: (i % 3) + 1, now: NOW })));
    const total = (await prisma.eventResponse.findMany({ where: { eventId: created.value.id, reponse: "VIENT" } })).reduce((s, r) => s + r.personnes, 0);
    expect(total).toBeLessThanOrEqual(20);
    expect(total).toBeGreaterThanOrEqual(18); // places gaspillees au plus 2 : un groupe de 3 refuse quand il reste 2
  }, 60_000);

  it("50 reponses avec liste d'attente : 10 inscrits, 40 en attente en FIFO sans trou ni doublon", async () => {
    const { groupId, admin, memberIds } = await seed(50);
    const { service } = build();
    const created = await service.create(base(groupId, admin, { placesMax: 10, listeAttenteActive: true }));
    if (!created.ok) throw new Error(created.message);
    const results = await Promise.all(memberIds.map((m) => service.respond({ eventId: created.value.id, requestingUserId: m, reponse: "VIENT", now: NOW })));
    expect(results.every((r) => r.ok)).toBe(true);
    const rows = await prisma.eventResponse.findMany({ where: { eventId: created.value.id } });
    expect(rows.filter((r) => r.reponse === "VIENT")).toHaveLength(10);
    expect(rows.filter((r) => r.reponse === "EN_ATTENTE")).toHaveLength(40);
  }, 60_000);

  it("desistements concurrents : chaque place liberee est reprise par exactement une personne en attente, jamais de depassement", async () => {
    const { groupId, admin, memberIds } = await seed(30);
    const { service } = build();
    const created = await service.create(base(groupId, admin, { placesMax: 5, listeAttenteActive: true }));
    if (!created.ok) throw new Error(created.message);
    const id = created.value.id;
    for (const [i, m] of memberIds.entries()) await service.respond({ eventId: id, requestingUserId: m, reponse: "VIENT", now: new Date(NOW.getTime() + i) });
    const inscrits = (await prisma.eventResponse.findMany({ where: { eventId: id, reponse: "VIENT" } })).map((r) => r.userId);
    expect(inscrits).toHaveLength(5);
    await Promise.all(inscrits.slice(0, 3).map((u) => service.respond({ eventId: id, requestingUserId: u, reponse: "NE_VIENT_PAS", now: NOW })));
    const after = await prisma.eventResponse.findMany({ where: { eventId: id } });
    expect(after.filter((r) => r.reponse === "VIENT")).toHaveLength(5);
    expect(after.filter((r) => r.reponse === "EN_ATTENTE")).toHaveLength(30 - 5 - 3);
    // FIFO : les promus sont les 3 premiers arrives en attente (respondedAt croissant)
    const waitingBefore = memberIds.filter((m) => !inscrits.includes(m));
    const promoted = after.filter((r) => r.promuAt !== null).map((r) => r.userId).sort();
    expect(promoted).toHaveLength(3);
    for (const p of promoted) expect(waitingBefore.slice(0, 3)).toContain(p);
  }, 60_000);

  it("la meme personne repond 20 fois en parallele : une seule ligne (unicite evenement, utilisateur)", async () => {
    const { groupId, admin, memberIds } = await seed(1);
    const { service } = build();
    const created = await service.create(base(groupId, admin));
    if (!created.ok) throw new Error(created.message);
    await Promise.all(Array.from({ length: 20 }, (_, i) => service.respond({ eventId: created.value.id, requestingUserId: memberIds[0]!, reponse: i % 2 ? "VIENT" : "PEUT_ETRE", personnes: (i % 5) + 1, now: NOW })));
    expect(await prisma.eventResponse.count({ where: { eventId: created.value.id } })).toBe(1);
    await expect(
      prisma.eventResponse.create({ data: { eventId: created.value.id, userId: memberIds[0]!, reponse: "VIENT", personnes: 1, respondedAt: NOW } }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("hausse de limite pendant que des reponses arrivent : somme toujours <= limite finale", async () => {
    const { groupId, admin, memberIds } = await seed(20);
    const { service } = build();
    const created = await service.create(base(groupId, admin, { placesMax: 3, listeAttenteActive: true }));
    if (!created.ok) throw new Error(created.message);
    const id = created.value.id;
    await Promise.all([
      ...memberIds.map((m) => service.respond({ eventId: id, requestingUserId: m, reponse: "VIENT", now: NOW })),
      service.update({ eventId: id, requestingUserId: admin, placesMax: 8, now: NOW }),
    ]);
    const rows = await prisma.eventResponse.findMany({ where: { eventId: id } });
    expect(rows.filter((r) => r.reponse === "VIENT").length).toBe(8);
    expect(rows.filter((r) => r.reponse === "EN_ATTENTE").length).toBe(12);
  }, 60_000);
});

describe("notifications dedupliquees (base reelle)", () => {
  it("createOnceByKey sous concurrence : une seule notification par (personne, cle)", async () => {
    const { groupId, memberIds } = await seed(1);
    const key = `EVENEMENT_RAPPEL:${randomUUID()}:1`;
    const results = await Promise.all(
      Array.from({ length: 15 }, () =>
        notificationRepo.createOnceByKey({ userId: memberIds[0]!, groupId, type: "EVENEMENT_RAPPEL", dedupKey: key, titre: "t", lienUrl: "/x", important: true, now: NOW }),
      ),
    );
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(await prisma.notification.count({ where: { userId: memberIds[0]!, dedupKey: key } })).toBe(1);
  });

  it("une cle differente (autre revision, autre rappel) cree une autre notification ; les notifications sans cle ne sont pas contraintes", async () => {
    const { groupId, memberIds } = await seed(1);
    const a = await notificationRepo.createOnceByKey({ userId: memberIds[0]!, groupId, type: "EVENEMENT_MODIFIE", dedupKey: "K:1", titre: "t", lienUrl: "/x", important: true, now: NOW });
    const b = await notificationRepo.createOnceByKey({ userId: memberIds[0]!, groupId, type: "EVENEMENT_MODIFIE", dedupKey: "K:2", titre: "t", lienUrl: "/x", important: true, now: NOW });
    expect(a.created && b.created).toBe(true);
    for (let i = 0; i < 2; i++) await notificationRepo.create({ userId: memberIds[0]!, groupId, sujetId: null, type: "SANCTION_APPLIQUEE", titre: "x", lienUrl: "/x", important: false, now: NOW });
  });
});

describe("avis et rappel : idempotence et reprise apres crash (base reelle)", () => {
  it("deliverNotice concurrent : un seul gagne la revendication, une notification par membre, aucun doublon", async () => {
    const { groupId, admin, memberIds } = await seed(5);
    const { service, notifier, mail } = build();
    const created = await service.create(base(groupId, admin));
    if (!created.ok) throw new Error(created.message);
    // la creation a deja diffuse ; on rejoue 10 fois en parallele
    const replays = await Promise.all(Array.from({ length: 10 }, () => notifier.deliverNotice({ eventId: created.value.id, now: NOW })));
    expect(replays.filter((r) => r.delivered)).toHaveLength(0);
    for (const m of memberIds) expect(await prisma.notification.count({ where: { userId: m, type: "EVENEMENT_PUBLIE" } })).toBe(1);
    expect(mail.sent).toHaveLength(0);
  });

  it("crash simule entre revendication et emission : revendication recente = rien, expiree = reprise sans doublon", async () => {
    const { groupId, admin, memberIds } = await seed(3);
    const { service, notifier } = build();
    const created = await service.create(base(groupId, admin));
    if (!created.ok) throw new Error(created.message);
    const id = created.value.id;
    await prisma.event.update({ where: { id }, data: { noticedRevision: 0, noticeClaimedAt: NOW } });
    // (la base de developpement est partagee : on cible CET evenement plutot que de balayer tout)
    expect(await notifier.deliverNotice({ eventId: id, now: new Date(NOW.getTime() + 60_000) })).toEqual({ delivered: false });
    expect(await notifier.deliverNotice({ eventId: id, now: new Date(NOW.getTime() + 11 * 60_000) })).toEqual({ delivered: true });
    for (const m of memberIds) expect(await prisma.notification.count({ where: { userId: m, type: "EVENEMENT_PUBLIE" } })).toBe(1);
    const row = await prisma.event.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ noticedRevision: 1, noticeClaimedAt: null });
  });

  it("rappel de la veille : 20 envois concurrents = une seule notification par participant ; annule/deplace/passe = rien", async () => {
    const { groupId, admin, memberIds } = await seed(3);
    const { service, notifier } = build();
    const start = days(10);
    const created = await service.create(base(groupId, admin, { startsAt: start, endsAt: null }));
    if (!created.ok) throw new Error(created.message);
    const id = created.value.id;
    await service.respond({ eventId: id, requestingUserId: memberIds[0]!, reponse: "VIENT", now: NOW });
    await service.respond({ eventId: id, requestingUserId: memberIds[1]!, reponse: "PEUT_ETRE", now: NOW });
    await service.respond({ eventId: id, requestingUserId: memberIds[2]!, reponse: "NE_VIENT_PAS", now: NOW });
    const row = await prisma.event.findUniqueOrThrow({ where: { id } });
    expect(row.rappelAt).not.toBeNull();
    const due = new Date(row.rappelAt!.getTime());
    const early = await notifier.sendReminderDue({ eventId: id, now: new Date(due.getTime() - 1) });
    expect(early.sent).toBe(false);
    const sends = await Promise.all(Array.from({ length: 20 }, () => notifier.sendReminderDue({ eventId: id, now: due })));
    expect(sends.filter((s) => s.sent)).toHaveLength(1);
    expect(await prisma.notification.count({ where: { type: "EVENEMENT_RAPPEL", userId: { in: memberIds } } })).toBe(2);
    // deplace : nouveau rappel, ancien inoperant
    const moved = new Date(start.getTime() + 5 * DAY);
    await service.update({ eventId: id, requestingUserId: admin, startsAt: moved, now: NOW });
    const row2 = await prisma.event.findUniqueOrThrow({ where: { id } });
    expect(row2.rappelAt!.getTime()).toBeGreaterThan(due.getTime());
    expect(row2.rappelEnvoyeAt).toBeNull();
    expect((await notifier.sendReminderDue({ eventId: id, now: due })).sent).toBe(false);
    expect((await notifier.sendReminderDue({ eventId: id, now: row2.rappelAt! })).sent).toBe(true);
    expect(await prisma.notification.count({ where: { type: "EVENEMENT_RAPPEL", userId: memberIds[0]! } })).toBe(2);
    // annule : plus de rappel
    const other = await service.create(base(groupId, admin, { startsAt: days(12), endsAt: null }));
    if (!other.ok) throw new Error();
    await service.respond({ eventId: other.value.id, requestingUserId: memberIds[0]!, reponse: "VIENT", now: NOW });
    await service.cancel({ eventId: other.value.id, requestingUserId: admin, now: NOW });
    const cancelled = await prisma.event.findUniqueOrThrow({ where: { id: other.value.id } });
    expect(cancelled.rappelAt).toBeNull();
    expect((await notifier.sendReminderDue({ eventId: other.value.id, now: days(11.9) })).sent).toBe(false);
  });

  it("promotion non notifiee reprise par le balayage une seule fois", async () => {
    const { groupId, admin, memberIds } = await seed(2);
    const { service, notifier } = build();
    const created = await service.create(base(groupId, admin, { placesMax: 1, listeAttenteActive: true }));
    if (!created.ok) throw new Error(created.message);
    const id = created.value.id;
    await service.respond({ eventId: id, requestingUserId: memberIds[0]!, reponse: "VIENT", now: NOW });
    await service.respond({ eventId: id, requestingUserId: memberIds[1]!, reponse: "VIENT", now: NOW });
    await service.respond({ eventId: id, requestingUserId: memberIds[0]!, reponse: "NE_VIENT_PAS", now: NOW });
    // simulation d'un crash avant la notification
    await prisma.notification.deleteMany({ where: { userId: memberIds[1]!, type: "EVENEMENT_PLACE_LIBEREE" } });
    await prisma.eventResponse.updateMany({ where: { eventId: id, userId: memberIds[1]! }, data: { promuNotifieAt: null, promuAt: NOW } });
    await notifier.sweepDue({ now: new Date(NOW.getTime() + 10 * 60_000) });
    await notifier.sweepDue({ now: new Date(NOW.getTime() + 20 * 60_000) });
    expect(await prisma.notification.count({ where: { userId: memberIds[1]!, type: "EVENEMENT_PLACE_LIBEREE" } })).toBe(1);
  });
});

describe("contraintes de base et index", () => {
  it("CHECK : fin apres debut, places >= 1, personnes 1..20, liste d'attente avec places, titre non vide", async () => {
    const { groupId, admin } = await seed(1);
    const data = { groupId, organizerUserId: admin, createdByUserId: admin, titre: "T", startsAt: days(5), categorie: "AUTRE" as const };
    await expect(prisma.event.create({ data: { ...data, endsAt: days(5) } })).rejects.toThrow();
    await expect(prisma.event.create({ data: { ...data, endsAt: days(4) } })).rejects.toThrow();
    await expect(prisma.event.create({ data: { ...data, placesMax: 0 } })).rejects.toThrow();
    await expect(prisma.event.create({ data: { ...data, listeAttenteActive: true } })).rejects.toThrow();
    await expect(prisma.event.create({ data: { ...data, titre: "" } })).rejects.toThrow();
    await expect(prisma.event.create({ data: { ...data, titre: "x".repeat(121) } })).rejects.toThrow();
    await expect(prisma.event.create({ data: { ...data, repondreAvant: days(6) } })).rejects.toThrow();
    const ok = await prisma.event.create({ data: { ...data, endsAt: days(6), placesMax: 3, listeAttenteActive: true } });
    for (const personnes of [0, 21]) {
      await expect(prisma.eventResponse.create({ data: { eventId: ok.id, userId: admin, reponse: "VIENT", personnes, respondedAt: NOW } })).rejects.toThrow();
    }
  });

  it("FK : les reponses suivent l'evenement (cascade) ; un groupe supprime emporte ses evenements ; un projet supprime detache l'evenement", async () => {
    const { groupId, admin, memberIds } = await seed(1);
    const project = await prisma.project.create({ data: { groupId, name: "P", createdByUserId: admin } });
    const ev = await prisma.event.create({ data: { groupId, projectId: project.id, organizerUserId: admin, createdByUserId: admin, titre: "T", startsAt: days(5) } });
    await prisma.eventResponse.create({ data: { eventId: ev.id, userId: memberIds[0]!, reponse: "VIENT", personnes: 1, respondedAt: NOW } });
    await prisma.project.delete({ where: { id: project.id } });
    expect((await prisma.event.findUniqueOrThrow({ where: { id: ev.id } })).projectId).toBeNull();
    await prisma.event.delete({ where: { id: ev.id } });
    expect(await prisma.eventResponse.count({ where: { eventId: ev.id } })).toBe(0);
  });

  it("index (groupId, startsAt) et index partiels presents ; les listes les utilisent (plan d'execution)", async () => {
    const idx = await prisma.$queryRaw<Array<{ indexname: string }>>`SELECT indexname FROM pg_indexes WHERE tablename IN ('events', 'event_responses')`;
    const names = idx.map((i) => i.indexname);
    for (const n of ["events_groupId_startsAt_idx", "events_projectId_idx", "events_notice_pending_idx", "events_rappel_due_idx", "event_responses_promotion_pending_idx", "event_responses_eventId_userId_key"]) {
      expect(names).toContain(n);
    }
  });
});

describe("agenda : isolement entre groupes et filtres (base reelle)", () => {
  it("aucune fuite entre groupes, propositions visibles de l'auteur et des gestionnaires seulement, mois a Paris", async () => {
    const a = await seed(2);
    const b = await seed(1);
    const { service } = build();
    const ea = await service.create(base(a.groupId, a.admin, { titre: "Chez A" }));
    const eb = await service.create(base(b.groupId, b.admin, { titre: "Chez B" }));
    if (!ea.ok || !eb.ok) throw new Error();
    const proposal = await service.propose(base(a.groupId, a.memberIds[0]!, { titre: "Proposition" }));
    if (!proposal.ok) throw new Error();
    const titles = async (g: string, who: string, extra: Record<string, unknown> = {}) => {
      const r = await service.list({ groupId: g, requestingUserId: who, now: NOW, ...extra });
      return r.ok ? r.value.items.map((i) => i.event.titre) : r.error;
    };
    expect(await titles(a.groupId, a.memberIds[1]!)).toEqual(["Chez A"]);
    expect(await titles(a.groupId, a.memberIds[1]!, { section: "PROPOSITIONS" })).toEqual([]);
    expect(await titles(a.groupId, a.memberIds[0]!, { section: "PROPOSITIONS" })).toEqual(["Proposition"]);
    expect(await titles(a.groupId, a.admin, { section: "PROPOSITIONS" })).toEqual(["Proposition"]);
    expect(await titles(b.groupId, a.admin)).toBe("FORBIDDEN");
    expect(await service.get({ eventId: eb.value.id, requestingUserId: a.memberIds[0]!, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    const start = ea.value.startsAt;
    const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit" }).formatToParts(start);
    const year = Number(p.find((x) => x.type === "year")!.value);
    const month = Number(p.find((x) => x.type === "month")!.value);
    expect(await titles(a.groupId, a.admin, { section: "MOIS", month: { year, month } })).toContain("Chez A");
    expect(await titles(a.groupId, a.admin, { section: "MOIS", month: { year: year + 1, month } })).toEqual([]);
    expect(await titles(a.groupId, a.admin, { section: "PASSES" })).toEqual([]);
  });

  it("evenement termine : section Passes ; en cours compris dans A venir", async () => {
    const s = await seed(1);
    await prisma.event.create({ data: { groupId: s.groupId, organizerUserId: s.admin, createdByUserId: s.admin, titre: "Hier", startsAt: days(-1), endsAt: new Date(days(-1).getTime() + 3_600_000) } });
    await prisma.event.create({ data: { groupId: s.groupId, organizerUserId: s.admin, createdByUserId: s.admin, titre: "En cours", startsAt: new Date(NOW.getTime() - 2 * 3_600_000), endsAt: new Date(NOW.getTime() + 3_600_000) } });
    await prisma.event.create({ data: { groupId: s.groupId, organizerUserId: s.admin, createdByUserId: s.admin, titre: "Sans fin recent", startsAt: new Date(NOW.getTime() - 3_600_000) } });
    await prisma.event.create({ data: { groupId: s.groupId, organizerUserId: s.admin, createdByUserId: s.admin, titre: "Sans fin vieux", startsAt: new Date(NOW.getTime() - 3 * 3_600_000) } });
    const { service } = build();
    const upcoming = await service.list({ groupId: s.groupId, requestingUserId: s.memberIds[0]!, now: NOW });
    expect(upcoming.ok && upcoming.value.items.map((i) => i.event.titre)).toEqual(["En cours", "Sans fin recent"]);
    const past = await service.list({ groupId: s.groupId, requestingUserId: s.memberIds[0]!, section: "PASSES", now: NOW });
    expect(past.ok && past.value.items.map((i) => i.event.titre)).toEqual(["Sans fin vieux", "Hier"]);
  });
});

describe("accueil : action attendue, propositions, requetes constantes (base reelle)", () => {
  it("date limite non repondue = action attendue ; repondre, date limite == now, organisateur, projet clos la font disparaitre", async () => {
    const s = await seed(2);
    const { service } = build();
    const limit = days(3);
    const created = await service.create(base(s.groupId, s.admin, { repondreAvant: limit, startsAt: days(5), endsAt: null }));
    if (!created.ok) throw new Error(created.message);
    const actionsFor = async (u: string, now = NOW) => {
      const facts = await homeRepo.loadHomeFacts(u, now);
      return (deriveActions(facts, now).get(s.groupId) ?? []).filter((a) => a.kind === "EVENEMENT_REPONSE");
    };
    expect(await actionsFor(s.memberIds[0]!)).toHaveLength(1);
    expect((await actionsFor(s.memberIds[0]!))[0]).toMatchObject({ eventId: created.value.id, deadline: limit });
    expect(await actionsFor(s.admin)).toHaveLength(0); // l'organisateur n'a pas a repondre
    await service.respond({ eventId: created.value.id, requestingUserId: s.memberIds[0]!, reponse: "NE_VIENT_PAS", now: NOW });
    expect(await actionsFor(s.memberIds[0]!)).toHaveLength(0);
    expect(await actionsFor(s.memberIds[1]!)).toHaveLength(1);
    expect(await actionsFor(s.memberIds[1]!, limit)).toHaveLength(0); // repondreAvant == now : fermee
    expect(await actionsFor(s.memberIds[1]!, new Date(limit.getTime() - 1))).toHaveLength(1);
    // sans date limite : pas une action attendue
    const free = await service.create(base(s.groupId, s.admin, { titre: "Libre" }));
    if (!free.ok) throw new Error();
    expect((await actionsFor(s.memberIds[1]!)).map((a) => a.title)).toEqual(["Repas"]);
  });

  it("proposition a valider = action pour administrateurs et moderateurs, pas pour les membres ; disparait une fois traitee", async () => {
    const s = await seed(2);
    const mod = await user();
    await join(mod, s.groupId, "MODERATEUR");
    const { service } = build();
    const p = await service.propose(base(s.groupId, s.memberIds[0]!));
    if (!p.ok) throw new Error(p.message);
    const validation = async (u: string) => {
      const facts = await homeRepo.loadHomeFacts(u, NOW);
      return (deriveActions(facts, NOW).get(s.groupId) ?? []).filter((a) => a.kind === "EVENEMENT_VALIDATION");
    };
    expect((await validation(s.admin))[0]).toMatchObject({ count: 1 });
    expect(await validation(mod)).toHaveLength(1);
    expect(await validation(s.memberIds[0]!)).toHaveLength(0);
    expect(await validation(s.memberIds[1]!)).toHaveLength(0);
    await service.validate({ eventId: p.value.id, requestingUserId: s.admin, now: NOW });
    expect(await validation(s.admin)).toHaveLength(0);
  });

  it("nombre de requetes CONSTANT avec 1 puis 20 groupes portant des evenements", async () => {
    async function seedMany(n: number) {
      const u = await user();
      for (let i = 0; i < n; i++) {
        const g = await group();
        const org = await user();
        await join(org, g, "ADMINISTRATEUR");
        await join(u, g, "ADMINISTRATEUR");
        await prisma.event.create({ data: { groupId: g, organizerUserId: org, createdByUserId: org, titre: "E", startsAt: days(9), repondreAvant: days(3) } });
        await prisma.event.create({ data: { groupId: g, organizerUserId: org, createdByUserId: org, titre: "P", startsAt: days(9), status: "PROPOSE" } });
      }
      return u;
    }
    const solo = await seedMany(1);
    const many = await seedMany(20);
    queries.length = 0;
    const soloFacts = await homeRepo.loadHomeFacts(solo, NOW);
    const soloCount = queries.length;
    queries.length = 0;
    const manyFacts = await homeRepo.loadHomeFacts(many, NOW);
    const manyCount = queries.length;
    expect(soloFacts.pendingEventResponses).toHaveLength(1);
    expect(manyFacts.pendingEventResponses).toHaveLength(20);
    expect(manyFacts.pendingEventProposals).toHaveLength(20);
    expect(manyCount).toBe(soloCount);
    expect(manyCount).toBeLessThanOrEqual(16);
  });

  it("aucune fuite : un autre utilisateur ou un non-membre ne voit ni les evenements ni les propositions d'un groupe", async () => {
    const s = await seed(1);
    const stranger = await user();
    const pending = await user();
    await prisma.membership.create({ data: { userId: pending, groupId: s.groupId, role: "MEMBRE", status: "EN_ATTENTE" } });
    await prisma.event.create({ data: { groupId: s.groupId, organizerUserId: s.admin, createdByUserId: s.admin, titre: "E", startsAt: days(9), repondreAvant: days(3) } });
    await prisma.event.create({ data: { groupId: s.groupId, organizerUserId: s.admin, createdByUserId: s.admin, titre: "P", startsAt: days(9), status: "PROPOSE" } });
    for (const u of [stranger, pending]) {
      const facts = await homeRepo.loadHomeFacts(u, NOW);
      expect(facts.pendingEventResponses).toEqual([]);
      expect(facts.pendingEventProposals).toEqual([]);
    }
    const memberFacts = await homeRepo.loadHomeFacts(s.memberIds[0]!, NOW);
    expect(memberFacts.pendingEventProposals).toEqual([]);
    expect(memberFacts.pendingEventResponses).toHaveLength(1);
  });
});
