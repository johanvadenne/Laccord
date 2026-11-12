import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { testCodec } from "./support/envelopeCodec";
import { createExternalAccessService } from "../src/domain/externalAccessService";
import { ERASE_DELAY_MS, INVITATIONS_MAX_PER_RECIPIENT_PER_DAY, MAIL_MAX_ATTEMPTS } from "../src/domain/externalAccessLifecycle";
import { createGroupService } from "../src/domain/groupService";
import { createHomeInvalidator } from "../src/domain/homeInvalidation";
import { createNotificationService } from "../src/domain/notificationService";
import { createPollNotifier } from "../src/domain/pollNotifier";
import { createPollService, type PollDetail } from "../src/domain/pollService";
import { hashToken } from "../src/lib/publicToken";
import { createPrismaAnnouncementRepo } from "../src/repositories/prismaAnnouncementRepo";
import { createPrismaAuthRepo } from "../src/repositories/prismaAuthRepo";
import { createPrismaEventRepo } from "../src/repositories/prismaEventRepo";
import { createPrismaExternalAccessRepo } from "../src/repositories/prismaExternalAccessRepo";
import { createPrismaGroupRepo } from "../src/repositories/prismaGroupRepo";
import { createPrismaModerationRepo } from "../src/repositories/prismaModerationRepo";
import { createPrismaNotificationRepo } from "../src/repositories/prismaNotificationRepo";
import { createPrismaPollRepo } from "../src/repositories/prismaPollRepo";
import { createPrismaProjectRepo } from "../src/repositories/prismaProjectRepo";
import { FakeExternalScheduler, FakeMailSender, KEYS, OPTOUT_KEY } from "./support/externalHarness";
import { MemoryNotificationMail } from "./support/memoryNotificationMail";
import { MemoryRealtime } from "./support/memoryRealtime";

/**
 * Acces des personnes exterieures sur Postgres REEL (tranche 12) : aucun jeton en clair dans aucune table, reponses identiques
 * pour tous les jetons invalides, unicite et reponses sous concurrence, secret du sondage anonyme (aucune jointure entre invitation,
 * participation et bulletin), suppression a la demande et a J+30 (totaux conserves), gardes de la base.
 */
const prisma = new PrismaClient();
const pollRepo = createPrismaPollRepo(prisma, testCodec);
const groupRepo = createPrismaGroupRepo(prisma);
const projectRepo = createPrismaProjectRepo(prisma);
const authRepo = createPrismaAuthRepo(prisma);
const notificationRepo = createPrismaNotificationRepo(prisma);
const moderationRepo = createPrismaModerationRepo(prisma);
const announcementRepo = createPrismaAnnouncementRepo(prisma);
const eventRepo = createPrismaEventRepo(prisma);
const externalRepo = createPrismaExternalAccessRepo(prisma, testCodec);

afterAll(async () => {
  await prisma.$disconnect();
});

const NOW = new Date();
const hours = (n: number, from: Date = NOW) => new Date(from.getTime() + n * 3_600_000);
const days = (n: number, from: Date = NOW) => new Date(from.getTime() + n * 86_400_000);

function build() {
  const mailSender = new FakeMailSender();
  const scheduler = new FakeExternalScheduler();
  const realtime = new MemoryRealtime();
  const notificationService = createNotificationService({ groupRepo, notificationRepo, authRepo, mail: new MemoryNotificationMail(), realtime, webBaseUrl: "http://localhost:3000" });
  const homeInvalidator = createHomeInvalidator({ groupRepo, realtime });
  const notifier = createPollNotifier({ groupRepo, pollRepo, notificationService, homeInvalidator, moderationRepo });
  const pollService = createPollService({ groupRepo, projectRepo, pollRepo, authRepo, notifier, homeInvalidator });
  const groupService = createGroupService({ repo: groupRepo, moderationRepo, notificationService, homeInvalidator });
  const tokens: string[] = [];
  const service = createExternalAccessService({
    repo: externalRepo,
    groupRepo,
    projectRepo,
    authRepo,
    moderationRepo,
    announcementRepo,
    eventRepo,
    pollRepo,
    pollOptions: pollRepo,
    keys: KEYS,
    optOutKey: OPTOUT_KEY,
    mailSender,
    scheduler,
    groupJoin: groupService,
    webBaseUrl: "http://localhost:3000",
    generateToken: () => {
      const t = randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "").slice(0, 11);
      // 43 caracteres base64url : forme attendue d'un jeton.
      tokens.push(t);
      return t;
    },
  });
  return { service, pollService, mailSender, scheduler, tokens, groupService };
}

async function seed() {
  const old = new Date(Date.now() - 3 * 86_400_000);
  const groupId = (await prisma.group.create({ data: { name: `G12-${randomUUID().slice(0, 8)}`, createdAt: old } })).id;
  const mk = async (role: "ADMINISTRATEUR" | "MODERATEUR" | "MEMBRE", name: string) => {
    const id = (await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, name, createdAt: old } })).id;
    await prisma.membership.create({ data: { userId: id, groupId, role, status: "ACTIF" } });
    return id;
  };
  const admin = await mk("ADMINISTRATEUR", "Alice");
  const member = await mk("MEMBRE", "Bob");
  return { groupId, admin, member };
}

async function makeEvent(groupId: string, organizerUserId: string, over: Record<string, unknown> = {}) {
  return prisma.event.create({
    data: {
      groupId,
      organizerUserId,
      createdByUserId: organizerUserId,
      titre: "Repas",
      categorie: "FETE",
      startsAt: days(5),
      endsAt: hours(5 * 24 + 3),
      lieu: "Salle",
      status: "PUBLIE",
      ...over,
    },
  });
}

async function makePoll(svc: ReturnType<typeof build>["pollService"], groupId: string, admin: string, over: Record<string, unknown> = {}): Promise<PollDetail> {
  const r = await svc.create({ groupId, requestingUserId: admin, question: "Quel theme ?", format: "CHOIX", options: ["A", "B", "C"], anonyme: false, now: NOW, ...over });
  if (!r.ok) throw new Error(`${r.error} ${r.message}`);
  return r.value;
}

/** Fait coincider la fin d'un sondage avec `endsAt` (et son debut avant) : la base impose endsAt > createdAt ; instants UTC explicites. */
async function setPollWindow(pollId: string, endsAt: Date, createdAt: Date) {
  await prisma.$executeRaw`UPDATE "polls" SET "createdAt" = (${createdAt}::timestamptz AT TIME ZONE 'UTC'), "endsAt" = (${endsAt}::timestamptz AT TIME ZONE 'UTC') WHERE "id" = ${pollId}`;
}

async function invite(b: ReturnType<typeof build>, who: string, targetType: "EVENEMENT" | "SONDAGE", targetId: string, email: string, now = NOW, displayName = `Marie-${randomUUID().slice(0, 8)}`) {
  const r = await b.service.invite({ requestingUserId: who, targetType, targetId, email, displayName, now });
  if (!r.ok) throw new Error(`${r.error} ${r.message}`);
  expect((await b.service.deliverInvitationMail({ invitationId: r.value.id, now })).delivered).toBe(true);
  return { invitation: r.value, token: b.mailSender.tokenFor(email), displayName };
}

// Un domaine DISTINCT par adresse : le plafond par domaine et par jour (tous groupes) s'applique aussi a la base de developpement partagee.
const addr = () => { const id = randomUUID(); return `${id.slice(0, 12)}@d${id.slice(0, 8)}.example.test`; };

/** Compte, dans TOUTES les tables du schema public, les lignes dont la representation texte contient `needle`. */
async function rowsContaining(needle: string): Promise<Array<{ table: string; count: number }>> {
  const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
  const found: Array<{ table: string; count: number }> = [];
  for (const { tablename } of tables) {
    const rows = await prisma.$queryRawUnsafe<Array<{ n: number }>>(`SELECT COUNT(*)::int AS n FROM "${tablename.replace(/"/g, "")}" t WHERE t::text LIKE $1`, `%${needle}%`);
    if ((rows[0]?.n ?? 0) > 0) found.push({ table: tablename, count: rows[0]?.n ?? 0 });
  }
  return found;
}

describe("aucun jeton ni adresse en clair dans la base", () => {
  it("ni le jeton du lien public, ni celui de l'invitation (avant et apres l'envoi), ni l'adresse, dans AUCUNE table", { timeout: 120_000 }, async () => {
    const b = build();
    const { groupId, admin } = await seed();
    const event = await makeEvent(groupId, admin);
    const link = await b.service.createLink({ requestingUserId: admin, targetType: "EVENEMENT", targetId: event.id, now: NOW });
    if (!link.ok) throw new Error(link.message);
    const email = addr();
    const created = await b.service.invite({ requestingUserId: admin, targetType: "EVENEMENT", targetId: event.id, email, displayName: `Marie Curie ${email.slice(0, 6)}`, now: NOW });
    if (!created.ok) throw new Error(created.message);
    const invToken = b.tokens[1] as string;
    // Avant l'envoi : le jeton n'existe que chiffre.
    expect(await rowsContaining(link.value.token)).toEqual([]);
    expect(await rowsContaining(invToken)).toEqual([]);
    expect(await rowsContaining(email)).toEqual([]);
    expect(await rowsContaining(`Marie Curie ${email.slice(0, 6)}`)).toEqual([{ table: "external_invitations", count: 1 }]);
    await b.service.deliverInvitationMail({ invitationId: created.value.id, now: NOW });
    expect(await rowsContaining(invToken)).toEqual([]);
    expect(await rowsContaining(email)).toEqual([]);
    const row = await prisma.externalInvitation.findUniqueOrThrow({ where: { id: created.value.id } });
    expect(row.tokenEnc).toBeNull();
    expect(row.tokenHash).toBe(hashToken(invToken, KEYS.current));
    expect(row.mailSentAt).not.toBeNull();
    // Journal de moderation : ni jeton ni adresse.
    const journal = await prisma.moderationJournalEntry.findMany({ where: { groupId } });
    expect(JSON.stringify(journal)).not.toContain(link.value.token);
    expect(JSON.stringify(journal)).not.toContain(email);
  });

  it("la base refuse elle-meme un jeton en clair (CHECK de format) et des donnees personnelles sur une invitation effacee", async () => {
    const { groupId, admin } = await seed();
    const clear = "a".repeat(43);
    await expect(
      prisma.publicLink.create({ data: { groupId, targetType: "ANNONCE", targetId: randomUUID(), tokenHash: clear, createdByUserId: admin } }),
    ).rejects.toThrow(/public_links_token_hash_format/);
    await expect(
      prisma.externalInvitation.create({
        data: { groupId, targetType: "EVENEMENT", targetId: randomUUID(), personRef: randomUUID(), emailHash: hashToken("x", KEYS.current), tokenHash: clear, invitedByUserId: admin, expiresAt: days(1) },
      }),
    ).rejects.toThrow(/external_invitations_token_hash_format/);
    await expect(
      prisma.externalInvitation.create({
        data: { groupId, targetType: "EVENEMENT", targetId: randomUUID(), personRef: randomUUID(), emailHash: hashToken("y", KEYS.current), tokenHash: hashToken("z".repeat(43), KEYS.current), invitedByUserId: admin, expiresAt: days(1), deletedAt: NOW },
      }),
    ).rejects.toThrow(/external_invitations_erased_clean/);
    await expect(
      prisma.externalInvitation.create({
        data: { groupId, targetType: "EVENEMENT", targetId: randomUUID(), emailHash: null, tokenHash: hashToken("w".repeat(43), KEYS.current), invitedByUserId: admin, expiresAt: days(1) },
      }),
    ).rejects.toThrow(/external_invitations_live_complete/);
    await expect(
      prisma.externalInvitation.create({
        data: { groupId, targetType: "EVENEMENT", targetId: randomUUID(), personRef: randomUUID(), emailHash: hashToken("v", KEYS.current), tokenHash: hashToken("v".repeat(43), KEYS.current), tokenEnc: "e1.aaaaaaaa.x", mailSentAt: NOW, invitedByUserId: admin, expiresAt: days(1) },
      }),
    ).rejects.toThrow(/external_invitations_token_pending_only/);
    // DB-c : une adresse ou un jeton en clair ne peut pas se glisser dans les colonnes chiffrees.
    await expect(
      prisma.externalInvitation.create({
        data: { groupId, targetType: "EVENEMENT", targetId: randomUUID(), personRef: randomUUID(), emailHash: hashToken("u", KEYS.current), emailEnc: "marie@example.test", tokenHash: hashToken("u".repeat(43), KEYS.current), invitedByUserId: admin, expiresAt: days(1) },
      }),
    ).rejects.toThrow(/external_invitations_email_enc_format/);
    await expect(
      prisma.externalInvitation.create({
        data: { groupId, targetType: "EVENEMENT", targetId: randomUUID(), personRef: randomUUID(), emailHash: hashToken("t", KEYS.current), tokenEnc: clear, tokenHash: hashToken("t".repeat(43), KEYS.current), invitedByUserId: admin, expiresAt: days(1) },
      }),
    ).rejects.toThrow(/external_invitations_token_enc_format/);
    // Les nouvelles empreintes ont le meme format verifie, et disparaissent avec l'effacement.
    await expect(
      prisma.externalInvitation.create({
        data: { groupId, targetType: "EVENEMENT", targetId: randomUUID(), personRef: randomUUID(), emailHash: hashToken("s", KEYS.current), emailCanonHash: "pas-une-empreinte", tokenHash: hashToken("s".repeat(43), KEYS.current), invitedByUserId: admin, expiresAt: days(1) },
      }),
    ).rejects.toThrow(/external_invitations_canon_hash_format/);
  });
});

describe("reponses identiques pour tous les jetons invalides (base reelle)", () => {
  it("inconnu, mal forme, remplace, revoque, expire, desactive, element disparu : meme corps", async () => {
    const b = build();
    const { groupId, admin } = await seed();
    const event = await makeEvent(groupId, admin);
    const announcement = await prisma.announcement.create({ data: { groupId, createdByUserId: admin, titre: "Annonce", texte: "Texte", publishAt: hours(-1), endsAt: days(3) } });
    const email = addr();
    const first = await invite(b, admin, "EVENEMENT", event.id, email);
    const second = await invite(b, admin, "EVENEMENT", event.id, email, hours(1));
    const revokedEmail = addr();
    const revoked = await invite(b, admin, "EVENEMENT", event.id, revokedEmail);
    await b.service.revokeInvitation({ requestingUserId: admin, invitationId: revoked.invitation.id, now: hours(1) });
    const link = await b.service.createLink({ requestingUserId: admin, targetType: "ANNONCE", targetId: announcement.id, expiresAt: hours(3), now: NOW });
    const disabled = await b.service.createLink({ requestingUserId: admin, targetType: "ANNONCE", targetId: announcement.id, now: NOW });
    if (!link.ok || !disabled.ok) throw new Error("creation de lien refusee");
    await b.service.disableLink({ requestingUserId: admin, linkId: disabled.value.link.id, now: NOW });

    const unknownInv = await b.service.readInvitation({ token: "H".repeat(43), now: hours(2) });
    expect(unknownInv).toMatchObject({ ok: false, error: "UNAVAILABLE" });
    for (const token of [first.token, revoked.token, "x", "../..", "'; DROP TABLE users;--", "A".repeat(10_000)]) {
      expect(await b.service.readInvitation({ token, now: hours(2) })).toEqual(unknownInv);
    }
    expect((await b.service.readInvitation({ token: second.token, now: hours(2) })).ok).toBe(true);
    // Apres la fin de l'evenement.
    expect(await b.service.readInvitation({ token: second.token, now: days(6) })).toEqual(unknownInv);

    const unknownLink = await b.service.readPublicLink({ token: "J".repeat(43), now: hours(2) });
    for (const token of [disabled.value.token, "k", "A".repeat(10_000)]) expect(await b.service.readPublicLink({ token, now: hours(2) })).toEqual(unknownLink);
    expect((await b.service.readPublicLink({ token: link.value.token, now: hours(2) })).ok).toBe(true);
    expect(await b.service.readPublicLink({ token: link.value.token, now: hours(3) })).toEqual(unknownLink);
    await prisma.announcement.update({ where: { id: announcement.id }, data: { retireeAt: NOW } });
    const other = await b.service.createLink({ requestingUserId: admin, targetType: "ANNONCE", targetId: announcement.id, now: NOW });
    expect(other).toMatchObject({ ok: false });
    expect(await b.service.readPublicLink({ token: disabled.value.token, now: hours(1) })).toEqual(unknownLink);
  });

  it("un jeton d'un autre groupe ne donne rien d'autre que son propre element", async () => {
    const b = build();
    const g1 = await seed();
    const g2 = await seed();
    const e1 = await makeEvent(g1.groupId, g1.admin, { titre: "Fete du groupe 1" });
    const e2 = await makeEvent(g2.groupId, g2.admin, { titre: "Fete du groupe 2" });
    const t1 = await invite(b, g1.admin, "EVENEMENT", e1.id, addr());
    const t2 = await invite(b, g2.admin, "EVENEMENT", e2.id, addr());
    const v1 = await b.service.readInvitation({ token: t1.token, now: hours(1) });
    const v2 = await b.service.readInvitation({ token: t2.token, now: hours(1) });
    expect(v1).toMatchObject({ ok: true, value: { event: { titre: "Fete du groupe 1" } } });
    expect(v2).toMatchObject({ ok: true, value: { event: { titre: "Fete du groupe 2" } } });
    expect(JSON.stringify(v1)).not.toContain("groupe 2");
    // Un administrateur du groupe 1 ne peut ni inviter ni lister pour l'evenement du groupe 2.
    expect(await b.service.invite({ requestingUserId: g1.admin, targetType: "EVENEMENT", targetId: e2.id, email: addr(), now: NOW })).toMatchObject({ ok: false, error: "NOT_FOUND" });
    expect(await b.service.listInvitations({ requestingUserId: g1.admin, targetType: "EVENEMENT", targetId: e2.id, now: NOW })).toMatchObject({ ok: false, error: "NOT_FOUND" });
  });
});

describe("concurrence reelle", () => {
  it("huit invitations simultanees a la meme adresse : une seule invitation active (index unique partiel)", async () => {
    const b = build();
    const { groupId, admin } = await seed();
    const mod = (await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, name: "Mod", createdAt: new Date(Date.now() - 3 * 86_400_000) } })).id;
    await prisma.membership.create({ data: { userId: mod, groupId, role: "MODERATEUR", status: "ACTIF" } });
    const event = await makeEvent(groupId, admin);
    const email = addr();
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) => b.service.invite({ requestingUserId: i % 2 === 0 ? admin : mod, targetType: "EVENEMENT", targetId: event.id, email, now: hours(i / 100) })),
    );
    const okCount = results.filter((r) => r.ok).length;
    expect(okCount).toBeGreaterThanOrEqual(INVITATIONS_MAX_PER_RECIPIENT_PER_DAY - 1);
    const active = await prisma.externalInvitation.count({ where: { targetId: event.id, supersededAt: null, revokedAt: null, deletedAt: null } });
    expect(active).toBe(1);
    // Une seule personRef pour toute la chaine de remplacements.
    const refs = await prisma.externalInvitation.findMany({ where: { targetId: event.id }, select: { personRef: true } });
    expect(new Set(refs.map((r) => r.personRef)).size).toBe(1);
    // Le plafond par adresse (3 par jour) coupe le reste SANS le dire a l'organisateur (reponse apparente de succes) : trois lignes seulement.
    expect(results.every((r) => r.ok)).toBe(true);
    expect(refs).toHaveLength(INVITATIONS_MAX_PER_RECIPIENT_PER_DAY);
  });

  it("cinquante reponses simultanees d'une meme invitation : une participation, un jeu de reponses, pas de doublon", async () => {
    const b = build();
    const { groupId, admin } = await seed();
    const poll = await makePoll(b.pollService, groupId, admin, { multiple: true });
    const { token } = await invite(b, admin, "SONDAGE", poll.poll.id, addr());
    const ids = poll.options.map((o) => o.id);
    const results = await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        b.service.respond({ token, now: hours(1), poll: ids.slice(0, (i % 3) + 1).map((optionId) => ({ optionId })) }),
      ),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    expect(await prisma.externalPollParticipation.count({ where: { pollId: poll.poll.id } })).toBe(1);
    const answers = await prisma.externalPollAnswer.findMany({ where: { pollId: poll.poll.id } });
    expect(answers.length).toBeGreaterThanOrEqual(1);
    expect(answers.length).toBeLessThanOrEqual(3);
    expect(new Set(answers.map((a) => a.optionId)).size).toBe(answers.length);

    const event = await makeEvent(groupId, admin);
    const inv = await invite(b, admin, "EVENEMENT", event.id, addr());
    const eventResults = await Promise.all(
      Array.from({ length: 50 }, (_, i) => b.service.respond({ token: inv.token, now: hours(1), event: { reponse: i % 2 === 0 ? "VIENT" : "PEUT_ETRE", personnes: (i % 5) + 1 } })),
    );
    expect(eventResults.every((r) => r.ok)).toBe(true);
    expect(await prisma.externalEventResponse.count({ where: { eventId: event.id } })).toBe(1);
  });

  it("deux envois simultanes du meme e-mail : un seul part (revendication atomique)", async () => {
    const b = build();
    const { groupId, admin } = await seed();
    const event = await makeEvent(groupId, admin);
    const created = await b.service.invite({ requestingUserId: admin, targetType: "EVENEMENT", targetId: event.id, email: addr(), now: NOW });
    if (!created.ok) throw new Error(created.message);
    const results = await Promise.all(Array.from({ length: 6 }, () => b.service.deliverInvitationMail({ invitationId: created.value.id, now: NOW })));
    expect(results.filter((r) => r.delivered)).toHaveLength(1);
    expect(b.mailSender.sent).toHaveLength(1);
  });
});

describe("sondage nominatif avec invites : totaux", () => {
  it("les reponses des invites comptent dans les totaux et les repondants comme celles des membres", async () => {
    const b = build();
    const { groupId, admin, member } = await seed();
    const poll = await makePoll(b.pollService, groupId, admin);
    const [a, bOpt] = poll.options;
    const { token } = await invite(b, admin, "SONDAGE", poll.poll.id, addr());
    await b.service.respond({ token, now: hours(1), poll: [{ optionId: a?.id ?? "" }] });
    await b.pollService.respond({ pollId: poll.poll.id, requestingUserId: member, reponses: [{ optionId: bOpt?.id ?? "" }], now: hours(1) });
    expect(await pollRepo.countRespondents(poll.poll.id, false)).toBe(2);
    expect((await pollRepo.countParticipants([poll.poll.id])).get(poll.poll.id)).toBe(2);
    const tally = await pollRepo.tally(poll.poll.id, false);
    expect(tally.sort((x, y) => x.optionId.localeCompare(y.optionId))).toEqual([a, bOpt].map((o) => ({ optionId: o?.id, value: "OUI", count: 1 })).sort((x, y) => String(x.optionId).localeCompare(String(y.optionId))));
  });
});

describe("secret du sondage ANONYME avec invites (meme rigueur que prismaSlice11Secret)", () => {
  it("aucune jointure ne relie l'invitation, la participation et le bulletin (xmin, colonnes), pendant le sondage et apres le scellement", async () => {
    const b = build();
    const { groupId, admin } = await seed();
    const poll = await makePoll(b.pollService, groupId, admin, { anonyme: true, multiple: true, options: ["A", "B", "C", "D"] });
    const people: Array<{ token: string; mask: number; email: string }> = [];
    for (let i = 0; i < 6; i++) {
      const email = addr();
      people.push({ ...(await invite(b, admin, "SONDAGE", poll.poll.id, email)), mask: i + 1, email });
    }
    const linesOf = (mask: number) => poll.options.filter((_, bit) => (mask >> bit) & 1).map((o) => ({ optionId: o.id }));
    for (const p of people) expect((await b.service.respond({ token: p.token, now: hours(1), poll: linesOf(p.mask) })).ok).toBe(true);
    // Modifications.
    for (const p of people.slice(0, 3)) expect((await b.service.respond({ token: p.token, now: hours(2), poll: linesOf(((p.mask + 2) % 15) + 1) })).ok).toBe(true);

    // AVANT la cloture : AUCUN bulletin (le choix n'existe que chiffre dans la participation) -> rien a rapprocher.
    expect(await prisma.pollBallot.count({ where: { pollId: poll.poll.id } })).toBe(0);
    expect(await prisma.pollBallotLine.count({ where: { ballot: { pollId: poll.poll.id } } })).toBe(0);
    const adjacent = await prisma.$queryRaw<Array<{ n: number }>>`
      SELECT COUNT(*)::int AS n FROM "external_poll_participations" p JOIN "poll_ballots" b ON b."pollId" = p."pollId"
       AND abs(b.xmin::text::bigint - p.xmin::text::bigint) <= 3 WHERE p."pollId" = ${poll.poll.id}`;
    expect(adjacent[0]?.n).toBe(0);
    const adjacentInvitation = await prisma.$queryRaw<Array<{ n: number }>>`
      SELECT COUNT(*)::int AS n FROM "external_invitations" i JOIN "poll_ballots" b ON b."pollId" = i."targetId"
       AND abs(b.xmin::text::bigint - i.xmin::text::bigint) <= 3 WHERE i."targetId" = ${poll.poll.id}`;
    expect(adjacentInvitation[0]?.n).toBe(0);
    const envelopes = await prisma.externalPollParticipation.findMany({ where: { pollId: poll.poll.id }, select: { envelope: true } });
    expect(envelopes).toHaveLength(6);
    for (const e of envelopes) {
      expect(e.envelope).toMatch(/^p1\./);
      for (const o of poll.options) expect(e.envelope).not.toContain(o.id);
    }
    expect(await prisma.externalPollAnswer.count({ where: { pollId: poll.poll.id } })).toBe(0);
    expect(await prisma.externalInvitation.count({ where: { targetId: poll.poll.id, lastRespondedAt: { not: null } } })).toBe(0);

    // Scellement a la cloture : un seul xmin pour tous les bulletins, distinct de celui des participations.
    const closed = await b.pollService.close({ pollId: poll.poll.id, requestingUserId: admin, now: hours(3) });
    expect(closed.ok).toBe(true);
    const sealed = await prisma.$queryRaw<Array<{ x: string }>>`SELECT DISTINCT xmin::text AS x FROM "poll_ballots" WHERE "pollId" = ${poll.poll.id}`;
    expect(sealed).toHaveLength(1);
    expect(await prisma.externalPollParticipation.count({ where: { pollId: poll.poll.id, envelope: { not: null } } })).toBe(0);
    const ballots = await prisma.pollBallot.findMany({ where: { pollId: poll.poll.id }, include: { lines: true } });
    const ballotDump = JSON.stringify(ballots);
    const refs = await prisma.externalInvitation.findMany({ where: { targetId: poll.poll.id }, select: { id: true, personRef: true, emailHash: true, tokenHash: true } });
    for (const r of refs) for (const v of [r.id, r.personRef, r.emailHash, r.tokenHash]) expect(ballotDump).not.toContain(v ?? "impossible");
    // Les bulletins comptent dans les totaux (6 repondants, tous ensemble).
    expect(await pollRepo.countRespondents(poll.poll.id, true)).toBe(6);
  });

  it("une personne qui supprime ses donnees pendant le sondage retire son enveloppe ; apres la fin, le bulletin reste (totaux) sans lien", async () => {
    const b = build();
    const { groupId, admin } = await seed();
    const poll = await makePoll(b.pollService, groupId, admin, { anonyme: true });
    const [opt] = poll.options;
    const p1 = await invite(b, admin, "SONDAGE", poll.poll.id, addr());
    const p2 = await invite(b, admin, "SONDAGE", poll.poll.id, addr());
    await b.service.respond({ token: p1.token, now: hours(1), poll: [{ optionId: opt?.id ?? "" }] });
    await b.service.respond({ token: p2.token, now: hours(1), poll: [{ optionId: opt?.id ?? "" }] });
    expect(await prisma.pollBallot.count({ where: { pollId: poll.poll.id } })).toBe(0);
    expect(await prisma.externalPollParticipation.count({ where: { pollId: poll.poll.id, envelope: { not: null } } })).toBe(2);
    expect(await b.service.eraseMyData({ token: p1.token, now: hours(2) })).toEqual({ erased: true });
    expect(await prisma.externalPollParticipation.count({ where: { pollId: poll.poll.id } })).toBe(1);
    // Le sondage s'est termine il y a plus de 30 jours : l'effacement automatique retire la participation, le bulletin reste.
    await setPollWindow(poll.poll.id, days(-31), days(-35));
    expect(await pollRepo.sealBallots(poll.poll.id, NOW)).toBe(true);
    // Le droit de faire supprimer ses donnees ne s'eteint pas avec le sondage : l'effacement a la demande agit aussi apres la fin.
    expect(await b.service.eraseMyData({ token: p2.token, now: NOW })).toEqual({ erased: true });
    expect(await prisma.externalInvitation.count({ where: { targetId: poll.poll.id, deletedAt: null } })).toBe(0);
    expect(await prisma.pollBallot.count({ where: { pollId: poll.poll.id } })).toBe(1);
    expect(await prisma.externalPollParticipation.count({ where: { pollId: poll.poll.id } })).toBe(0);
  });
});

describe("suppression des donnees (base reelle)", () => {
  it("a la demande : reponse d'evenement supprimee, adresse et nom effaces ; recommencer est sans effet", async () => {
    const b = build();
    const { groupId, admin } = await seed();
    const event = await makeEvent(groupId, admin);
    const email = addr();
    const { token, invitation, displayName } = await invite(b, admin, "EVENEMENT", event.id, email);
    await b.service.respond({ token, now: hours(1), event: { reponse: "VIENT", personnes: 2 } });
    expect(await prisma.externalEventResponse.count({ where: { eventId: event.id } })).toBe(1);
    expect(await b.service.eraseMyData({ token, now: hours(2) })).toEqual({ erased: true });
    expect(await prisma.externalEventResponse.count({ where: { eventId: event.id } })).toBe(0);
    const row = await prisma.externalInvitation.findUniqueOrThrow({ where: { id: invitation.id } });
    expect(row).toMatchObject({ emailEnc: null, emailHash: null, displayName: null, personRef: null, tokenEnc: null });
    expect(row.deletedAt).not.toBeNull();
    expect(await rowsContaining(email)).toEqual([]);
    expect(await rowsContaining(displayName)).toEqual([]);
    // Rejouer : meme reponse, sans effet (aucun oracle).
    expect(await b.service.eraseMyData({ token, now: hours(3) })).toEqual({ erased: true });
  });

  it("J+30 : rien avant, effacement a la borne, totaux nominatifs conserves sans lien, rejeu et crash sans doublon", async () => {
    const b = build();
    const { groupId, admin, member } = await seed();
    const poll = await makePoll(b.pollService, groupId, admin);
    const [opt] = poll.options;
    const email = addr();
    const { token, invitation } = await invite(b, admin, "SONDAGE", poll.poll.id, email);
    await b.service.respond({ token, now: hours(1), poll: [{ optionId: opt?.id ?? "" }] });
    await b.pollService.respond({ pollId: poll.poll.id, requestingUserId: member, reponses: [{ optionId: opt?.id ?? "" }], now: hours(1) });
    // Le sondage s'est termine il y a exactement 30 jours moins une seconde, puis 30 jours.
    const end = days(-10);
    await setPollWindow(poll.poll.id, end, days(-20));
    const before = new Date(end.getTime() + ERASE_DELAY_MS - 1000);
    // La base de developpement contient d'autres invitations : on ne regarde que celles de CE groupe.
    const mine = async (now: Date) => (await externalRepo.listEraseDue(now, ERASE_DELAY_MS, 5000)).filter((d) => d.groupId === groupId).map((d) => d.id);
    expect(await mine(before)).toEqual([]);
    expect(await b.service.eraseIfDue({ invitationId: invitation.id, now: before })).toEqual({ erased: false });
    const at = new Date(end.getTime() + ERASE_DELAY_MS);
    expect(await mine(at)).toEqual([invitation.id]);
    // Deux executions simultanees de la tache (rejeu / reprise apres crash) : une seule efface, aucun doublon, aucune erreur.
    const runs = await Promise.all([b.service.eraseIfDue({ invitationId: invitation.id, now: at }), b.service.eraseIfDue({ invitationId: invitation.id, now: at })]);
    expect(runs.filter((r) => r.erased)).toHaveLength(1);
    expect(await b.service.eraseIfDue({ invitationId: invitation.id, now: new Date(at.getTime() + 60_000) })).toEqual({ erased: false });
    expect(await mine(new Date(at.getTime() + 60_000))).toEqual([]);
    const row = await prisma.externalInvitation.findUniqueOrThrow({ where: { id: invitation.id } });
    expect(row).toMatchObject({ emailEnc: null, emailHash: null, displayName: null, personRef: null });
    expect(await rowsContaining(email)).toEqual([]);
    // Participation effacee, mais les reponses (donc les totaux) sont conservees, sans aucun lien avec une identite.
    expect(await prisma.externalPollParticipation.count({ where: { pollId: poll.poll.id } })).toBe(0);
    const kept = await prisma.externalPollAnswer.findMany({ where: { pollId: poll.poll.id } });
    expect(kept).toHaveLength(1);
    expect(await pollRepo.countRespondents(poll.poll.id, false)).toBe(2);
    const tally = await pollRepo.tally(poll.poll.id, false);
    expect(tally).toEqual([{ optionId: opt?.id, value: "OUI", count: 2 }]);
  });

  it("suppression en cascade : supprimer le groupe ne laisse aucun orphelin", async () => {
    const b = build();
    const { groupId, admin } = await seed();
    const event = await makeEvent(groupId, admin);
    const link = await b.service.createLink({ requestingUserId: admin, targetType: "EVENEMENT", targetId: event.id, now: NOW });
    if (!link.ok) throw new Error(link.message);
    const { token } = await invite(b, admin, "EVENEMENT", event.id, addr());
    await b.service.respond({ token, now: hours(1), event: { reponse: "VIENT" } });
    await prisma.event.delete({ where: { id: event.id } });
    expect(await prisma.externalEventResponse.count({ where: { eventId: event.id } })).toBe(0);
    await prisma.membership.deleteMany({ where: { groupId } });
    await prisma.moderationJournalEntry.deleteMany({ where: { groupId } });
    await prisma.notification.deleteMany({ where: { groupId } });
    await prisma.group.delete({ where: { id: groupId } });
    expect(await prisma.publicLink.count({ where: { groupId } })).toBe(0);
    expect(await prisma.externalInvitation.count({ where: { groupId } })).toBe(0);
  });
});

describe("gardes de la base pour les reponses des invites", () => {
  it("aucune ecriture apres la fin du sondage (horloge de la base), pas de reponse nominative sur un anonyme, option d'un autre sondage refusee", async () => {
    const b = build();
    const { groupId, admin } = await seed();
    const nominal = await makePoll(b.pollService, groupId, admin);
    const anon = await makePoll(b.pollService, groupId, admin, { anonyme: true });
    const other = await makePoll(b.pollService, groupId, admin);
    const ref = randomUUID();
    await expect(prisma.externalPollAnswer.create({ data: { pollId: anon.poll.id, personRef: ref, optionId: anon.options[0]?.id ?? "" } })).rejects.toThrow(/POLL_NOT_NOMINATIVE/);
    await expect(prisma.externalPollAnswer.create({ data: { pollId: nominal.poll.id, personRef: ref, optionId: other.options[0]?.id ?? "" } })).rejects.toThrow(/POLL_OPTION_MISMATCH/);
    await setPollWindow(nominal.poll.id, hours(-1), hours(-3));
    await expect(prisma.externalPollParticipation.create({ data: { pollId: nominal.poll.id, personRef: ref } })).rejects.toThrow(/POLL_CLOSED/);
    // Le type du sondage ne change plus des qu'un invite a repondu.
    const live = await makePoll(b.pollService, groupId, admin);
    await prisma.externalPollParticipation.create({ data: { pollId: live.poll.id, personRef: randomUUID() } });
    await expect(prisma.$executeRaw`UPDATE "polls" SET "anonyme" = NOT "anonyme", "resultatsApresReponse" = false WHERE "id" = ${live.poll.id}`).rejects.toThrow(/POLL_IMMUTABLE/);
  });
});

describe("demande d'adhesion depuis un lien public (base reelle)", () => {
  it("cree une demande en attente, idempotente, validable par un administrateur", async () => {
    const b = build();
    const { groupId, admin } = await seed();
    const announcement = await prisma.announcement.create({ data: { groupId, createdByUserId: admin, titre: "Annonce", texte: "Texte", publishAt: hours(-1), endsAt: days(3) } });
    const link = await b.service.createLink({ requestingUserId: admin, targetType: "ANNONCE", targetId: announcement.id, now: NOW });
    if (!link.ok) throw new Error(link.message);
    const user = await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, name: "Nouveau" } });
    const first = await b.service.joinFromPublicLink({ token: link.value.token, userId: user.id, now: hours(1) });
    expect(first).toMatchObject({ ok: true, value: { statut: "EN_ATTENTE" } });
    const again = await b.service.joinFromPublicLink({ token: link.value.token, userId: user.id, now: hours(2) });
    expect(again).toMatchObject({ ok: true, value: { statut: "EN_ATTENTE" } });
    expect(await prisma.membership.count({ where: { userId: user.id, groupId } })).toBe(1);
    const requests = await b.groupService.listMembershipRequests({ groupId, requestingUserId: admin, now: hours(2) });
    expect(requests.ok && requests.value.map((r) => r.userId)).toContain(user.id);
    const pending = await prisma.membership.findFirstOrThrow({ where: { userId: user.id, groupId } });
    expect(await b.groupService.validateMembership({ groupId, membershipId: pending.id, requestingUserId: admin, now: hours(3) })).toMatchObject({ ok: true });
    expect((await prisma.membership.findFirstOrThrow({ where: { userId: user.id, groupId } })).status).toBe("ACTIF");
  });
});

// =====================================================================================================================
// Iteration 2 : course reponse / effacement, personRef conserve, totaux anonymes, purge, alias, opposition, FK
// =====================================================================================================================
describe("DATA-A : course reelle entre les reponses et l'effacement", () => {
  it("des reponses envoyees en rafale pendant la suppression ne laissent JAMAIS de reponse orpheline", { timeout: 120_000 }, async () => {
    const b = build();
    const { groupId, admin } = await seed();
    for (let round = 0; round < 6; round++) {
      const event = await makeEvent(groupId, admin, { titre: `Course ${round}` });
      const { token, invitation } = await invite(b, admin, "EVENEMENT", event.id, addr());
      const burst = Array.from({ length: 12 }, (_, i) => b.service.respond({ token, now: hours(1 + i / 100), event: { reponse: i % 2 === 0 ? "VIENT" : "PEUT_ETRE", personnes: 1 + (i % 3) } }));
      const erase = b.service.eraseMyData({ token, now: hours(2) });
      // Aucune exception (5xx) : chaque reponse est soit enregistree, soit neutre.
      await Promise.all([...burst, erase]);
      const row = await prisma.externalInvitation.findUniqueOrThrow({ where: { id: invitation.id } });
      expect(row.deletedAt).not.toBeNull();
      expect(row.personRef).toBeNull();
      // Quel que soit l'ordre, apres l'effacement il ne reste AUCUNE reponse pour cet evenement (ni totaux : l'element n'est pas termine).
      expect(await prisma.externalEventResponse.count({ where: { eventId: event.id } })).toBe(0);
      expect(await prisma.externalErasedTotal.count({ where: { targetId: event.id } })).toBe(0);
    }
  });

  it("une reponse envoyee APRES l'effacement est neutre et n'ecrit rien", async () => {
    const b = build();
    const { groupId, admin } = await seed();
    const event = await makeEvent(groupId, admin);
    const { token } = await invite(b, admin, "EVENEMENT", event.id, addr());
    await b.service.eraseMyData({ token, now: hours(1) });
    expect(await b.service.respond({ token, now: hours(2), event: { reponse: "VIENT" } })).toMatchObject({ ok: false, error: "UNAVAILABLE" });
    expect(await prisma.externalEventResponse.count({ where: { eventId: event.id } })).toBe(0);
    // Meme en appelant le depot directement avec une reference sans invitation vivante : GONE, rien d'ecrit.
    expect(await externalRepo.upsertEventResponse({ eventId: event.id, personRef: randomUUID(), reponse: "VIENT", personnes: 1, now: hours(3) })).toBe("GONE");
    expect(await prisma.externalEventResponse.count({ where: { eventId: event.id } })).toBe(0);
  });

  it("le balayage purge les reponses dont la personne n'est referencee par aucune invitation vivante", async () => {
    const b = build();
    const { groupId, admin } = await seed();
    const event = await makeEvent(groupId, admin);
    const { token } = await invite(b, admin, "EVENEMENT", event.id, addr());
    await b.service.respond({ token, now: hours(1), event: { reponse: "VIENT" } });
    await prisma.externalEventResponse.create({ data: { eventId: event.id, personRef: randomUUID(), reponse: "VIENT", personnes: 4, respondedAt: NOW } });
    expect(await prisma.externalEventResponse.count({ where: { eventId: event.id } })).toBe(2);
    await externalRepo.purgeOrphanResponses();
    expect(await prisma.externalEventResponse.count({ where: { eventId: event.id } })).toBe(1);
  });
});

describe("DATA-B : revoquer puis reinviter (base reelle)", () => {
  it("meme adresse : la personRef est reprise (une seule reponse comptee) et l'effacement couvre l'ancienne ligne revoquee", async () => {
    const b = build();
    const { groupId, admin } = await seed();
    const event = await makeEvent(groupId, admin);
    const email = addr();
    const first = await invite(b, admin, "EVENEMENT", event.id, email);
    await b.service.respond({ token: first.token, now: hours(1), event: { reponse: "VIENT", personnes: 2 } });
    expect((await b.service.revokeInvitation({ requestingUserId: admin, invitationId: first.invitation.id, now: hours(2) })).ok).toBe(true);
    const second = await invite(b, admin, "EVENEMENT", event.id, email, hours(3));
    const rows = await prisma.externalInvitation.findMany({ where: { targetId: event.id } });
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((r) => r.personRef)).size).toBe(1);
    expect((await externalRepo.eventExternalTotals(event.id)).lignes).toEqual([{ kind: "VIENT", repondants: 1, personnes: 2 }]);
    expect(await b.service.eraseMyData({ token: second.token, now: hours(4) })).toEqual({ erased: true });
    const after = await prisma.externalInvitation.findMany({ where: { targetId: event.id } });
    expect(after.every((r) => r.deletedAt !== null && r.personRef === null && r.emailHash === null && r.emailCanonHash === null)).toBe(true);
  });
});

describe("DATA-C : totaux anonymes conserves apres l'effacement (base reelle)", () => {
  it("evenement : la ligne de reponse disparait, le total demeure sans aucun lien ; sondage : participantCount = repondants = resultats", async () => {
    const b = build();
    const { groupId, admin, member } = await seed();
    const event = await makeEvent(groupId, admin);
    const e1 = await invite(b, admin, "EVENEMENT", event.id, addr());
    await b.service.respond({ token: e1.token, now: hours(1), event: { reponse: "VIENT", personnes: 3 } });
    // Evenement termine il y a plus de 30 jours.
    const start = new Date(NOW.getTime() - 40 * 86_400_000);
    const finish = new Date(start.getTime() + 3 * 3_600_000);
    await prisma.$executeRaw`UPDATE "events" SET "startsAt" = (${start}::timestamptz AT TIME ZONE 'UTC'), "endsAt" = (${finish}::timestamptz AT TIME ZONE 'UTC') WHERE "id" = ${event.id}`;
    expect(await b.service.eraseIfDue({ invitationId: e1.invitation.id, now: NOW })).toEqual({ erased: true });
    expect(await prisma.externalEventResponse.count({ where: { eventId: event.id } })).toBe(0);
    expect((await externalRepo.eventExternalTotals(event.id)).lignes).toEqual([{ kind: "VIENT", repondants: 1, personnes: 3 }]);
    const dump = JSON.stringify(await prisma.externalErasedTotal.findMany({ where: { targetId: event.id } }));
    expect(dump).not.toMatch(/personRef|emailHash|invitation/);

    const poll = await makePoll(b.pollService, groupId, admin);
    const [opt] = poll.options;
    const p1 = await invite(b, admin, "SONDAGE", poll.poll.id, addr());
    await b.service.respond({ token: p1.token, now: hours(1), poll: [{ optionId: opt?.id ?? "" }] });
    await b.pollService.respond({ pollId: poll.poll.id, requestingUserId: member, reponses: [{ optionId: opt?.id ?? "" }], now: hours(1) });
    await setPollWindow(poll.poll.id, days(-31), days(-35));
    expect(await b.service.eraseIfDue({ invitationId: p1.invitation.id, now: NOW })).toEqual({ erased: true });
    const participants = (await pollRepo.countParticipants([poll.poll.id])).get(poll.poll.id);
    const respondents = await pollRepo.countRespondents(poll.poll.id, false);
    const results = await b.pollService.results({ pollId: poll.poll.id, requestingUserId: member, now: NOW });
    const detail = await b.pollService.get({ pollId: poll.poll.id, requestingUserId: member, now: NOW });
    expect([participants, respondents, results.ok && results.value.view?.respondents, detail.ok && detail.value.participantCount]).toEqual([2, 2, 2, 2]);
    const kept = await prisma.externalPollAnswer.findMany({ where: { pollId: poll.poll.id } });
    expect(kept).toHaveLength(1);
    const refs = await prisma.externalInvitation.findMany({ where: { targetId: poll.poll.id }, select: { personRef: true } });
    expect(refs.every((r) => r.personRef === null)).toBe(true);
  });
});

describe("DATA-E : aucun plafond silencieux dans les lectures", () => {
  it("600 reponses d'evenement : toutes sont lues quand on les demande", { timeout: 60_000 }, async () => {
    const { groupId, admin } = await seed();
    const event = await makeEvent(groupId, admin);
    const refs = Array.from({ length: 600 }, () => randomUUID());
    await prisma.externalEventResponse.createMany({ data: refs.map((personRef) => ({ eventId: event.id, personRef, reponse: "VIENT" as const, personnes: 1, respondedAt: NOW })) });
    expect(await externalRepo.listEventResponsesFor(event.id, refs)).toHaveLength(600);
    expect((await externalRepo.eventExternalTotals(event.id)).lignes).toEqual([{ kind: "VIENT", repondants: 600, personnes: 600 }]);
    expect(await externalRepo.listEventResponsesFor(event.id, [])).toEqual([]);
  });
});

describe("SEC-B / SEC-C (base reelle) : alias, opposition, verrou d'adresse canonique", () => {
  it("huit alias de la meme boite en parallele : 3 invitations au plus (plafond par destinataire), le reste ressemble a un succes", async () => {
    const b = build();
    const { groupId, admin } = await seed();
    const events = await Promise.all(Array.from({ length: 8 }, (_, i) => makeEvent(groupId, admin, { titre: `Alias ${i}` })));
    const local = randomUUID().slice(0, 10);
    const results = await Promise.all(events.map((ev, i) => b.service.invite({ requestingUserId: admin, targetType: "EVENEMENT", targetId: ev.id, email: `${local}+${i}@d${local}.example.test`, now: NOW })));
    expect(results.every((r) => r.ok)).toBe(true);
    const created = await prisma.externalInvitation.count({ where: { targetId: { in: events.map((e) => e.id) } } });
    expect(created).toBe(INVITATIONS_MAX_PER_RECIPIENT_PER_DAY);
  });

  it("l'opposition couvre TOUTES les lignes non effacees de l'adresse (revoquees comprises), pose l'empreinte canonique et efface adresse et jeton chiffres", async () => {
    const b = build();
    const { groupId, admin } = await seed();
    const e1 = await makeEvent(groupId, admin, { titre: "Un" });
    const e2 = await makeEvent(groupId, admin, { titre: "Deux" });
    const local = randomUUID().slice(0, 10);
    const a = await invite(b, admin, "EVENEMENT", e1.id, `${local}@d${local}.example.test`);
    await b.service.revokeInvitation({ requestingUserId: admin, invitationId: a.invitation.id, now: hours(1) });
    const second = await b.service.invite({ requestingUserId: admin, targetType: "EVENEMENT", targetId: e2.id, email: `${local}+promo@d${local}.example.test`, now: hours(2) });
    expect(second.ok).toBe(true);
    await b.service.optOut({ token: a.token, now: hours(3) });
    const rows = await prisma.externalInvitation.findMany({ where: { groupId } });
    for (const r of rows.filter((x) => x.deletedAt === null)) expect({ enc: r.emailEnc, token: r.tokenEnc, revoked: r.revokedAt !== null }).toEqual({ enc: null, token: null, revoked: true });
    expect(await prisma.emailOptOut.count({ where: { emailHash: { in: rows.map((r) => r.emailCanonHash ?? "x") } } })).toBe(1);
    // Une nouvelle invitation vers un alias est silencieusement ignoree.
    const e3 = await makeEvent(groupId, admin, { titre: "Trois" });
    const before = await prisma.externalInvitation.count({ where: { groupId } });
    expect((await b.service.invite({ requestingUserId: admin, targetType: "EVENEMENT", targetId: e3.id, email: `${local}+autre@d${local}.example.test`, now: hours(30) })).ok).toBe(true);
    expect(await prisma.externalInvitation.count({ where: { groupId } })).toBe(before);
  });
});

describe("DB-mineurs (base reelle)", () => {
  it("DB-a : l'index partiel des envois suit MAIL_MAX_ATTEMPTS", async () => {
    const rows = await prisma.$queryRaw<Array<{ indexdef: string }>>`SELECT indexdef FROM pg_indexes WHERE indexname = 'external_invitations_mail_pending_idx'`;
    expect(rows[0]?.indexdef).toContain(`"mailAttempts" < ${MAIL_MAX_ATTEMPTS}`);
  });

  it("DB-b : supprimer le compte de l'inviteur n'est pas bloque (inviteur inconnu : invitation revoquee) ; les invitations effacees depuis longtemps sont purgees", async () => {
    const b = build();
    const { groupId, admin } = await seed();
    const event = await makeEvent(groupId, admin);
    const inviter = (await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, name: "Inviteur", createdAt: new Date(Date.now() - 3 * 86_400_000) } })).id;
    await prisma.membership.create({ data: { userId: inviter, groupId, role: "ADMINISTRATEUR", status: "ACTIF" } });
    const { invitation, token } = await invite(b, inviter, "EVENEMENT", event.id, addr());
    // Un compte ne se supprime pas depuis l'application (les adhesions sont RESTRICT) ; on le fait ici en base pour verifier que
    // l'invitation, elle, ne bloque plus la suppression (FK SET NULL).
    await prisma.moderationJournalEntry.deleteMany({ where: { authorUserId: inviter } });
    await prisma.membership.deleteMany({ where: { userId: inviter } });
    await prisma.user.delete({ where: { id: inviter } });
    expect((await prisma.externalInvitation.findUniqueOrThrow({ where: { id: invitation.id } })).invitedByUserId).toBeNull();
    expect(await b.service.readInvitation({ token, now: hours(1) })).toMatchObject({ ok: false, error: "UNAVAILABLE" });
    await b.service.eraseMyData({ token, now: hours(2) });
    const longAgo = new Date(NOW.getTime() - 100 * 86_400_000);
    await prisma.$executeRaw`UPDATE "external_invitations" SET "deletedAt" = (${longAgo}::timestamptz AT TIME ZONE 'UTC') WHERE "id" = ${invitation.id}`;
    const purged = await externalRepo.purgeStale(NOW, 90 * 86_400_000);
    expect(purged.invitations).toBeGreaterThanOrEqual(1);
    expect(await prisma.externalInvitation.count({ where: { id: invitation.id } })).toBe(0);
  });

  it("DB-b : les liens publics desactives ou expires depuis longtemps, et ceux d'un element disparu, sont purges", async () => {
    const { groupId, admin } = await seed();
    const old = new Date(NOW.getTime() - 100 * 86_400_000);
    const mk = (over: Record<string, unknown>) => prisma.publicLink.create({ data: { groupId, targetType: "EVENEMENT", targetId: randomUUID(), tokenHash: hashToken(randomUUID(), KEYS.current), createdByUserId: admin, ...over } });
    const disabled = await mk({ disabledAt: old, targetId: (await makeEvent(groupId, admin)).id });
    const orphan = await mk({});
    const live = await mk({ targetId: (await makeEvent(groupId, admin)).id });
    await externalRepo.purgeStale(NOW, 90 * 86_400_000);
    expect(await prisma.publicLink.count({ where: { id: { in: [disabled.id, orphan.id] } } })).toBe(0);
    expect(await prisma.publicLink.count({ where: { id: live.id } })).toBe(1);
  });

  it("DB-d : apres l'effacement, chaque reponse nominative conservee porte un identifiant aleatoire DIFFERENT (un par ligne)", async () => {
    const b = build();
    const { groupId, admin } = await seed();
    const poll = await makePoll(b.pollService, groupId, admin, { multiple: true });
    const inv = await invite(b, admin, "SONDAGE", poll.poll.id, addr());
    await b.service.respond({ token: inv.token, now: hours(1), poll: poll.options.slice(0, 3).map((o) => ({ optionId: o.id })) });
    const before = await prisma.externalPollAnswer.findMany({ where: { pollId: poll.poll.id } });
    expect(new Set(before.map((r) => r.personRef)).size).toBe(1);
    await setPollWindow(poll.poll.id, days(-31), days(-35));
    expect(await b.service.eraseIfDue({ invitationId: inv.invitation.id, now: NOW })).toEqual({ erased: true });
    const kept = await prisma.externalPollAnswer.findMany({ where: { pollId: poll.poll.id } });
    expect(kept).toHaveLength(3);
    expect(new Set(kept.map((r) => r.personRef)).size).toBe(3);
    expect(kept.some((r) => before.some((x) => x.personRef === r.personRef))).toBe(false);
  });
});
