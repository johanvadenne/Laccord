import "dotenv/config";
import { createHash, randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import PgBoss from "pg-boss";
import { afterAll, describe, expect, it } from "vitest";
import { createEventNotifier } from "../src/domain/eventNotifier";
import { createEventService } from "../src/domain/eventService";
import { createEnvelopeCodec } from "../src/domain/pollSecret";
import { testCodec } from "./support/envelopeCodec";
import { createHomeInvalidator } from "../src/domain/homeInvalidation";
import { deriveActions } from "../src/domain/homeLifecycle";
import { createNotificationService } from "../src/domain/notificationService";
import { createPollNotifier, POLL_CLAIM_RETRY_MS } from "../src/domain/pollNotifier";
import { createPollService, type PollDetail } from "../src/domain/pollService";
import { createSujetService } from "../src/domain/sujetService";
import { createPgBossPollScheduler, POLL_DELIVERY_QUEUE, registerPollWorkers } from "../src/lib/pollQueue";
import { createPrismaAuthRepo } from "../src/repositories/prismaAuthRepo";
import { createPrismaEventRepo } from "../src/repositories/prismaEventRepo";
import { createPrismaGroupRepo } from "../src/repositories/prismaGroupRepo";
import { createPrismaHomeRepo } from "../src/repositories/prismaHomeRepo";
import { createPrismaModerationRepo } from "../src/repositories/prismaModerationRepo";
import { createPrismaNotificationRepo } from "../src/repositories/prismaNotificationRepo";
import { createPrismaPollRepo } from "../src/repositories/prismaPollRepo";
import { createPrismaProjectRepo } from "../src/repositories/prismaProjectRepo";
import { createPrismaSujetRepo } from "../src/repositories/prismaSujetRepo";
import { MemoryNotificationMail } from "./support/memoryNotificationMail";
import { MemoryRealtime } from "./support/memoryRealtime";

/**
 * Tests d'integration contre la base Postgres reelle (tranche 11) : unicite (sondage, personne) sous 50 reponses
 * concurrentes, SECRET des reponses anonymes (inspection reelle des tables apres reponses et modifications), plafond de
 * creation atomique, cloture contre reponses, diffusions revendiquees / reprises apres crash / sans doublon,
 * passerelles creees une seule fois, contraintes et index, fuseau de session, isolement entre groupes.
 */
const prisma = new PrismaClient();
const pollRepo = createPrismaPollRepo(prisma, testCodec);
const groupRepo = createPrismaGroupRepo(prisma);
const projectRepo = createPrismaProjectRepo(prisma);
const authRepo = createPrismaAuthRepo(prisma);
const notificationRepo = createPrismaNotificationRepo(prisma);
const moderationRepo = createPrismaModerationRepo(prisma);
const eventRepo = createPrismaEventRepo(prisma);
const sujetRepo = createPrismaSujetRepo(prisma);

afterAll(async () => {
  await prisma.$disconnect();
});

const NOW = new Date();
const HOUR = 3_600_000;
const DAY = 86_400_000;
const hours = (n: number) => new Date(NOW.getTime() + n * HOUR);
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

function build(options: { mail?: MemoryNotificationMail } = {}) {
  const mail = options.mail ?? new MemoryNotificationMail();
  const realtime = new MemoryRealtime();
  const notificationService = createNotificationService({ groupRepo, notificationRepo, authRepo, mail, realtime, webBaseUrl: "http://localhost:3000" });
  const homeInvalidator = createHomeInvalidator({ groupRepo, realtime });
  const eventNotifier = createEventNotifier({ groupRepo, eventRepo, notificationService, homeInvalidator, moderationRepo });
  const eventService = createEventService({ groupRepo, projectRepo, eventRepo, authRepo, notifier: eventNotifier, homeInvalidator });
  const sujetService = createSujetService({ groupRepo, projectRepo, sujetRepo, homeInvalidator });
  const notifier = createPollNotifier({ groupRepo, pollRepo, notificationService, homeInvalidator, moderationRepo });
  const service = createPollService({
    groupRepo,
    projectRepo,
    pollRepo,
    authRepo,
    notifier,
    homeInvalidator,
    sujetService,
    eventService,
  });
  return { service, notifier, mail, realtime, notificationService };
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

async function createChoix(svc: ReturnType<typeof build>["service"], groupId: string, admin: string, over: Record<string, unknown> = {}): Promise<PollDetail> {
  const r = await svc.create({ groupId, requestingUserId: admin, question: "Quel theme ?", format: "CHOIX", options: ["A", "B", "C"], now: NOW, ...over });
  if (!r.ok) throw new Error(`${r.error} ${r.message}`);
  return r.value;
}

describe("unicite (sondage, personne) sous reponses concurrentes (base reelle)", () => {
  it("50 personnes repondent en meme temps a un sondage nominatif : 50 participations, 50 reponses", async () => {
    const { groupId, admin, memberIds } = await seed(50);
    const { service } = build();
    const poll = await createChoix(service, groupId, admin, { anonyme: false });
    const results = await Promise.all(memberIds.map((m, i) => service.respond({ pollId: poll.poll.id, requestingUserId: m, reponses: [{ optionId: poll.options[i % 3]!.id }], now: NOW })));
    expect(results.every((r) => r.ok)).toBe(true);
    expect(await prisma.pollParticipation.count({ where: { pollId: poll.poll.id } })).toBe(50);
    expect(await prisma.pollAnswer.count({ where: { pollId: poll.poll.id } })).toBe(50);
  }, 60_000);

  it("50 reponses simultanees de la MEME personne : une seule participation et une seule reponse, aucune erreur", async () => {
    const { groupId, admin, memberIds } = await seed(1);
    const { service } = build();
    const nominatif = await createChoix(service, groupId, admin, { anonyme: false });
    const anonyme = await createChoix(service, groupId, admin);
    const me = memberIds[0]!;
    for (const poll of [nominatif, anonyme]) {
      const results = await Promise.all(Array.from({ length: 50 }, (_, i) => service.respond({ pollId: poll.poll.id, requestingUserId: me, reponses: [{ optionId: poll.options[i % 3]!.id }], now: NOW })));
      expect(results.every((r) => r.ok)).toBe(true);
      expect(await prisma.pollParticipation.count({ where: { pollId: poll.poll.id } })).toBe(1);
    }
    expect(await prisma.pollAnswer.count({ where: { pollId: nominatif.poll.id } })).toBe(1);
    // Anonyme : une seule enveloppe, aucun bulletin avant la cloture ; un bulletin d'une ligne apres.
    expect(await prisma.pollBallot.count({ where: { pollId: anonyme.poll.id } })).toBe(0);
    expect(await prisma.pollParticipation.count({ where: { pollId: anonyme.poll.id, envelope: { not: null } } })).toBe(1);
    expect((await service.close({ pollId: anonyme.poll.id, requestingUserId: admin, now: hours(1) })).ok).toBe(true);
    expect(await prisma.pollBallot.count({ where: { pollId: anonyme.poll.id } })).toBe(1);
    expect(await prisma.pollBallotLine.count({ where: { ballot: { pollId: anonyme.poll.id } } })).toBe(1);
  }, 60_000);

  it("une reponse a un sondage de dates : une ligne par date, unique (sondage, personne, option)", async () => {
    const { groupId, admin, memberIds } = await seed(1);
    const { service } = build();
    const r = await service.create({ groupId, requestingUserId: admin, question: "Quand ?", format: "DATES", dates: [{ startsAt: days(10) }, { startsAt: days(11) }], now: NOW });
    if (!r.ok) throw new Error(r.message);
    const reponses = r.value.options.map((o) => ({ optionId: o.id, valeur: "OUI" as const }));
    await Promise.all([1, 2, 3, 4, 5].map(() => service.respond({ pollId: r.value.poll.id, requestingUserId: memberIds[0]!, reponses, now: NOW })));
    expect(await prisma.pollAnswer.count({ where: { pollId: r.value.poll.id } })).toBe(2);
    await expect(prisma.pollAnswer.create({ data: { pollId: r.value.poll.id, userId: memberIds[0]!, optionId: r.value.options[0]!.id, value: "NON" } })).rejects.toThrow();
  });
});

describe("SECRET : en mode anonyme aucune table ne relie une personne a son choix", () => {
  it("apres reponses ET modifications, l'inspection des tables ne revele aucun lien", async () => {
    const { groupId, admin, memberIds } = await seed(6);
    const { service, mail } = build();
    const poll = await createChoix(service, groupId, admin, { question: "Secret ?" });
    const choice = new Map<string, number>();
    for (const [i, m] of memberIds.entries()) {
      choice.set(m, i % 3);
      expect((await service.respond({ pollId: poll.poll.id, requestingUserId: m, reponses: [{ optionId: poll.options[i % 3]!.id }], now: NOW })).ok).toBe(true);
    }
    // Modifications : tout le monde change, certains deux fois.
    for (const [i, m] of memberIds.entries()) {
      choice.set(m, (i + 1) % 3);
      expect((await service.respond({ pollId: poll.poll.id, requestingUserId: m, reponses: [{ optionId: poll.options[(i + 1) % 3]!.id }], now: hours(1) })).ok).toBe(true);
    }
    expect((await service.respond({ pollId: poll.poll.id, requestingUserId: memberIds[0]!, reponses: [{ optionId: poll.options[2]!.id }], now: hours(2) })).ok).toBe(true);

    // 1. Schema : les tables du contenu n'ont AUCUNE colonne personne ni date.
    const columns = await prisma.$queryRaw<Array<{ table_name: string; column_name: string; data_type: string }>>`
      SELECT table_name, column_name, data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name IN ('poll_ballots', 'poll_ballot_lines', 'poll_participations') ORDER BY table_name, ordinal_position`;
    const cols = (t: string) => columns.filter((c) => c.table_name === t).map((c) => c.column_name);
    expect(cols("poll_ballots")).toEqual(["id", "pollId", "claim"]);
    expect(cols("poll_ballot_lines")).toEqual(["id", "ballotId", "optionId", "value"]);
    expect(cols("poll_participations")).toEqual(["id", "pollId", "userId", "envelope"]);
    expect(columns.filter((c) => /timestamp|date/.test(c.data_type))).toEqual([]);
    // Aucune cle etrangere des bulletins vers les utilisateurs.
    const fks = await prisma.$queryRaw<Array<{ source: string; target: string }>>`
      SELECT conrelid::regclass::text AS source, confrelid::regclass::text AS target FROM pg_constraint
      WHERE contype = 'f' AND conrelid::regclass::text IN ('poll_ballots', 'poll_ballot_lines')`;
    expect(fks.map((f) => f.target).sort()).toEqual(["poll_ballots", "poll_options", "polls"]);

    // 2. AVANT la cloture : aucun bulletin ; les enveloppes ne contiennent ni identifiant d'option ni de membre.
    expect(await prisma.pollBallot.count({ where: { pollId: poll.poll.id } })).toBe(0);
    const envelopes = JSON.stringify(await prisma.$queryRaw`SELECT envelope FROM poll_participations WHERE "pollId" = ${poll.poll.id}`);
    for (const o of poll.options) expect(envelopes).not.toContain(o.id);
    await service.close({ pollId: poll.poll.id, requestingUserId: admin, now: hours(2) });
    // Apres la cloture : le dump brut des bulletins ne contient ni identifiant ni e-mail de membre, ni lien reconstituable.
    const dump = JSON.stringify({
      ballots: await prisma.$queryRaw`SELECT * FROM poll_ballots WHERE "pollId" = ${poll.poll.id}`,
      lines: await prisma.$queryRaw`SELECT l.* FROM poll_ballot_lines l JOIN poll_ballots b ON b.id = l."ballotId" WHERE b."pollId" = ${poll.poll.id}`,
    });
    for (const m of [admin, ...memberIds]) expect(dump).not.toContain(m);
    expect(dump).not.toContain("@example.test");
    expect(await prisma.pollAnswer.count({ where: { pollId: poll.poll.id } })).toBe(0);

    // 3. Pas de doublon apres modifications : un bulletin et une participation par personne.
    expect(await prisma.pollBallot.count({ where: { pollId: poll.poll.id } })).toBe(6);
    expect(await prisma.pollParticipation.count({ where: { pollId: poll.poll.id } })).toBe(6);
    expect(await prisma.pollParticipation.count({ where: { pollId: poll.poll.id, envelope: { not: null } } })).toBe(0);

    // 4. Le `claim` n'est pas une empreinte simple de l'identifiant : impossible a recalculer sans la cle serveur.
    const claims = (await prisma.pollBallot.findMany({ where: { pollId: poll.poll.id }, select: { claim: true } })).map((c) => c.claim);
    const guesses = new Set<string>();
    for (const m of [admin, ...memberIds]) {
      for (const algo of ["sha256", "sha1", "md5"]) {
        for (const text of [m, `${poll.poll.id}${m}`, `${poll.poll.id}:${m}`, `${m}:${poll.poll.id}`]) guesses.add(createHash(algo).update(text).digest("hex"));
      }
    }
    expect(claims.filter((c) => guesses.has(c))).toEqual([]);

    // 5. Les totaux sont justes (derniere reponse de chacun) et le sondage termine les montre.
    const tally = await pollRepo.tally(poll.poll.id, true);
    const expected = new Map<string, number>();
    for (const [m, idx] of choice) {
      void m;
      const id = poll.options[idx]!.id;
      expected.set(id, (expected.get(id) ?? 0) + 1);
    }
    // memberIds[0] a ete deplace sur l'option 2 par la derniere modification.
    expected.set(poll.options[(0 + 1) % 3]!.id, (expected.get(poll.options[1]!.id) ?? 1) - 1);
    expected.set(poll.options[2]!.id, (expected.get(poll.options[2]!.id) ?? 0) + 1);
    for (const row of tally) expect(row.count).toBe(expected.get(row.optionId));
    expect(tally.reduce((s, t) => s + t.count, 0)).toBe(6);

    // 6. Journaux et notifications : aucun contenu de reponse ni nom de repondant.
    const notifs = await prisma.notification.findMany({ where: { lienUrl: { contains: poll.poll.id } } });
    expect(notifs.length).toBeGreaterThan(0);
    for (const n of notifs) {
      for (const label of ["A", "B", "C"]) expect(n.titre.split(" ").includes(label)).toBe(false);
    }
    const journal = await prisma.moderationJournalEntry.count({ where: { groupId } });
    expect(journal).toBe(0);
    void mail;
  }, 60_000);

  it("cle serveur perdue : le scellement echoue sans rien ecrire (enveloppes intactes) puis reprend avec la bonne cle", async () => {
    const { groupId, admin, memberIds } = await seed(2);
    const { service } = build();
    const poll = await createChoix(service, groupId, admin);
    for (const [i, m] of memberIds.entries()) expect((await service.respond({ pollId: poll.poll.id, requestingUserId: m, reponses: [{ optionId: poll.options[i]!.id }], now: NOW })).ok).toBe(true);
    await prisma.poll.update({ where: { id: poll.poll.id }, data: { closedAt: hours(1) } });
    const wrong = createPrismaPollRepo(prisma, createEnvelopeCodec({ current: "une-autre-cle-serveur-de-test" }));
    await expect(wrong.sealBallots(poll.poll.id, hours(2))).rejects.toThrow("SEAL_ENVELOPE_UNREADABLE");
    expect(await prisma.pollBallot.count({ where: { pollId: poll.poll.id } })).toBe(0);
    expect(await prisma.pollParticipation.count({ where: { pollId: poll.poll.id, envelope: { not: null } } })).toBe(2);
    expect((await prisma.poll.findUniqueOrThrow({ where: { id: poll.poll.id } })).sealedAt).toBeNull();
    expect(await pollRepo.sealBallots(poll.poll.id, hours(2))).toBe(true);
    expect(await prisma.pollBallot.count({ where: { pollId: poll.poll.id } })).toBe(2);
  });

  it("aucune API de lecture ne lie une personne a un choix : un administrateur non plus", async () => {
    const { groupId, admin, memberIds } = await seed(4);
    const { service } = build();
    const poll = await createChoix(service, groupId, admin);
    for (const [i, m] of memberIds.entries()) await service.respond({ pollId: poll.poll.id, requestingUserId: m, reponses: [{ optionId: poll.options[i % 2]!.id }], now: NOW });
    await service.close({ pollId: poll.poll.id, requestingUserId: admin, now: hours(1) });
    expect(await service.participants({ pollId: poll.poll.id, requestingUserId: admin, now: hours(2) })).toMatchObject({ ok: false, error: "NOT_NOMINATIVE" });
    const asAdmin = await service.get({ pollId: poll.poll.id, requestingUserId: admin, now: hours(2) });
    const asAdminResults = await service.results({ pollId: poll.poll.id, requestingUserId: admin, now: hours(2) });
    const json = JSON.stringify([asAdmin, asAdminResults]);
    for (const m of memberIds) expect(json).not.toContain(m);
    expect(asAdmin.ok && asAdmin.value.monChoix).toBeNull();
  });
});

describe("plafond de creation atomique et cloture contre reponses", () => {
  it("40 creations en parallele par le meme auteur : exactement 20 reussissent", async () => {
    const { groupId, admin } = await seed();
    const { service } = build();
    const results = await Promise.all(Array.from({ length: 40 }, () => service.create({ groupId, requestingUserId: admin, question: "Q ?", format: "CHOIX", options: ["A", "B"], now: NOW })));
    expect(results.filter((r) => r.ok)).toHaveLength(20);
    expect(results.filter((r) => !r.ok && r.error === "TOO_MANY_POLLS")).toHaveLength(20);
    expect(await prisma.poll.count({ where: { groupId } })).toBe(20);
  }, 60_000);

  it("plafond par groupe : 2 auteurs creent en parallele, exactement 20 sondages en cours dans le groupe", async () => {
    const { groupId, admin } = await seed();
    const mod = await user();
    await join(mod, groupId, "MODERATEUR");
    const { service } = build();
    const results = await Promise.all(
      Array.from({ length: 30 }, (_, i) => service.create({ groupId, requestingUserId: i % 2 === 0 ? admin : mod, question: "Q ?", format: "CHOIX", options: ["A", "B"], now: NOW })),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(20);
    expect(results.filter((r) => !r.ok && r.error === "TOO_MANY_POLLS")).toHaveLength(10);
    expect(await prisma.poll.count({ where: { groupId } })).toBe(20);
  }, 60_000);

  it("cloture et reponses simultanees : aucune reponse n'est enregistree apres la cloture", async () => {
    const { groupId, admin, memberIds } = await seed(30);
    const { service } = build();
    const poll = await createChoix(service, groupId, admin, { anonyme: false });
    const closeAt = hours(1);
    const [close, ...answers] = await Promise.all([
      service.close({ pollId: poll.poll.id, requestingUserId: admin, now: closeAt }),
      ...memberIds.map((m) => service.respond({ pollId: poll.poll.id, requestingUserId: m, reponses: [{ optionId: poll.options[0]!.id }], now: closeAt })),
    ]);
    expect(close.ok).toBe(true);
    // Avec `now == closedAt`, le sondage est deja termine pour toute reponse evaluee a cet instant.
    expect(answers.every((a) => !a.ok)).toBe(true);
    expect(await prisma.pollParticipation.count({ where: { pollId: poll.poll.id } })).toBe(0);
    // Des qu'une cloture existe, plus aucune reponse : meme avec une horloge applicative anterieure a closedAt.
    expect(await service.respond({ pollId: poll.poll.id, requestingUserId: memberIds[0]!, reponses: [{ optionId: poll.options[0]!.id }], now: new Date(closeAt.getTime() - 1) })).toMatchObject({ ok: false, error: "POLL_CLOSED" });
    expect(await service.respond({ pollId: poll.poll.id, requestingUserId: memberIds[1]!, reponses: [{ optionId: poll.options[0]!.id }], now: closeAt })).toMatchObject({ ok: false, error: "POLL_CLOSED" });
  }, 60_000);

  it("deux clotures simultanees : une seule gagne", async () => {
    const { groupId, admin } = await seed();
    const { service } = build();
    const poll = await createChoix(service, groupId, admin);
    const results = await Promise.all([1, 2, 3, 4, 5].map(() => service.close({ pollId: poll.poll.id, requestingUserId: admin, now: hours(1) })));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.error === "ALREADY_CLOSED")).toHaveLength(4);
  });
});

describe("diffusions : revendication atomique, reprise apres crash, aucun doublon (base reelle)", () => {
  async function ended(members = 3) {
    const { groupId, admin, memberIds } = await seed(members);
    const mail = new MemoryNotificationMail();
    const b = build({ mail });
    const poll = await createChoix(b.service, groupId, admin);
    return { ...b, groupId, admin, memberIds, poll };
  }

  const countFor = (pollId: string, type: "SONDAGE_PUBLIE" | "SONDAGE_RAPPEL" | "SONDAGE_RESULTATS") =>
    prisma.notification.count({ where: { type, dedupKey: { startsWith: `${type}:${pollId}` } } });

  it("publication a la creation : une notification par membre, jamais le createur", async () => {
    const { poll, memberIds, admin } = await ended(3);
    const rows = await prisma.notification.findMany({ where: { dedupKey: `SONDAGE_PUBLIE:${poll.poll.id}` } });
    expect(rows.map((r) => r.userId).sort()).toEqual([...memberIds].sort());
    expect(rows.map((r) => r.userId)).not.toContain(admin);
  });

  it("10 diffusions des resultats en parallele : une notification par membre", async () => {
    const { notifier, poll, memberIds, admin } = await ended(3);
    const at = new Date(poll.poll.endsAt.getTime());
    const results = await Promise.all(Array.from({ length: 10 }, () => notifier.deliver({ pollId: poll.poll.id, stage: "results", now: at })));
    expect(results.filter((r) => r.delivered)).toHaveLength(1);
    expect(await countFor(poll.poll.id, "SONDAGE_RESULTATS")).toBe(memberIds.length + 1);
    // Le balayage et la tache rejouee ne creent rien de plus.
    await notifier.sweepDue({ now: new Date(at.getTime() + DAY) });
    await notifier.deliver({ pollId: poll.poll.id, stage: "results", now: new Date(at.getTime() + DAY) });
    expect(await countFor(poll.poll.id, "SONDAGE_RESULTATS")).toBe(memberIds.length + 1);
    void admin;
  });

  it("crash entre la revendication et l'emission : rien n'est perdu, la reprise ne double rien", async () => {
    const { notifier, poll, memberIds } = await ended(3);
    const at = poll.poll.endsAt;
    // Le travailleur revendique puis « plante » avant d'emettre.
    const claimed = await pollRepo.claimDelivery("results", poll.poll.id, at, POLL_CLAIM_RETRY_MS);
    expect(claimed).not.toBeNull();
    expect(await countFor(poll.poll.id, "SONDAGE_RESULTATS")).toBe(0);
    // Une tache concurrente ne peut pas la reprendre tant que la revendication est recente...
    expect(await notifier.deliver({ pollId: poll.poll.id, stage: "results", now: new Date(at.getTime() + POLL_CLAIM_RETRY_MS - 1) })).toEqual({ delivered: false });
    // ...mais la reprend une fois expiree, et diffuse.
    const resumeAt = new Date(at.getTime() + POLL_CLAIM_RETRY_MS + 1);
    // Le balayage global est borne (50 par passage, les plus anciens d'abord) et la base de dev garde des sondages d'anciens
    // essais : on verifie que CE sondage est repris par le balayage, puis on le diffuse directement.
    const due = await pollRepo.listDeliveryDue("results", resumeAt, 1_000_000, POLL_CLAIM_RETRY_MS);
    expect(due.map((d) => d.id)).toContain(poll.poll.id);
    expect(await notifier.deliver({ pollId: poll.poll.id, stage: "results", now: resumeAt })).toEqual({ delivered: true });
    expect(await countFor(poll.poll.id, "SONDAGE_RESULTATS")).toBe(memberIds.length + 1);
    // Crash APRES l'emission mais avant la marque : la reprise rejoue sans doublon (cle de deduplication).
    await prisma.poll.update({ where: { id: poll.poll.id }, data: { resultsNotifiedAt: null, resultsClaimedAt: null } });
    await notifier.deliver({ pollId: poll.poll.id, stage: "results", now: new Date(resumeAt.getTime() + 1000) });
    expect(await countFor(poll.poll.id, "SONDAGE_RESULTATS")).toBe(memberIds.length + 1);
    expect((await prisma.poll.findUnique({ where: { id: poll.poll.id } }))?.resultsNotifiedAt).not.toBeNull();
  });

  it("rappel : une seule fois, aux non-repondants, jamais apres la fin", async () => {
    const { service, notifier, poll, memberIds, admin } = await ended(3);
    await service.respond({ pollId: poll.poll.id, requestingUserId: memberIds[0]!, reponses: [{ optionId: poll.options[0]!.id }], now: NOW });
    const at = poll.poll.reminderAt!;
    expect(await notifier.deliver({ pollId: poll.poll.id, stage: "reminder", now: new Date(at.getTime() - 1) })).toEqual({ delivered: false });
    const results = await Promise.all([1, 2, 3].map(() => notifier.deliver({ pollId: poll.poll.id, stage: "reminder", now: at })));
    expect(results.filter((r) => r.delivered)).toHaveLength(1);
    const rows = await prisma.notification.findMany({ where: { dedupKey: { startsWith: `SONDAGE_RAPPEL:${poll.poll.id}` } } });
    expect(rows.map((r) => r.userId).sort()).toEqual([admin, memberIds[1]!, memberIds[2]!].sort());
    await notifier.sweepDue({ now: new Date(at.getTime() + HOUR) });
    expect(await countFor(poll.poll.id, "SONDAGE_RAPPEL")).toBe(3);
    const late = await createChoix(build().service, poll.poll.groupId, admin);
    expect(await notifier.deliver({ pollId: late.poll.id, stage: "reminder", now: late.poll.endsAt })).toEqual({ delivered: false });
  });

  it.each(["Europe/Paris", "America/New_York"])("revendication et echeances correctes quand la session Postgres est en %s", async (zone) => {
    const { poll } = await ended(1);
    const inZone = <T>(fn: (repo: typeof pollRepo) => Promise<T>): Promise<T> =>
      prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`SET LOCAL TIME ZONE '${zone}'`);
        return fn(createPrismaPollRepo(tx as unknown as PrismaClient, testCodec));
      });
    const at = poll.poll.endsAt;
    expect(await inZone((r) => r.claimDelivery("results", poll.poll.id, new Date(at.getTime() - 1), POLL_CLAIM_RETRY_MS))).toBeNull();
    const claimed = await inZone((r) => r.claimDelivery("results", poll.poll.id, at, POLL_CLAIM_RETRY_MS));
    expect(claimed?.resultsClaimedAt?.getTime()).toBe(at.getTime());
    expect(await inZone((r) => r.claimDelivery("results", poll.poll.id, new Date(at.getTime() + POLL_CLAIM_RETRY_MS - 1), POLL_CLAIM_RETRY_MS))).toBeNull();
    expect(await inZone((r) => r.claimDelivery("results", poll.poll.id, new Date(at.getTime() + POLL_CLAIM_RETRY_MS + 1), POLL_CLAIM_RETRY_MS))).not.toBeNull();
    // Cloture a un instant precis : la fin effective est bien ce instant, quelle que soit la session.
    const early = await createChoix(build().service, poll.poll.groupId, (await prisma.membership.findFirstOrThrow({ where: { groupId: poll.poll.groupId, role: "ADMINISTRATEUR" } })).userId);
    const closedAt = new Date(NOW.getTime() + 1000);
    expect((await inZone((r) => r.closeIfOpen(early.poll.id, early.poll.createdByUserId, closedAt)))?.closedAt?.getTime()).toBe(closedAt.getTime());
    expect(await inZone((r) => r.closeIfOpen(early.poll.id, early.poll.createdByUserId, new Date(closedAt.getTime() + 1)))).toBeNull();
  });
});

describe("passerelles creees une seule fois, sous concurrence", () => {
  it("10 demandes simultanees de sujet de debat : un seul sujet", async () => {
    const { groupId, admin, memberIds } = await seed(4);
    const { service } = build();
    const poll = await createChoix(service, groupId, admin, { anonyme: false, resultatsApresReponse: false });
    for (const [i, m] of memberIds.entries()) await service.respond({ pollId: poll.poll.id, requestingUserId: m, reponses: [{ optionId: poll.options[i % 3]!.id }], now: NOW });
    await service.close({ pollId: poll.poll.id, requestingUserId: admin, now: hours(1) });
    const project = await prisma.project.create({ data: { groupId, name: "P", createdByUserId: admin } });
    const results = await Promise.all(Array.from({ length: 10 }, () => service.createDebate({ pollId: poll.poll.id, requestingUserId: admin, projectId: project.id, now: hours(2) })));
    expect(results.every((r) => r.ok)).toBe(true);
    expect(results.filter((r) => r.ok && r.value.created)).toHaveLength(1);
    const sujets = await prisma.sujet.findMany({ where: { projectId: project.id } });
    expect(sujets).toHaveLength(1);
    expect(sujets[0]?.title).toBe("Quel theme ?");
    expect(sujets[0]?.description).toContain("Sondage indicatif");
    expect((await prisma.poll.findUnique({ where: { id: poll.poll.id } }))?.debatSujetId).toBe(sujets[0]?.id);
  }, 60_000);

  it("10 demandes simultanees de creation d'evenement : un seul evenement, a la date retenue, droits relus", async () => {
    const { groupId, admin, memberIds } = await seed(3);
    const { service } = build();
    const created = await service.create({ groupId, requestingUserId: admin, question: "Quand ?", format: "DATES", dates: [{ startsAt: days(10) }, { startsAt: days(12) }], now: NOW });
    if (!created.ok) throw new Error(created.message);
    const poll = created.value;
    for (const m of memberIds) {
      await service.respond({ pollId: poll.poll.id, requestingUserId: m, reponses: [{ optionId: poll.options[0]!.id, valeur: "NON" }, { optionId: poll.options[1]!.id, valeur: "OUI" }], now: NOW });
    }
    await service.close({ pollId: poll.poll.id, requestingUserId: admin, now: hours(1) });
    // Un membre simple ne peut pas.
    expect(await service.createEvent({ pollId: poll.poll.id, requestingUserId: memberIds[0]!, now: hours(2) })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    const results = await Promise.all(Array.from({ length: 10 }, () => service.createEvent({ pollId: poll.poll.id, requestingUserId: admin, now: hours(2) })));
    expect(results.every((r) => r.ok)).toBe(true);
    expect(results.filter((r) => r.ok && r.value.created)).toHaveLength(1);
    const events = await prisma.event.findMany({ where: { groupId } });
    expect(events).toHaveLength(1);
    expect(events[0]?.startsAt.getTime()).toBe(poll.options[1]!.startsAt!.getTime());
    expect(events[0]?.titre).toBe("Quand ?");
  }, 60_000);
});

describe("contraintes de base, index et isolement", () => {
  it("CHECK : anonyme + resultats apres reponse, dates multiples, options mal formees, reglages de groupe hors bornes", async () => {
    const { groupId, admin } = await seed();
    const base = { groupId, createdByUserId: admin, question: "Q", format: "CHOIX" as const, endsAt: days(3) };
    await expect(prisma.poll.create({ data: { ...base, anonyme: true, resultatsApresReponse: true } })).rejects.toThrow();
    await expect(prisma.poll.create({ data: { ...base, format: "DATES", multiple: true, anonyme: false } })).rejects.toThrow();
    await expect(prisma.poll.create({ data: { ...base, question: "" } })).rejects.toThrow();
    await expect(prisma.poll.create({ data: { ...base, endsAt: new Date(Date.now() - DAY) } })).rejects.toThrow();
    const poll = await prisma.poll.create({ data: base });
    await expect(prisma.pollOption.create({ data: { pollId: poll.id, position: 0 } })).rejects.toThrow();
    await expect(prisma.pollOption.create({ data: { pollId: poll.id, position: 0, label: "x", startsAt: new Date() } })).rejects.toThrow();
    await expect(prisma.pollOption.create({ data: { pollId: poll.id, position: 10, label: "x" } })).rejects.toThrow();
    await prisma.pollOption.create({ data: { pollId: poll.id, position: 0, label: "ok" } });
    await expect(prisma.pollOption.create({ data: { pollId: poll.id, position: 0, label: "dup" } })).rejects.toThrow();
    await expect(prisma.group.update({ where: { id: groupId }, data: { sondageSeuilDebatPct: 100 } })).rejects.toThrow();
    await expect(prisma.group.update({ where: { id: groupId }, data: { sondageDureeJours: 0 } })).rejects.toThrow();
  });

  it("index sur les cles etrangeres, les filtres et les balayages", async () => {
    const rows = await prisma.$queryRaw<Array<{ indexname: string; indexdef: string }>>`SELECT indexname, indexdef FROM pg_indexes WHERE tablename LIKE 'poll%'`;
    const names = rows.map((r) => r.indexname);
    for (const expected of [
      "polls_groupId_endsAt_idx",
      "polls_projectId_idx",
      "polls_createdByUserId_createdAt_idx",
      "polls_closedByUserId_idx",
      "polls_debatSujetId_idx",
      "polls_evenementId_idx",
      "polls_publish_pending_idx",
      "polls_reminder_due_idx",
      "polls_results_pending_idx",
      "poll_participations_userId_idx",
      "poll_participations_pollId_userId_key",
      "poll_answers_optionId_idx",
      "poll_answers_userId_idx",
      "poll_ballots_pollId_claim_key",
      "poll_ballot_lines_optionId_idx",
      "poll_options_pollId_position_key",
    ]) {
      expect(names).toContain(expected);
    }
    expect(rows.find((r) => r.indexname === "polls_results_pending_idx")?.indexdef).toContain("WHERE");
    // Index partiels bornes par le compteur d'echecs de leur etape (abandon apres 8).
    expect(rows.find((r) => r.indexname === "polls_publish_pending_idx")?.indexdef).toContain("publishAttempts");
    expect(rows.find((r) => r.indexname === "polls_reminder_due_idx")?.indexdef).toContain("reminderAttempts");
    expect(rows.find((r) => r.indexname === "polls_results_pending_idx")?.indexdef).toContain("resultsAttempts");
  });

  it("aucune fuite entre groupes : lecture, liste, reponse et participants refuses a un membre d'un autre groupe", async () => {
    const one = await seed(1);
    const two = await seed(1);
    const { service } = build();
    const poll = await createChoix(service, one.groupId, one.admin, { anonyme: false });
    const intruder = two.memberIds[0]!;
    expect(await service.get({ pollId: poll.poll.id, requestingUserId: intruder, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await service.list({ groupId: one.groupId, requestingUserId: intruder, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await service.respond({ pollId: poll.poll.id, requestingUserId: intruder, reponses: [{ optionId: poll.options[0]!.id }], now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await service.results({ pollId: poll.poll.id, requestingUserId: intruder, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await service.close({ pollId: poll.poll.id, requestingUserId: two.admin, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await service.participants({ pollId: poll.poll.id, requestingUserId: two.admin, now: NOW })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await prisma.pollParticipation.count({ where: { pollId: poll.poll.id } })).toBe(0);
    // Un projet d'un autre groupe ne peut pas recevoir le sondage.
    const foreign = await prisma.project.create({ data: { groupId: two.groupId, name: "P", createdByUserId: two.admin } });
    expect(await service.create({ groupId: one.groupId, requestingUserId: one.admin, question: "Q ?", format: "CHOIX", options: ["A", "B"], projectId: foreign.id, now: NOW })).toMatchObject({ ok: false, error: "NOT_FOUND" });
  });

  it("liste : filtres, tri, pagination et pas de N+1 (nombre de requetes constant)", async () => {
    const { groupId, admin, memberIds } = await seed(2);
    const queries: string[] = [];
    const counted = new PrismaClient({ log: [{ emit: "event", level: "query" }] });
    counted.$on("query", (e) => queries.push(e.query));
    try {
      const repo = createPrismaPollRepo(counted, testCodec);
      const { service } = build();
      for (let i = 0; i < 12; i++) await createChoix(service, groupId, admin, { question: `Sondage ${i}` });
      const countingService = createPollService({ groupRepo, projectRepo, pollRepo: repo, authRepo, notifier: build().notifier });
      const measure = async (limit: number) => {
        queries.length = 0;
        const r = await countingService.list({ groupId, requestingUserId: memberIds[0]!, limit, now: NOW });
        if (!r.ok) throw new Error(r.message);
        return { items: r.value.items.length, queries: queries.length };
      };
      const small = await measure(2);
      const large = await measure(12);
      expect(small.items).toBe(2);
      expect(large.items).toBe(12);
      expect(large.queries).toBe(small.queries);
    } finally {
      await counted.$disconnect();
    }
  }, 60_000);
});

describe("accueil : action attendue, requetes constantes, SSE `home` (base reelle)", () => {
  const homeQueries: string[] = [];
  const homePrisma = new PrismaClient({ log: [{ emit: "event", level: "query" }] });
  homePrisma.$on("query", (e) => homeQueries.push(e.query));
  const homeRepo = createPrismaHomeRepo(homePrisma);
  afterAll(async () => {
    await homePrisma.$disconnect();
  });

  it("un sondage non repondu est une action attendue ; elle disparait apres la reponse, a la fin et pour le createur", async () => {
    const { groupId, admin, memberIds } = await seed(2);
    const { service } = build();
    const poll = await createChoix(service, groupId, admin);
    const actionsOf = async (userId: string, now: Date) => deriveActions(await homeRepo.loadHomeFacts(userId, now), now).get(groupId) ?? [];

    const before = await actionsOf(memberIds[0]!, NOW);
    expect(before).toMatchObject([{ kind: "SONDAGE_REPONSE", pollId: poll.poll.id, title: "Quel theme ?" }]);
    expect(await actionsOf(admin, NOW)).toEqual([]);

    await service.respond({ pollId: poll.poll.id, requestingUserId: memberIds[0]!, reponses: [{ optionId: poll.options[0]!.id }], now: NOW });
    expect(await actionsOf(memberIds[0]!, NOW)).toEqual([]);
    expect(await actionsOf(memberIds[1]!, NOW)).toHaveLength(1);

    // Fin == now : fermee ; 1 ms avant : encore une action.
    expect(await actionsOf(memberIds[1]!, new Date(poll.poll.endsAt.getTime() - 1))).toHaveLength(1);
    expect(await actionsOf(memberIds[1]!, poll.poll.endsAt)).toEqual([]);
    // Cloture anticipee : l'action disparait pour tout le monde.
    await service.close({ pollId: poll.poll.id, requestingUserId: admin, now: hours(1) });
    expect(await actionsOf(memberIds[1]!, hours(2))).toEqual([]);
  });

  it("ACCUEIL-1 : un membre suspendu n'a plus l'action (ni la question) ; le plafond est PAR GROUPE", async () => {
    const { groupId, admin, memberIds } = await seed(2);
    const { service } = build();
    await createChoix(service, groupId, admin, { question: "Question secrete du groupe ?" });
    const suspended = memberIds[0]!;
    await prisma.sanction.create({ data: { groupId, userId: suspended, niveau: "SUSPENSION", motif: "t", dureeJours: 7, expireAt: days(7), appliedByUserId: admin } });
    const facts = await homeRepo.loadHomeFacts(suspended, NOW);
    expect(facts.pendingPolls.filter((p) => p.groupId === groupId)).toEqual([]);
    expect(JSON.stringify(facts.pendingPolls)).not.toContain("Question secrete");
    expect((await homeRepo.loadHomeFacts(memberIds[1]!, NOW)).pendingPolls.filter((p) => p.groupId === groupId)).toHaveLength(1);

    // Plafond par groupe : un groupe tres actif ne masque pas les sondages d'un autre groupe.
    const busy = await group();
    const quiet = await group();
    const me = await user();
    await join(me, busy);
    await join(me, quiet);
    const author = await user();
    await join(author, busy, "ADMINISTRATEUR");
    await join(author, quiet, "ADMINISTRATEUR");
    for (let i = 0; i < 30; i++) {
      await prisma.poll.create({ data: { groupId: busy, createdByUserId: author, question: `B${i} ?`, format: "CHOIX", createdAt: new Date(NOW.getTime() - HOUR), endsAt: new Date(NOW.getTime() + (i + 1) * HOUR), options: { create: [{ position: 0, label: "A" }, { position: 1, label: "B" }] } } });
    }
    await prisma.poll.create({ data: { groupId: quiet, createdByUserId: author, question: "Q ?", format: "CHOIX", createdAt: new Date(NOW.getTime() - HOUR), endsAt: new Date(NOW.getTime() + 90 * HOUR), options: { create: [{ position: 0, label: "A" }, { position: 1, label: "B" }] } } });
    const mine = (await homeRepo.loadHomeFacts(me, NOW)).pendingPolls;
    expect(mine.filter((p) => p.groupId === busy)).toHaveLength(20);
    expect(mine.filter((p) => p.groupId === quiet)).toHaveLength(1);
  }, 60_000);

  it("jamais pour un membre en attente, un ancien membre, un projet clos ou un autre groupe", async () => {
    const { groupId, admin, memberIds } = await seed(1);
    const { service } = build();
    const project = await prisma.project.create({ data: { groupId, name: "P", createdByUserId: admin } });
    await createChoix(service, groupId, admin, { projectId: project.id });
    const stranger = await user();
    const pending = await user();
    await prisma.membership.create({ data: { userId: pending, groupId, role: "MEMBRE", status: "EN_ATTENTE" } });
    const actionsFor = async (userId: string) => (await homeRepo.loadHomeFacts(userId, NOW)).pendingPolls.filter((p) => p.groupId === groupId);
    expect(await actionsFor(stranger)).toEqual([]);
    expect(await actionsFor(pending)).toEqual([]);
    expect(await actionsFor(memberIds[0]!)).toHaveLength(1);
    await prisma.project.update({ where: { id: project.id }, data: { status: "CLOS", closedAt: NOW, closedByUserId: admin } });
    expect(await actionsFor(memberIds[0]!)).toEqual([]);
  });

  it("le sondage ne revele rien de la reponse : les faits d'accueil ne contiennent que la question et l'echeance", async () => {
    const { groupId, admin, memberIds } = await seed(1);
    const { service } = build();
    const poll = await createChoix(service, groupId, admin);
    await service.respond({ pollId: poll.poll.id, requestingUserId: memberIds[0]!, reponses: [{ optionId: poll.options[1]!.id }], now: NOW });
    const facts = await homeRepo.loadHomeFacts(admin, NOW);
    expect(JSON.stringify(facts)).not.toContain(poll.options[1]!.id);
  });

  it("nombre de requetes CONSTANT avec 1 puis 20 groupes portant des sondages", async () => {
    const me = await user();
    const countFor = async (groups: number) => {
      for (let i = 0; i < groups; i++) {
        const { groupId, admin } = await seed(0);
        await join(me, groupId);
        const { service } = build();
        await createChoix(service, groupId, admin);
      }
      homeQueries.length = 0;
      const facts = await homeRepo.loadHomeFacts(me, NOW);
      return { count: homeQueries.length, polls: facts.pendingPolls.length };
    };
    const one = await countFor(1);
    const many = await countFor(19);
    expect(one.polls).toBe(1);
    expect(many.polls).toBe(20);
    expect(many.count).toBe(one.count);
    expect(many.count).toBeLessThanOrEqual(16);
  }, 60_000);

  it("evenement SSE `home` : tous les membres actifs a la creation, seul le repondant a la reponse, jamais un tiers", async () => {
    const { groupId, admin, memberIds } = await seed(2);
    const outsider = await user();
    const { service, realtime } = build();
    const poll = await createChoix(service, groupId, admin);
    const homeEvents = () => realtime.published.filter((e) => e.kind === "home");
    const targets = homeEvents().flatMap((e) => e.targetUserIds);
    for (const m of [admin, ...memberIds]) expect(targets).toContain(m);
    expect(targets).not.toContain(outsider);
    realtime.published.length = 0;
    await service.respond({ pollId: poll.poll.id, requestingUserId: memberIds[0]!, reponses: [{ optionId: poll.options[0]!.id }], now: NOW });
    expect(homeEvents().map((e) => e.targetUserIds)).toEqual([[memberIds[0]!]]);
    realtime.published.length = 0;
    await service.close({ pollId: poll.poll.id, requestingUserId: admin, now: hours(1) });
    const closeTargets = homeEvents().flatMap((e) => e.targetUserIds);
    expect(closeTargets).toEqual(expect.arrayContaining([admin, ...memberIds]));
    expect(closeTargets).not.toContain(outsider);
  });
});

describe("diffusions differees par un vrai pg-boss", () => {
  it("resultats a l'echeance et rappel 24 h avant : une notification par membre, meme si la tache est envoyee deux fois", async () => {
    // Schema pg-boss PROPRE au test : la file partagee de la base de dev accumule des centaines de taches residuelles (un travailleur n'en
    // traite qu'une toutes les 2 s), ce qui rendait ce test dependant de l'historique de la base.
    const schema = `pgboss_t_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
    const boss = new PgBoss({ connectionString: process.env.DATABASE_URL!, schema });
    boss.on("error", () => undefined);
    await boss.start();
    try {
      const { groupId, admin, memberIds } = await seed(2);
      const realtime = new MemoryRealtime();
      const notificationService = createNotificationService({ groupRepo, notificationRepo, authRepo, mail: new MemoryNotificationMail(), realtime, webBaseUrl: "http://localhost:3000" });
      const scheduler = createPgBossPollScheduler(boss);
      const notifier = createPollNotifier({ groupRepo, pollRepo, notificationService, scheduler, moderationRepo });
      await registerPollWorkers(boss, notifier, { sweepCron: null });

      const soon = new Date(Date.now() + 2500);
      const ends = new Date(Date.now() + 60_000);
      const make = async (endsAt: Date, reminderAt: Date | null) => {
        const created = await prisma.poll.create({
          data: { groupId, createdByUserId: admin, question: "Differe ?", format: "CHOIX", anonyme: false, resultatsApresReponse: true, endsAt, reminderAt, publishNotifiedAt: new Date(), createdAt: new Date(Date.now() - 60_000) },
        });
        await prisma.pollOption.createMany({ data: [{ pollId: created.id, position: 0, label: "A" }, { pollId: created.id, position: 1, label: "B" }] });
        return created;
      };
      const finishing = await make(soon, null);
      const reminding = await make(ends, soon);
      await scheduler.scheduleDelivery({ pollId: finishing.id, stage: "results", at: soon });
      await scheduler.scheduleDelivery({ pollId: finishing.id, stage: "results", at: soon });
      await boss.send(POLL_DELIVERY_QUEUE, { pollId: finishing.id, stage: "results" }, { startAfter: soon });
      await scheduler.scheduleDelivery({ pollId: reminding.id, stage: "reminder", at: soon });
      expect(await prisma.notification.count({ where: { dedupKey: { startsWith: `SONDAGE_RESULTATS:${finishing.id}` } } })).toBe(0);

      const deadline = Date.now() + 25_000;
      while (Date.now() < deadline) {
        const a = await prisma.notification.count({ where: { dedupKey: { startsWith: `SONDAGE_RESULTATS:${finishing.id}` } } });
        const b = await prisma.notification.count({ where: { dedupKey: { startsWith: `SONDAGE_RAPPEL:${reminding.id}` } } });
        if (a >= 3 && b >= 3) break;
        await new Promise((r) => setTimeout(r, 300));
      }
      await new Promise((r) => setTimeout(r, 2500));
      const results = await prisma.notification.findMany({ where: { dedupKey: { startsWith: `SONDAGE_RESULTATS:${finishing.id}` } } });
      expect(results.map((r) => r.userId).sort()).toEqual([admin, ...memberIds].sort());
      const reminders = await prisma.notification.findMany({ where: { dedupKey: { startsWith: `SONDAGE_RAPPEL:${reminding.id}` } } });
      expect(reminders.map((r) => r.userId).sort()).toEqual([admin, ...memberIds].sort());
      expect((await prisma.poll.findUnique({ where: { id: finishing.id } }))?.resultsNotifiedAt).not.toBeNull();
      expect((await prisma.poll.findUnique({ where: { id: reminding.id } }))?.reminderSentAt).not.toBeNull();
      // Le sondage au rappel n'est pas termine : aucun resultat annonce.
      expect(await prisma.notification.count({ where: { dedupKey: { startsWith: `SONDAGE_RESULTATS:${reminding.id}` } } })).toBe(0);
    } finally {
      await boss.stop({ graceful: false });
      await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    }
  }, 60_000);
});
