import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { createPrismaPollRepo } from "../src/repositories/prismaPollRepo";
import { testCodec } from "./support/envelopeCodec";

/**
 * Garde-fous EN BASE des sondages (iteration 2) : ecriture refusee apres la fin (horloge de la base), type immuable apres la
 * premiere reponse, separation nominatif / anonyme, coherence option / sondage. Sans passer par le service : ce sont les
 * triggers eux-memes qui sont verifies.
 */
const prisma = new PrismaClient();
const pollRepo = createPrismaPollRepo(prisma, testCodec);
afterAll(async () => {
  await prisma.$disconnect();
});

const HOUR = 3_600_000;

async function fixture(over: { anonyme?: boolean; endsInMs?: number } = {}) {
  const now = new Date();
  const group = await prisma.group.create({ data: { name: `G-${randomUUID().slice(0, 8)}` } });
  const user = await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, name: "U" } });
  const poll = await prisma.poll.create({
    data: {
      groupId: group.id,
      createdByUserId: user.id,
      question: "Q ?",
      format: "CHOIX",
      anonyme: over.anonyme ?? false,
      createdAt: new Date(now.getTime() - HOUR),
      endsAt: new Date(now.getTime() + (over.endsInMs ?? 3 * HOUR)),
      options: { create: [{ position: 0, label: "A" }, { position: 1, label: "B" }] },
    },
    include: { options: { orderBy: { position: "asc" } } },
  });
  return { poll, user, option: poll.options[0]!, group };
}

/** Execute `fn` comme le fait la tache de scellement (la base ne laisse alors passer que cette transaction). */
async function asSealing<T>(fn: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('laccord.poll_sealing', 'on', true)`;
    return fn(tx);
  });
}

describe("ecriture refusee apres la fin (horloge de la base)", () => {
  it("participation, reponse nominative, bulletin et ligne refuses des qu'une cloture existe", async () => {
    const nominal = await fixture();
    await prisma.poll.update({ where: { id: nominal.poll.id }, data: { closedAt: new Date(Date.now() - 1000) } });
    await expect(prisma.pollParticipation.create({ data: { pollId: nominal.poll.id, userId: nominal.user.id } })).rejects.toThrow(/POLL_CLOSED/);
    await expect(prisma.pollAnswer.create({ data: { pollId: nominal.poll.id, userId: nominal.user.id, optionId: nominal.option.id } })).rejects.toThrow(/POLL_CLOSED/);
    const anon = await fixture({ anonyme: true });
    // Aucun bulletin clair avant le scellement : refuse meme sur un sondage ouvert.
    await expect(prisma.pollBallot.create({ data: { pollId: anon.poll.id, claim: "c-ouvert" } })).rejects.toThrow(/POLL_BALLOT_BEFORE_SEAL/);
    const ballot = await asSealing((tx) => tx.pollBallot.create({ data: { pollId: anon.poll.id, claim: "c-ouvert" } }));
    await prisma.poll.update({ where: { id: anon.poll.id }, data: { closedAt: new Date(Date.now() - 1000) } });
    await expect(prisma.pollBallot.create({ data: { pollId: anon.poll.id, claim: "c-tard" } })).rejects.toThrow(/POLL_CLOSED/);
    await expect(prisma.pollBallotLine.create({ data: { ballotId: ballot.id, optionId: anon.option.id } })).rejects.toThrow(/POLL_CLOSED/);
    await expect(prisma.pollBallot.update({ where: { id: ballot.id }, data: { claim: "c-modifie" } })).rejects.toThrow(/POLL_CLOSED/);
  });

  it("echeance passee selon l'horloge de la base : refus meme si l'application croit encore le sondage ouvert", async () => {
    const { poll, user, option } = await fixture({ endsInMs: 400 });
    await new Promise((resolve) => setTimeout(resolve, 700));
    // `now` applicatif perime (avant l'echeance) : la base tranche.
    const staleNow = new Date(poll.createdAt.getTime() + 1000);
    expect(await pollRepo.saveAnswer({ pollId: poll.id, userId: user.id, anonymous: false, lines: [{ optionId: option.id, value: "OUI" }], now: staleNow })).toBe("CLOSED");
    expect(await prisma.pollParticipation.count({ where: { pollId: poll.id } })).toBe(0);
    await expect(prisma.pollParticipation.create({ data: { pollId: poll.id, userId: user.id } })).rejects.toThrow(/POLL_CLOSED/);
  });

  it("reponse avec une horloge perimee en concurrence avec la cloture : jamais ecrite apres closedAt", async () => {
    const { poll, user, option } = await fixture();
    const staleNow = new Date(Date.now() - 10 * 60_000);
    const [, save] = await Promise.all([
      prisma.poll.update({ where: { id: poll.id }, data: { closedAt: new Date() } }),
      pollRepo.saveAnswer({ pollId: poll.id, userId: user.id, anonymous: false, lines: [{ optionId: option.id, value: "OUI" }], now: staleNow }),
    ]);
    expect(["SAVED", "CLOSED"]).toContain(save);
    // Quel que soit l'ordre, apres closedAt plus rien ne s'ecrit, meme avec un `now` anterieur a closedAt.
    expect(await pollRepo.saveAnswer({ pollId: poll.id, userId: user.id, anonymous: false, lines: [{ optionId: option.id, value: "NON" }], now: staleNow })).toBe("CLOSED");
  });
});

describe("type de sondage et coherence", () => {
  it("anonyme / format / multiple immuables apres la premiere participation, modifiables avant", async () => {
    const { poll, user } = await fixture();
    await prisma.poll.update({ where: { id: poll.id }, data: { multiple: true } });
    await prisma.pollParticipation.create({ data: { pollId: poll.id, userId: user.id } });
    await expect(prisma.poll.update({ where: { id: poll.id }, data: { anonyme: true } })).rejects.toThrow(/POLL_IMMUTABLE/);
    await expect(prisma.poll.update({ where: { id: poll.id }, data: { multiple: false } })).rejects.toThrow(/POLL_IMMUTABLE/);
    await expect(prisma.poll.update({ where: { id: poll.id }, data: { format: "DATES" } })).rejects.toThrow();
    await prisma.poll.update({ where: { id: poll.id }, data: { question: "Autre question ?" } });
  });

  it("aucune reponse nominative sur un sondage anonyme, aucun bulletin sur un sondage nominatif", async () => {
    const anon = await fixture({ anonyme: true });
    await expect(prisma.pollAnswer.create({ data: { pollId: anon.poll.id, userId: anon.user.id, optionId: anon.option.id } })).rejects.toThrow(/POLL_NOT_NOMINATIVE/);
    const nominal = await fixture({ anonyme: false });
    await expect(prisma.pollBallot.create({ data: { pollId: nominal.poll.id, claim: "x" } })).rejects.toThrow(/POLL_NOT_ANONYMOUS/);
  });

  it("une option d'un autre sondage est refusee (reponse nominative et ligne de bulletin)", async () => {
    const a = await fixture({ anonyme: false });
    const b = await fixture({ anonyme: false });
    await expect(prisma.pollAnswer.create({ data: { pollId: a.poll.id, userId: a.user.id, optionId: b.option.id } })).rejects.toThrow(/POLL_OPTION_MISMATCH/);
    const c = await fixture({ anonyme: true });
    const ballot = await asSealing((tx) => tx.pollBallot.create({ data: { pollId: c.poll.id, claim: "ok" } }));
    await expect(asSealing((tx) => tx.pollBallotLine.create({ data: { ballotId: ballot.id, optionId: b.option.id } }))).rejects.toThrow(/POLL_OPTION_MISMATCH/);
    await asSealing((tx) => tx.pollBallotLine.create({ data: { ballotId: ballot.id, optionId: c.option.id } }));
    await expect(prisma.pollBallotLine.create({ data: { ballotId: ballot.id, optionId: c.option.id } })).rejects.toThrow(/POLL_BALLOT_BEFORE_SEAL|Unique/);
  });
});

describe("passerelles : cle d'idempotence sourcePollId (base reelle)", () => {
  it("un seul sujet et un seul evenement par sondage, meme appeles en parallele ; le rejeu renvoie l'existant", async () => {
    const { createPrismaSujetRepo } = await import("../src/repositories/prismaSujetRepo");
    const { createPrismaEventRepo } = await import("../src/repositories/prismaEventRepo");
    const sujetRepo = createPrismaSujetRepo(prisma);
    const eventRepo = createPrismaEventRepo(prisma);
    const { poll, user, group } = await fixture();
    const project = await prisma.project.create({ data: { groupId: group.id, name: "P", createdByUserId: user.id } });
    const sujets = await Promise.all(
      Array.from({ length: 6 }, () => sujetRepo.createSujet({ projectId: project.id, groupId: group.id, title: "T", description: "D", authorUserId: user.id, status: "PROPOSE", sourcePollId: poll.id })),
    );
    expect(new Set(sujets.map((s) => s.id)).size).toBe(1);
    expect(await prisma.sujet.count({ where: { sourcePollId: poll.id } })).toBe(1);
    const data = {
      groupId: group.id, projectId: null, organizerUserId: user.id, createdByUserId: user.id, titre: "E", description: null, categorie: "AUTRE" as const,
      startsAt: new Date(Date.now() + 5 * HOUR), endsAt: null, lieu: null, inscriptionActive: true, placesMax: null, repondreAvant: null,
      listeAttenteActive: false, visibiliteParticipants: "LISTE" as const, personnesMax: 5, status: "PUBLIE" as const, rappelAt: null, sourcePollId: poll.id, now: new Date(),
    };
    const events = await Promise.all(Array.from({ length: 6 }, () => eventRepo.createWithinQuota(data, { since: new Date(Date.now() - HOUR), max: 100 })));
    const ids = new Set(events.map((e) => ("created" in e ? e.created.id : "")));
    expect(ids.size).toBe(1);
    expect(await prisma.event.count({ where: { sourcePollId: poll.id } })).toBe(1);
    // Un sondage sans cle (null) n'est pas contraint : plusieurs objets sans origine restent possibles.
    const a = await sujetRepo.createSujet({ projectId: project.id, groupId: group.id, title: "T2", description: "D", authorUserId: user.id, status: "PROPOSE" });
    const b = await sujetRepo.createSujet({ projectId: project.id, groupId: group.id, title: "T3", description: "D", authorUserId: user.id, status: "PROPOSE" });
    expect(a.id).not.toBe(b.id);
  }, 60_000);
});
