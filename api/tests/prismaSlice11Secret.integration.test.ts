import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { testCodec } from "./support/envelopeCodec";
import { createHomeInvalidator } from "../src/domain/homeInvalidation";
import { createNotificationService } from "../src/domain/notificationService";
import { createPollNotifier } from "../src/domain/pollNotifier";
import { createPollService, type PollDetail } from "../src/domain/pollService";
import { createPrismaAuthRepo } from "../src/repositories/prismaAuthRepo";
import { createPrismaGroupRepo } from "../src/repositories/prismaGroupRepo";
import { createPrismaModerationRepo } from "../src/repositories/prismaModerationRepo";
import { createPrismaNotificationRepo } from "../src/repositories/prismaNotificationRepo";
import { createPrismaPollRepo } from "../src/repositories/prismaPollRepo";
import { createPrismaProjectRepo } from "../src/repositories/prismaProjectRepo";
import { MemoryNotificationMail } from "./support/memoryNotificationMail";
import { MemoryRealtime } from "./support/memoryRealtime";

/**
 * SECRET du sondage anonyme contre un lecteur SQL de la base (tranche 11, iteration 2).
 *
 * L'evaluateur a relie utilisateur et choix par `SELECT ... JOIN poll_ballots b ON b.xmin = p.xmin` : participation et
 * bulletin etaient ecrits dans la meme transaction. Ces tests tentent REELLEMENT les jointures et correlations :
 *  - egalite d'xmin entre participation et bulletin (pendant le sondage, apres reponses et modifications) ;
 *  - apres scellement : un seul xmin pour tous les bulletins et leurs lignes, ordre physique (ctid) non correle a l'ordre
 *    des reponses ni a celui des modifications ;
 *  - la cle du verrou consultatif ne contient pas l'identifiant de la personne.
 * Depuis les enveloppes chiffrees, AUCUN bulletin n'existe pendant le sondage (voir prismaEnvelopes.integration.test.ts).
 */
const prisma = new PrismaClient();
const pollRepo = createPrismaPollRepo(prisma, testCodec);
const groupRepo = createPrismaGroupRepo(prisma);
const projectRepo = createPrismaProjectRepo(prisma);
const authRepo = createPrismaAuthRepo(prisma);
const notificationRepo = createPrismaNotificationRepo(prisma);
const moderationRepo = createPrismaModerationRepo(prisma);

afterAll(async () => {
  await prisma.$disconnect();
});

const NOW = new Date();
const hours = (n: number) => new Date(NOW.getTime() + n * 3_600_000);

function build() {
  const mail = new MemoryNotificationMail();
  const realtime = new MemoryRealtime();
  const notificationService = createNotificationService({ groupRepo, notificationRepo, authRepo, mail, realtime, webBaseUrl: "http://localhost:3000" });
  const homeInvalidator = createHomeInvalidator({ groupRepo, realtime });
  const notifier = createPollNotifier({ groupRepo, pollRepo, notificationService, homeInvalidator, moderationRepo });
  const service = createPollService({ groupRepo, projectRepo, pollRepo, authRepo, notifier, homeInvalidator });
  return { service, notifier };
}

async function seed(members: number) {
  const groupId = (await prisma.group.create({ data: { name: `G-${randomUUID().slice(0, 8)}` } })).id;
  const mk = async (role: "ADMINISTRATEUR" | "MEMBRE") => {
    const id = (await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, name: "U" } })).id;
    await prisma.membership.create({ data: { userId: id, groupId, role, status: "ACTIF" } });
    return id;
  };
  const admin = await mk("ADMINISTRATEUR");
  const memberIds: string[] = [];
  for (let i = 0; i < members; i++) memberIds.push(await mk("MEMBRE"));
  return { groupId, admin, memberIds };
}

async function createPoll(svc: ReturnType<typeof build>["service"], groupId: string, admin: string, over: Record<string, unknown> = {}): Promise<PollDetail> {
  const r = await svc.create({ groupId, requestingUserId: admin, question: "Secret ?", format: "CHOIX", options: ["A", "B", "C", "D", "E"], multiple: true, now: NOW, ...over });
  if (!r.ok) throw new Error(`${r.error} ${r.message}`);
  return r.value;
}

/** Combinaison UNIQUE par personne (masque 1..31 sur 5 options) : le contenu d'un bulletin identifie son auteur dans le test. */
const maskOf = (i: number) => i + 1;
const linesOf = (poll: PollDetail, mask: number) => poll.options.filter((_, bit) => (mask >> bit) & 1).map((o) => ({ optionId: o.id }));

async function answerAll(svc: ReturnType<typeof build>["service"], poll: PollDetail, memberIds: string[], order: number[], now: Date) {
  for (const i of order) {
    const r = await svc.respond({ pollId: poll.poll.id, requestingUserId: memberIds[i]!, reponses: linesOf(poll, maskOf(i)), now });
    if (!r.ok) throw new Error(`${r.error} ${r.message}`);
  }
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const shuffled = (n: number) => range(n).sort(() => Math.random() - 0.5);

function spearman(a: number[], b: number[]): number {
  const rank = (xs: number[]) => {
    const sorted = [...xs].map((v, i) => ({ v, i })).sort((p, q) => p.v - q.v);
    const r = new Array<number>(xs.length);
    sorted.forEach((p, k) => (r[p.i] = k));
    return r;
  };
  const ra = rank(a);
  const rb = rank(b);
  const n = a.length;
  const d2 = ra.reduce((s, x, i) => s + (x - rb[i]!) ** 2, 0);
  return 1 - (6 * d2) / (n * (n * n - 1));
}

const physical = (ctid: string) => {
  const m = /\((\d+),(\d+)\)/.exec(ctid);
  return Number(m?.[1]) * 100_000 + Number(m?.[2]);
};

describe("SECRET : xmin, ctid et ordre physique (lecteur SQL de la base)", () => {
  it("pendant le sondage, apres reponses ET modifications, aucune jointure sur xmin ne relie une personne a un bulletin", async () => {
    const { groupId, admin, memberIds } = await seed(8);
    const { service } = build();
    const poll = await createPoll(service, groupId, admin);
    await answerAll(service, poll, memberIds, range(8), NOW);
    await answerAll(service, poll, memberIds, [2, 5], hours(1));

    const joined = await prisma.$queryRaw<Array<{ name: string }>>`
      SELECT u.id AS name FROM poll_participations p
        JOIN users u ON u.id = p."userId"
        JOIN poll_ballots b ON b."pollId" = p."pollId" AND b.xmin::text = p.xmin::text
        JOIN poll_ballot_lines l ON l."ballotId" = b.id
       WHERE p."pollId" = ${poll.poll.id}`;
    expect(joined).toEqual([]);
    const sameLines = await prisma.$queryRaw<Array<{ n: number }>>`
      SELECT COUNT(*)::int AS n FROM poll_participations p JOIN poll_ballot_lines l ON l.xmin::text = p.xmin::text
       JOIN poll_ballots b ON b.id = l."ballotId" WHERE p."pollId" = ${poll.poll.id} AND b."pollId" = ${poll.poll.id}`;
    expect(sameLines[0]?.n).toBe(0);
  }, 60_000);

  it("apres scellement : un seul xmin pour les bulletins et leurs lignes, distinct de ceux des participations", async () => {
    const { groupId, admin, memberIds } = await seed(10);
    const { service } = build();
    const poll = await createPoll(service, groupId, admin);
    await answerAll(service, poll, memberIds, range(10), NOW);
    expect((await service.close({ pollId: poll.poll.id, requestingUserId: admin, now: hours(1) })).ok).toBe(true);

    const ballotXmin = await prisma.$queryRaw<Array<{ x: string }>>`SELECT DISTINCT xmin::text AS x FROM poll_ballots WHERE "pollId" = ${poll.poll.id}`;
    const lineXmin = await prisma.$queryRaw<Array<{ x: string }>>`
      SELECT DISTINCT l.xmin::text AS x FROM poll_ballot_lines l JOIN poll_ballots b ON b.id = l."ballotId" WHERE b."pollId" = ${poll.poll.id}`;
    const partXmin = await prisma.$queryRaw<Array<{ x: string }>>`SELECT DISTINCT xmin::text AS x FROM poll_participations WHERE "pollId" = ${poll.poll.id}`;
    expect(ballotXmin).toHaveLength(1);
    expect(lineXmin).toEqual(ballotXmin);
    // Les participations ont ete videes dans la MEME transaction que l'ecriture des bulletins : un xmin commun a tout (n x n paires,
    // donc aucune information) ; avant la cloture il n'y avait AUCUN bulletin a rapprocher.
    expect(partXmin.map((r) => r.x)).toEqual([ballotXmin[0]!.x]);
    const pairs = await prisma.$queryRaw<Array<{ n: number }>>`
      SELECT COUNT(*)::int AS n FROM poll_participations p JOIN poll_ballots b ON b."pollId" = p."pollId" AND b.xmin::text = p.xmin::text WHERE p."pollId" = ${poll.poll.id}`;
    expect(pairs[0]?.n).toBe(100);
    expect(await prisma.pollBallot.count({ where: { pollId: poll.poll.id } })).toBe(10);
    expect(await prisma.pollBallotLine.count({ where: { ballot: { pollId: poll.poll.id } } })).toBe(poll.options.length > 0 ? memberIds.reduce((s, _m, i) => s + linesOf(poll, maskOf(i)).length, 0) : 0);
  }, 60_000);

  it("apres scellement : l'ordre physique (ctid) des bulletins n'est correle ni a l'ordre des reponses ni a celui des modifications", async () => {
    const n = 30;
    const { groupId, admin, memberIds } = await seed(n);
    const { service } = build();
    const poll = await createPoll(service, groupId, admin);
    const answerOrder = range(n);
    await answerAll(service, poll, memberIds, answerOrder, NOW);
    const modifyOrder = shuffled(n);
    await answerAll(service, poll, memberIds, modifyOrder, hours(1));
    expect((await service.close({ pollId: poll.poll.id, requestingUserId: admin, now: hours(2) })).ok).toBe(true);

    const ballots = await prisma.$queryRaw<Array<{ id: string; ctid: string }>>`SELECT id, ctid::text AS ctid FROM poll_ballots WHERE "pollId" = ${poll.poll.id}`;
    const lines = await prisma.pollBallotLine.findMany({ where: { ballot: { pollId: poll.poll.id } }, select: { ballotId: true, optionId: true } });
    const bitOf = new Map(poll.options.map((o, bit) => [o.id, bit]));
    const maskByBallot = new Map<string, number>();
    for (const l of lines) maskByBallot.set(l.ballotId, (maskByBallot.get(l.ballotId) ?? 0) | (1 << bitOf.get(l.optionId)!));
    const positions = new Map<number, number>();
    for (const b of ballots) positions.set(maskByBallot.get(b.id)! - 1, physical(b.ctid));
    expect(positions.size).toBe(n);
    const physicalOf = range(n).map((i) => positions.get(i)!);
    const answerRank = range(n).map((i) => answerOrder.indexOf(i));
    const modifyRank = range(n).map((i) => modifyOrder.indexOf(i));
    expect(Math.abs(spearman(answerRank, physicalOf))).toBeLessThan(0.75);
    expect(Math.abs(spearman(modifyRank, physicalOf))).toBeLessThan(0.75);
    // Les identifiants ne sont pas ceux d'avant : aucun ne peut etre rapproche d'un journal ou d'une sauvegarde anterieure.
    expect(new Set(ballots.map((b) => b.id)).size).toBe(n);
  }, 120_000);

  it("la cle du verrou des reponses anonymes ne contient pas l'identifiant de la personne", async () => {
    const { groupId, admin, memberIds } = await seed(1);
    const { service } = build();
    const poll = await createPoll(service, groupId, admin);
    const legacyKey = `poll-answer:${poll.poll.id}:${memberIds[0]!}`;
    // Un tiers tient l'ancienne cle (pollId + userId) : une reponse qui l'utiliserait resterait bloquee.
    const outcome = await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${legacyKey}, 0))`;
        return Promise.race([
          service.respond({ pollId: poll.poll.id, requestingUserId: memberIds[0]!, reponses: linesOf(poll, 1), now: NOW }).then((r) => (r.ok ? "OK" : r.error)),
          new Promise<string>((resolve) => setTimeout(() => resolve("BLOQUE"), 4_000)),
        ]);
      },
      { timeout: 20_000, maxWait: 10_000 },
    );
    expect(outcome).toBe("OK");
  }, 60_000);
});
