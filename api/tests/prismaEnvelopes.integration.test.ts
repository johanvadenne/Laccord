import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { SealingBlockedError } from "../src/domain/pollSecret";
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
 * PREUVE du secret des sondages anonymes contre un lecteur SQL SANS la cle du serveur (enveloppes chiffrees) : AVANT la cloture,
 * apres reponses ET modifications, aucun bulletin n'existe ; les jointures xmin / xmin-1 / adjacence, l'ordre physique (ctid),
 * les horodatages et les cles etrangeres ne relient personne a un choix. Apres le scellement : plus aucune enveloppe.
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
  const realtime = new MemoryRealtime();
  const notificationService = createNotificationService({ groupRepo, notificationRepo, authRepo, mail: new MemoryNotificationMail(), realtime, webBaseUrl: "http://localhost:3000" });
  const homeInvalidator = createHomeInvalidator({ groupRepo, realtime });
  const notifier = createPollNotifier({ groupRepo, pollRepo, notificationService, homeInvalidator, moderationRepo });
  return createPollService({ groupRepo, projectRepo, pollRepo, authRepo, notifier, homeInvalidator });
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

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const linesOf = (poll: PollDetail, mask: number) => poll.options.filter((_, bit) => (mask >> bit) & 1).map((o) => ({ optionId: o.id }));

async function setup(n: number) {
  const { groupId, admin, memberIds } = await seed(n);
  const svc = build();
  const r = await svc.create({ groupId, requestingUserId: admin, question: "Secret ?", format: "CHOIX", options: ["A", "B", "C", "D", "E"], multiple: true, now: NOW });
  if (!r.ok) throw new Error(r.message);
  const poll = r.value;
  const answer = async (order: number[], now: Date) => {
    for (const i of order) {
      const res = await svc.respond({ pollId: poll.poll.id, requestingUserId: memberIds[i]!, reponses: linesOf(poll, i + 1), now });
      if (!res.ok) throw new Error(`${res.error} ${res.message}`);
    }
  };
  return { svc, poll, admin, memberIds, answer };
}

describe("PREUVE : aucune correlation possible AVANT la cloture (lecteur SQL sans la cle)", () => {
  it("apres reponses ET modifications : zero bulletin, zero ligne, aucune jointure xmin / xmin-1 / adjacence", async () => {
    const { poll, answer } = await setup(8);
    const pollId = poll.poll.id;
    await answer(range(8), NOW);
    await answer([2, 5], hours(1));

    expect(await prisma.pollBallot.count({ where: { pollId } })).toBe(0);
    expect(await prisma.pollBallotLine.count({ where: { ballot: { pollId } } })).toBe(0);
    const adjacent = await prisma.$queryRaw<Array<{ n: number }>>`
      SELECT COUNT(*)::int AS n FROM poll_participations p JOIN poll_ballots b ON b."pollId" = p."pollId"
       AND abs(b.xmin::text::bigint - p.xmin::text::bigint) <= 3 WHERE p."pollId" = ${pollId}`;
    expect(adjacent[0]?.n).toBe(0);
    const adjacentLines = await prisma.$queryRaw<Array<{ n: number }>>`
      SELECT COUNT(*)::int AS n FROM poll_participations p JOIN poll_ballot_lines l ON abs(l.xmin::text::bigint - p.xmin::text::bigint) <= 3
       JOIN poll_ballots b ON b.id = l."ballotId" AND b."pollId" = p."pollId" WHERE p."pollId" = ${pollId}`;
    expect(adjacentLines[0]?.n).toBe(0);
  }, 60_000);

  it("les enveloppes sont chiffrees : aucun identifiant d'option lisible, deux personnes au meme choix ont des enveloppes differentes", async () => {
    const { poll, answer, svc, memberIds } = await setup(4);
    const pollId = poll.poll.id;
    await answer(range(4), NOW);
    await svc.respond({ pollId, requestingUserId: memberIds[0]!, reponses: linesOf(poll, 3), now: hours(1) });
    await svc.respond({ pollId, requestingUserId: memberIds[1]!, reponses: linesOf(poll, 3), now: hours(1) });
    const rows = await prisma.$queryRaw<Array<{ envelope: string | null }>>`SELECT envelope FROM poll_participations WHERE "pollId" = ${pollId}`;
    expect(rows).toHaveLength(4);
    for (const r of rows) {
      expect(r.envelope).toMatch(/^p1\.[0-9a-f]{8}\./);
      for (const o of poll.options) expect(r.envelope).not.toContain(o.id);
    }
    expect(new Set(rows.map((r) => r.envelope)).size).toBe(4);
  }, 60_000);

  it("la participation ne porte ni horodatage ni autre colonne que l'identite et l'enveloppe", async () => {
    const { poll, answer } = await setup(6);
    await answer([3, 1, 5, 0, 4, 2], NOW);
    const cols = await prisma.$queryRaw<Array<{ column_name: string }>>`
      SELECT column_name FROM information_schema.columns WHERE table_name = 'poll_participations' AND table_schema = 'public'`;
    expect(cols.map((c) => c.column_name).sort()).toEqual(["envelope", "id", "pollId", "userId"]);
    expect(poll.poll.anonyme).toBe(true);
  }, 60_000);

  it("apres le scellement : bulletins comptes, enveloppes videes, plus aucun lien personne - bulletin", async () => {
    const n = 12;
    const { svc, poll, admin, answer } = await setup(n);
    const pollId = poll.poll.id;
    await answer(range(n), NOW);
    await answer([4, 7], hours(1));
    expect((await svc.close({ pollId, requestingUserId: admin, now: hours(2) })).ok).toBe(true);
    expect(await prisma.pollBallot.count({ where: { pollId } })).toBe(n);
    const left = await prisma.$queryRaw<Array<{ n: number }>>`SELECT COUNT(*)::int AS n FROM poll_participations WHERE "pollId" = ${pollId} AND envelope IS NOT NULL`;
    expect(left[0]?.n).toBe(0);
    expect(await prisma.pollParticipation.count({ where: { pollId } })).toBe(n);
    const xmins = await prisma.$queryRaw<Array<{ x: string }>>`SELECT DISTINCT xmin::text AS x FROM poll_ballots WHERE "pollId" = ${pollId}`;
    expect(xmins).toHaveLength(1);
    const dump = JSON.stringify(await prisma.pollBallot.findMany({ where: { pollId }, include: { lines: true } }));
    for (const p of await prisma.pollParticipation.findMany({ where: { pollId } })) {
      expect(dump).not.toContain(p.id);
      expect(dump).not.toContain(p.userId);
    }
  }, 120_000);
});

async function asSealing<T>(fn: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('laccord.poll_sealing', 'on', true)`;
    return fn(tx);
  });
}

describe("gardes de la base (apres TOUTES les migrations)", () => {
  it("aucun bulletin clair avant le scellement, participation anonyme sans enveloppe refusee, enveloppe non videe hors scellement", async () => {
    const { poll, answer, memberIds } = await setup(2);
    const pollId = poll.poll.id;
    await answer([0], NOW);
    await expect(prisma.pollBallot.create({ data: { pollId, claim: "clair" } })).rejects.toThrow(/POLL_BALLOT_BEFORE_SEAL/);
    await expect(prisma.pollParticipation.create({ data: { pollId, userId: memberIds[1]! } })).rejects.toThrow(/POLL_ENVELOPE_REQUIRED/);
    await expect(prisma.pollParticipation.updateMany({ where: { pollId, userId: memberIds[0]! }, data: { envelope: null } })).rejects.toThrow(/POLL_ENVELOPE_REQUIRED/);
    // Format : une valeur qui n'est pas une enveloppe est refusee par la base elle-meme.
    await expect(prisma.pollParticipation.updateMany({ where: { pollId, userId: memberIds[0]! }, data: { envelope: "choix=A" } })).rejects.toThrow();
    // Sous le scellement (transaction de la tache), la base laisse faire.
    await asSealing((tx) => tx.pollParticipation.updateMany({ where: { pollId, userId: memberIds[0]! }, data: { envelope: null } }));
  });

  it("un sondage nominatif n'accepte aucune enveloppe", async () => {
    const { groupId, admin, memberIds } = await seed(1);
    const svc = build();
    const r = await svc.create({ groupId, requestingUserId: admin, question: "Nominatif ?", format: "CHOIX", options: ["A", "B"], anonyme: false, now: NOW });
    if (!r.ok) throw new Error(r.message);
    await expect(prisma.pollParticipation.create({ data: { pollId: r.value.poll.id, userId: memberIds[0]!, envelope: testCodec.seal(r.value.poll.id, randomUUID(), linesOf(r.value, 1).map((l) => ({ ...l, value: "OUI" as const }))) } })).rejects.toThrow(/POLL_NOT_ANONYMOUS/);
  });

  it("le seuil de repondants et le type sont figes (garde de 20261021120000 retablie apres 20261022100000)", async () => {
    const { poll, answer } = await setup(1);
    const pollId = poll.poll.id;
    await expect(prisma.poll.update({ where: { id: pollId }, data: { anonMinRespondents: 3 } })).rejects.toThrow(/POLL_IMMUTABLE/);
    await answer([0], NOW);
    await expect(prisma.poll.update({ where: { id: pollId }, data: { anonyme: false } })).rejects.toThrow(/POLL_IMMUTABLE/);
    // Une reponse d'une personne exterieure fige aussi le type.
    const { groupId, admin } = await seed(0);
    const svc = build();
    const r = await svc.create({ groupId, requestingUserId: admin, question: "Ext ?", format: "CHOIX", options: ["A", "B"], now: NOW });
    if (!r.ok) throw new Error(r.message);
    await asSealing((tx) => tx.$executeRaw`UPDATE "polls" SET "updatedAt" = "updatedAt" WHERE "id" = ${r.value.poll.id}`);
    await prisma.externalPollParticipation.create({ data: { pollId: r.value.poll.id, personRef: randomUUID(), envelope: testCodec.seal(r.value.poll.id, randomUUID(), [{ optionId: r.value.options[0]!.id, value: "OUI" }]) } });
    await expect(prisma.poll.update({ where: { id: r.value.poll.id }, data: { multiple: true } })).rejects.toThrow(/POLL_IMMUTABLE/);
  });
});

describe("migration des sondages anonymes DEJA en cours (anciens bulletins clairs)", () => {
  it("les bulletins sont convertis en enveloppes sans perte ; une modification ensuite remplace l'enveloppe ; le scellement relit aussi les non convertis", async () => {
    const { poll, memberIds } = await setup(3);
    const pollId = poll.poll.id;
    // Etat d'avant les enveloppes : participations sans enveloppe + bulletins clairs portant un claim (HMAC de la personne).
    const legacy = async (userId: string, optionIndex: number) => {
      await asSealing((tx) => tx.pollParticipation.create({ data: { pollId, userId } }));
      const claim = testCodec.legacyClaims(pollId, userId, false)[0]!;
      await asSealing(async (tx) => {
        const ballot = await tx.pollBallot.create({ data: { pollId, claim } });
        await tx.pollBallotLine.create({ data: { ballotId: ballot.id, optionId: poll.options[optionIndex]!.id, value: "OUI" } });
      });
    };
    await legacy(memberIds[0]!, 0);
    await legacy(memberIds[1]!, 1);
    await legacy(memberIds[2]!, 2);
    expect(await prisma.pollBallot.count({ where: { pollId } })).toBe(3);

    expect(await pollRepo.convertLegacyBallots(NOW)).toBeGreaterThanOrEqual(3);
    expect(await pollRepo.convertLegacyBallots(NOW)).toBe(0); // idempotent
    expect(await prisma.pollBallot.count({ where: { pollId } })).toBe(0);
    expect(await prisma.pollParticipation.count({ where: { pollId, envelope: { not: null } } })).toBe(3);

    // Chacun retrouve son choix et peut le modifier.
    const svc = build();
    const mine = await svc.get({ pollId, requestingUserId: memberIds[1]!, now: hours(1) });
    expect(mine.ok && mine.value.monChoix).toEqual([{ optionId: poll.options[1]!.id, value: "OUI" }]);
    expect((await svc.respond({ pollId, requestingUserId: memberIds[1]!, reponses: [{ optionId: poll.options[0]!.id }], now: hours(1) })).ok).toBe(true);
    await prisma.poll.update({ where: { id: pollId }, data: { closedAt: hours(2) } });
    expect(await pollRepo.sealBallots(pollId, hours(3))).toBe(true);
    const tally = await pollRepo.tally(pollId, true);
    expect(tally.find((t) => t.optionId === poll.options[0]!.id)?.count).toBe(2);
    expect(tally.find((t) => t.optionId === poll.options[2]!.id)?.count).toBe(1);
  });

  it("un bulletin clair non converti (jamais lu) est repris par le scellement, sans perte", async () => {
    const { poll, memberIds } = await setup(1);
    const pollId = poll.poll.id;
    await asSealing((tx) => tx.pollParticipation.create({ data: { pollId, userId: memberIds[0]! } }));
    await asSealing(async (tx) => {
      const ballot = await tx.pollBallot.create({ data: { pollId, claim: testCodec.legacyClaims(pollId, memberIds[0]!, false)[0]! } });
      await tx.pollBallotLine.create({ data: { ballotId: ballot.id, optionId: poll.options[3]!.id, value: "OUI" } });
    });
    await prisma.poll.update({ where: { id: pollId }, data: { closedAt: hours(1) } });
    expect(await pollRepo.sealBallots(pollId, hours(2))).toBe(true);
    const tally = await pollRepo.tally(pollId, true);
    expect(tally).toEqual([{ optionId: poll.options[3]!.id, value: "OUI", count: 1 }]);
  });
});

describe("ENVELOPPE-AAD : une enveloppe copiee sur une autre participation fait refuser le scellement", () => {
  it("membre : copie de A sur B dans le meme sondage -> erreur typee, RIEN d'ecrit, scellement possible apres restauration", async () => {
    const { svc, poll, admin, answer, memberIds } = await setup(3);
    const pollId = poll.poll.id;
    await answer(range(3), NOW);
    const [a, b] = await prisma.pollParticipation.findMany({ where: { pollId, userId: { in: [memberIds[0]!, memberIds[1]!] } }, orderBy: { userId: "asc" } });
    const original = b!.envelope;
    await prisma.pollParticipation.update({ where: { id: b!.id }, data: { envelope: a!.envelope } });
    // Le sondage est clos (echeance atteinte) ; le scellement est tente.
    await prisma.poll.update({ where: { id: pollId }, data: { closedAt: hours(1) } });
    await expect(pollRepo.sealBallots(pollId, hours(2))).rejects.toBeInstanceOf(SealingBlockedError);
    expect(await prisma.pollBallot.count({ where: { pollId } })).toBe(0);
    expect(await prisma.pollParticipation.count({ where: { pollId, envelope: { not: null } } })).toBe(3);
    expect((await prisma.poll.findUniqueOrThrow({ where: { id: pollId } })).sealedAt).toBeNull();
    // Restauration de l'enveloppe d'origine : le scellement reprend et compte 3 voix (pas 4).
    await asSealing((tx) => tx.pollParticipation.update({ where: { id: b!.id }, data: { envelope: original } }));
    expect(await pollRepo.sealBallots(pollId, hours(2))).toBe(true);
    expect(await prisma.pollBallot.count({ where: { pollId } })).toBe(3);
    void svc;
    void admin;
  });

  it("invite : copie entre deux participations exterieures -> meme refus", async () => {
    const { poll } = await setup(1);
    const pollId = poll.poll.id;
    const mk = async (opt: number) => {
      const id = randomUUID();
      await prisma.externalPollParticipation.create({ data: { id, pollId, personRef: randomUUID(), envelope: testCodec.seal(pollId, id, [{ optionId: poll.options[opt]!.id, value: "OUI" }]) } });
      return id;
    };
    const x = await mk(0);
    const y = await mk(1);
    const stolen = (await prisma.externalPollParticipation.findUniqueOrThrow({ where: { id: x } })).envelope;
    await prisma.externalPollParticipation.update({ where: { id: y }, data: { envelope: stolen } });
    await prisma.poll.update({ where: { id: pollId }, data: { closedAt: hours(1) } });
    await expect(pollRepo.sealBallots(pollId, hours(2))).rejects.toBeInstanceOf(SealingBlockedError);
    expect(await prisma.pollBallot.count({ where: { pollId } })).toBe(0);
  });
});
