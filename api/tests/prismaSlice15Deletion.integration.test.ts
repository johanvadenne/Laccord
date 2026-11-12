import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import PgBoss from "pg-boss";
import { afterAll, describe, expect, it } from "vitest";
import { createAccountDeletionService, DELETION_DELAY_MS } from "../src/domain/accountDeletionService";
import { createSessionService } from "../src/domain/sessionService";
import { createPrismaAccountDeletionRepo, scrubText } from "../src/repositories/prismaAccountDeletionRepo";
import { createPrismaAuthRepo } from "../src/repositories/prismaAuthRepo";
import { createPrismaGroupRepo } from "../src/repositories/prismaGroupRepo";
import { createPrismaSessionRepo } from "../src/repositories/prismaSessionRepo";

/**
 * Anonymisation EN PLACE sur Postgres reel (laccord_test) : aucune PII residuelle dans AUCUNE table du schema public NI du schema pgboss,
 * contributions conservees sous « Ancien membre », secrets intacts, FK conservees, adresse reutilisable, concurrence suppression/connexion.
 */
const prisma = new PrismaClient();
afterAll(async () => {
  await prisma.$disconnect();
});

const sent: Array<{ to: string; text: string }> = [];
function build() {
  const authRepo = createPrismaAuthRepo(prisma);
  const sessionService = createSessionService({ repo: createPrismaSessionRepo(prisma), serverKey: "test-key-0123456789abcdef0123456789" });
  const repo = createPrismaAccountDeletionRepo(prisma);
  const service = createAccountDeletionService({ repo, authRepo, sessionService, mail: { send: async (m) => void sent.push({ to: m.to, text: m.text }) } });
  return { service, repo, sessionService, authRepo };
}

/** Parcourt TOUTES les colonnes textuelles / json / tableaux de texte des schemas public et pgboss. */
async function scanForNeedles(needles: string[]): Promise<string[]> {
  const cols = await prisma.$queryRaw<Array<{ table_schema: string; table_name: string; column_name: string }>>`
    SELECT table_schema, table_name, column_name FROM information_schema.columns
    WHERE table_schema IN ('public', 'pgboss') AND (data_type IN ('text', 'character varying', 'json', 'jsonb', 'ARRAY', 'USER-DEFINED'))
      AND table_name IN (SELECT table_name FROM information_schema.tables WHERE table_type = 'BASE TABLE')`;
  const hits: string[] = [];
  for (const c of cols) {
    for (const needle of needles) {
      const q = `SELECT count(*)::int AS n FROM "${c.table_schema}"."${c.table_name}" WHERE position(lower($1) in lower("${c.column_name}"::text)) > 0`;
      const rows = await prisma.$queryRawUnsafe<Array<{ n: number }>>(q, needle);
      if ((rows[0]?.n ?? 0) > 0) hits.push(`${c.table_schema}.${c.table_name}.${c.column_name} contient « ${needle} »`);
    }
  }
  return hits;
}

async function seed() {
  const tag = randomUUID().replace(/-/g, "").slice(0, 10);
  const fullName = `Zorglub${tag} Duvalmont`;
  const nick = `Zozo${tag}`;
  const email = `zorglub-${tag}@example.test`;
  const me = await prisma.user.create({ data: { email, name: fullName } });
  const admin = await prisma.user.create({ data: { email: `admin-${tag}@example.test`, name: `Admin ${tag}` } });
  const other = await prisma.user.create({ data: { email: `autre-${tag}@example.test`, name: `Autre ${tag}` } });
  const group = await prisma.group.create({ data: { name: `Groupe ${tag}` } });
  await prisma.membership.createMany({
    data: [
      { userId: me.id, groupId: group.id, role: "MEMBRE", status: "ACTIF", displayName: nick },
      { userId: admin.id, groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" },
      { userId: other.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" },
    ],
  });
  const project = await prisma.project.create({ data: { groupId: group.id, name: "P", createdByUserId: admin.id } });
  const sujet = await prisma.sujet.create({ data: { projectId: project.id, groupId: group.id, title: `Sujet ${tag}`, description: "d", authorUserId: admin.id } });
  const argument = await prisma.argument.create({ data: { sujetId: sujet.id, authorUserId: me.id, orientation: "POUR", text: `Mon argument ${tag}` } });
  await prisma.argumentReply.create({ data: { argumentId: argument.id, authorUserId: other.id, text: "Une reponse" } });
  // Secrets : participation au vote final + bulletin ; sondage anonyme ; sondage nominatif
  await prisma.voteFinalParticipation.create({ data: { sujetId: sujet.id, userId: me.id, envelope: `v1.deadbeef.AAAA${tag}.BBBB.CCCC` } });
  const anon = await prisma.poll.create({ data: { groupId: group.id, createdByUserId: admin.id, question: `Anonyme ${tag}`, format: "CHOIX", anonyme: true, endsAt: new Date(Date.now() + 1e9) } });
  await prisma.pollOption.create({ data: { pollId: anon.id, position: 0, label: "A" } });
  await prisma.pollParticipation.create({ data: { pollId: anon.id, userId: me.id, envelope: `p1.deadbeef.AAAA${tag}.BBBB.CCCC` } });
  const nominative = await prisma.poll.create({ data: { groupId: group.id, createdByUserId: admin.id, question: `Nominatif ${tag}`, format: "CHOIX", anonyme: false, endsAt: new Date(Date.now() + 1e9) } });
  const opt = await prisma.pollOption.create({ data: { pollId: nominative.id, position: 0, label: "Oui" } });
  await prisma.pollAnswer.create({ data: { pollId: nominative.id, userId: me.id, optionId: opt.id, value: "OUI" } });
  // Evenements : un a venir (supprime), un passe (conserve)
  const upcoming = await prisma.event.create({ data: { groupId: group.id, organizerUserId: admin.id, createdByUserId: admin.id, titre: `Futur ${tag}`, startsAt: new Date(Date.now() + 10 * 86_400_000) } });
  const past = await prisma.event.create({ data: { groupId: group.id, organizerUserId: admin.id, createdByUserId: admin.id, titre: `Passe ${tag}`, startsAt: new Date(Date.now() - 10 * 86_400_000) } });
  await prisma.eventResponse.createMany({ data: [{ eventId: upcoming.id, userId: me.id, reponse: "VIENT", respondedAt: new Date() }, { eventId: past.id, userId: me.id, reponse: "VIENT", respondedAt: new Date() }] });
  // Taches
  const tache = await prisma.tache.create({ data: { sujetId: sujet.id, titre: `Tache ${tag}`, createdByUserId: admin.id } });
  await prisma.tacheResponsable.create({ data: { tacheId: tache.id, userId: me.id } });
  await prisma.responsable.create({ data: { sujetId: sujet.id, userId: me.id, proposedByUserId: admin.id, statut: "ACCEPTE" } });
  // Donnees personnelles
  await prisma.session.create({ data: { userId: me.id, tokenHash: randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, ""), device: "Firefox sur Windows", createdAt: new Date(), lastSeenAt: new Date(), rotatedAt: new Date(), expiresAt: new Date(Date.now() + 1e9) } });
  await prisma.userPreference.create({ data: { userId: me.id, theme: "SOMBRE" } });
  await prisma.knownDevice.create({ data: { userId: me.id, fingerprintHash: "f".repeat(64), label: "Firefox sur Windows", firstSeenAt: new Date(), lastSeenAt: new Date() } });
  await prisma.emailChangeRequest.create({ data: { userId: me.id, newEmail: `nouvelle-${tag}@example.test`, codeHash: "0".repeat(64), expiresAt: new Date(Date.now() + 1e6) } });
  await prisma.dataExport.create({ data: { userId: me.id, status: "PRETE", requestedAt: new Date(), expiresAt: new Date(Date.now() + 1e9), tokenHash: "a".repeat(64), payload: JSON.stringify({ profil: { nom: fullName, adresseEmail: email } }), preparedAt: new Date() } });
  await prisma.notificationPreference.create({ data: { userId: me.id, canalEmail: "TOUTES" } });
  await prisma.groupNotificationPreference.create({ data: { userId: me.id, groupId: group.id, mode: "AUCUNE" } });
  await prisma.groupPin.create({ data: { userId: me.id, groupId: group.id, position: 0 } });
  await prisma.notification.create({ data: { userId: me.id, groupId: group.id, type: "ANNONCE_PUBLIEE", titre: `Pour ${fullName}`, lienUrl: "/x" } });
  await prisma.authRequest.create({ data: { email, codeHash: "1".repeat(64), linkTokenHash: randomUUID(), expiresAt: new Date(Date.now() + 1e6) } });
  // Copies du nom dans les donnees des AUTRES
  await prisma.notification.create({ data: { userId: other.id, groupId: group.id, type: "REPONSE_CONTRIBUTION", titre: `${nick} a répondu à votre contribution.`, lienUrl: "/y" } });
  await prisma.notification.create({ data: { userId: admin.id, groupId: group.id, type: "REPONSE_CONTRIBUTION", titre: `${fullName} a répondu.`, lienUrl: "/z" } });
  await prisma.moderationJournalEntry.create({ data: { groupId: group.id, type: "EVENEMENT_REPONSE_RETIREE", authorUserId: admin.id, resumeJson: { userId: me.id, nom: fullName, etat: "VIENT", note: `contact ${email}` } } });
  // Textes de moderation qui citent le nom (motif d'une sanction, commentaire d'un signalement ecrit par un autre membre)
  await prisma.sanction.create({ data: { groupId: group.id, userId: me.id, niveau: "AVERTISSEMENT", motif: `Avertissement à ${fullName} pour propos déplacés`, appliedByUserId: admin.id } });
  await prisma.signalement.create({ data: { contentType: "ARGUMENT", contentId: argument.id, groupId: group.id, reporterUserId: other.id, motif: "INSULTE", commentaire: `Le propos de ${fullName} est inadmissible (${nick})` } });
  // Changements d'adresse : une demande en cours et une ancienne demande remplacee (adresses de tiers)
  await prisma.emailChangeRequest.create({ data: { userId: me.id, newEmail: `ancienne-demande-${tag}@example.test`, codeHash: "2".repeat(64), expiresAt: new Date(Date.now() + 1e6), consumedAt: new Date() } });
  // Invitation exterieure non envoyee creee par la personne
  await prisma.externalInvitation.create({ data: { groupId: group.id, targetType: "EVENEMENT", targetId: upcoming.id, personRef: randomUUID(), emailEnc: "e1.deadbeef.secret", emailHash: "deadbeef." + "a".repeat(64), displayName: `Invite ${tag}`, tokenHash: "deadbeef." + randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, ""), tokenEnc: "e1.deadbeef.tok", invitedByUserId: me.id, expiresAt: new Date(Date.now() + 1e9) } });
  return { tag, fullName, nick, email, me, admin, other, group, sujet, argument, upcoming, past };
}

describe("anonymisation en place (Postgres)", () => {
  it("plus aucune trace de l'adresse ni du nom dans AUCUNE table (public et pgboss) ; contributions et secrets intacts", { timeout: 120_000 }, async () => {
    const boss = new PgBoss({ connectionString: process.env.DATABASE_URL! });
    boss.on("error", () => undefined);
    await boss.start();
    try {
      const s = await seed();
      // pg-boss : une tache d'e-mail vers l'adresse, une tache en echec dont la sortie cite l'adresse, une tache d'un tiers qui cite le nom
      await boss.send("send-notification-email", { to: s.email, subject: "x", text: "y" });
      await boss.send("send-notification-email", { to: `autre-${s.tag}@example.test`, subject: `${s.fullName} a commenté`, text: "t" });
      const failed = await boss.send("send-notification-email", { to: s.email, subject: "Votre code", text: "t" });
      await prisma.$executeRawUnsafe(`UPDATE pgboss.job SET output = $1::jsonb WHERE id = $2::uuid`, JSON.stringify({ message: `550 5.1.1 <${s.email}> rejected` }), failed);
      const archived = await boss.send("send-notification-email", { to: s.email, subject: "archive" });
      await prisma.$executeRawUnsafe(`INSERT INTO pgboss.archive (id, name, priority, data, state, retrylimit, retrycount, retrydelay, retrybackoff, startafter, startedon, singletonkey, singletonon, expirein, createdon, completedon, keepuntil, on_complete, output, archivedon) SELECT id, name, priority, data, state, retrylimit, retrycount, retrydelay, retrybackoff, startafter, startedon, singletonkey, singletonon, expirein, createdon, completedon, keepuntil, on_complete, output, now() FROM pgboss.job WHERE id = $1::uuid`, archived);

      // Anciennes taches (avant la correction : e-mails du compte empiles) : code de confirmation et adresse d'un tiers
      await boss.send("send-notification-email", { to: `nouvelle-${s.tag}@example.test`, subject: "Confirmez", text: "Saisissez ce code : zq-424242-zq", html: "<p>zq-424242-zq</p>" });
      await boss.send("send-notification-email", { to: `ancienne-demande-${s.tag}@example.test`, subject: "Confirmez", text: "Saisissez ce code : zq-515151-zq", html: "<p>zq-515151-zq</p>" });
      // Tache d'une personne etrangere aux groupes : jamais modifiee, meme si elle contient le meme texte
      const stranger = await boss.send("send-notification-email", { to: `etranger-${s.tag}@example.test`, subject: "Sujet sans rapport", text: "t" });
      const before = {
        ballots: 0,
        voteParticipation: await prisma.voteFinalParticipation.findMany({ where: { sujetId: s.sujet.id }, select: { envelope: true } }),
        pollParticipation: await prisma.pollParticipation.count(),
      };
      expect((await scanForNeedles([s.email, s.fullName, s.nick])).length).toBeGreaterThan(5); // le scan voit bien les traces avant

      const { service, authRepo } = build();
      const requestedAt = new Date(Date.now() - DELETION_DELAY_MS - 1000);
      expect((await service.request({ userId: s.me.id, sessionId: null, confirmation: "SUPPRIMER", now: requestedAt })).ok).toBe(true);
      expect(await service.execute({ userId: s.me.id, now: new Date() })).toBe(true);

      const hits = await scanForNeedles([s.email, s.fullName, s.nick, `Zorglub${s.tag}`, `zorglub-${s.tag}`, `nouvelle-${s.tag}`, `Invite ${s.tag}`, `nouvelle-${s.tag}`, `ancienne-demande-${s.tag}`, "zq-424242-zq", "zq-515151-zq"]);
      expect(hits).toEqual([]);

      // la tache d'une personne etrangere aux groupes n'a pas ete touchee
      const untouched = await prisma.$queryRawUnsafe<Array<{ data: { subject: string } }>>("SELECT data FROM pgboss.job WHERE id = $1::uuid", stranger);
      expect(untouched[0]?.data.subject).toBe("Sujet sans rapport");
      // textes de moderation : nom remplace, reste du texte conserve
      const sanction = await prisma.sanction.findFirstOrThrow({ where: { userId: s.me.id } });
      expect(sanction.motif).toBe("Avertissement à Ancien membre pour propos déplacés");
      const report = await prisma.signalement.findFirstOrThrow({ where: { groupId: s.group.id } });
      expect(report.commentaire).toBe("Le propos de Ancien membre est inadmissible (Ancien membre)");
      // la ligne reste (FK RESTRICT conservees), anonymisee
      const user = await prisma.user.findUniqueOrThrow({ where: { id: s.me.id } });
      expect(user.name).toBe("Ancien membre");
      expect(user.email).toMatch(/^supprime-[0-9a-f]{32}@compte-supprime\.invalid$/);
      expect(user.email).not.toContain(s.tag);
      expect(user.deletedAt).not.toBeNull();
      // contributions conservees, sous le compte anonymise
      const arg = await prisma.argument.findUniqueOrThrow({ where: { id: s.argument.id } });
      expect(arg.authorUserId).toBe(s.me.id);
      expect(arg.text).toBe(`Mon argument ${s.tag}`);
      // sondage nominatif conserve (rattache a un compte anonyme) ; participation anonyme intacte
      expect(await prisma.pollAnswer.count({ where: { userId: s.me.id } })).toBe(1);
      // secrets intacts : bulletins, enveloppes, participations
      expect(await prisma.voteFinalBallot.count({ where: { sujetId: s.sujet.id } })).toBe(before.ballots);
      expect((await prisma.voteFinalParticipation.findMany({ where: { sujetId: s.sujet.id }, select: { envelope: true } }))).toEqual(before.voteParticipation);
      expect(await prisma.pollParticipation.count()).toBe(before.pollParticipation);
      // inscriptions : a venir supprimee, passee conservee
      // la reponse a venir est retiree par la liberation des places (avec promotion : voir prismaSlice15Waitlist), pas par l'anonymisation seule
      expect(await prisma.eventResponse.count({ where: { userId: s.me.id, eventId: s.upcoming.id } })).toBe(1);
      expect(await prisma.eventResponse.count({ where: { userId: s.me.id, eventId: s.past.id } })).toBe(1);
      // responsabilites retirees ; adhesion « partie » sans nom de groupe
      expect(await prisma.tacheResponsable.count({ where: { userId: s.me.id } })).toBe(0);
      expect(await prisma.responsable.count({ where: { userId: s.me.id } })).toBe(0);
      const membership = await prisma.membership.findFirstOrThrow({ where: { userId: s.me.id, groupId: s.group.id } });
      expect(membership).toMatchObject({ status: "PARTI", displayName: null, role: "MEMBRE" });
      // tables personnelles videes
      for (const n of [
        await prisma.session.count({ where: { userId: s.me.id } }),
        await prisma.userPreference.count({ where: { userId: s.me.id } }),
        await prisma.knownDevice.count({ where: { userId: s.me.id } }),
        await prisma.emailChangeRequest.count({ where: { userId: s.me.id } }),
        await prisma.dataExport.count({ where: { userId: s.me.id } }),
        await prisma.notificationPreference.count({ where: { userId: s.me.id } }),
        await prisma.groupPin.count({ where: { userId: s.me.id } }),
        await prisma.notification.count({ where: { userId: s.me.id } }),
        await prisma.authRequest.count({ where: { email: s.email } }),
      ]) expect(n).toBe(0);
      // notifications des autres : texte conserve, nom remplace ; journal : historique conserve, nom efface
      const note = await prisma.notification.findFirstOrThrow({ where: { userId: s.other.id, lienUrl: "/y" } });
      expect(note.titre).toBe("Ancien membre a répondu à votre contribution.");
      const journal = await prisma.moderationJournalEntry.findFirstOrThrow({ where: { groupId: s.group.id, type: "EVENEMENT_REPONSE_RETIREE" } });
      expect(JSON.stringify(journal.resumeJson)).toContain("Ancien membre");
      expect(JSON.stringify(journal.resumeJson)).toContain(s.me.id);
      // l'adresse est reutilisable
      expect(await authRepo.findUserByEmail(s.email)).toBeNull();
      const reuse = await prisma.user.create({ data: { email: s.email, name: "Nouvelle personne" } });
      expect(reuse.id).not.toBe(s.me.id);
      // idempotence : second passage sans effet
      expect(await service.execute({ userId: s.me.id, now: new Date() })).toBe(false);
    } finally {
      await boss.stop({ graceful: false, timeout: 2000 });
    }
  });

  it("annulation et execution simultanees : un seul gagnant, jamais d'etat melange", { timeout: 60_000 }, async () => {
    const { service } = build();
    const tag = randomUUID().slice(0, 8);
    const u = await prisma.user.create({ data: { email: `race-${tag}@example.test`, name: `Race ${tag}` } });
    const old = new Date(Date.now() - DELETION_DELAY_MS - 5000);
    await service.request({ userId: u.id, sessionId: null, confirmation: "SUPPRIMER", now: old });
    const results = await Promise.all([service.cancel({ userId: u.id, now: new Date() }), service.execute({ userId: u.id, now: new Date() })]);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    const cancelled = results[0].ok;
    const deleted = results[1];
    expect(cancelled !== deleted).toBe(true);
    if (deleted) expect(row.deletedAt).not.toBeNull();
    else {
      expect(row.deletedAt).toBeNull();
      expect(row.deletionRequestedAt).toBeNull();
      expect(row.email).toBe(`race-${tag}@example.test`);
    }
  });

  it("le dernier administrateur qui supprime son compte (course) laisse le groupe avec un administrateur", { timeout: 60_000 }, async () => {
    const { repo } = build();
    const tag = randomUUID().slice(0, 8);
    const a = await prisma.user.create({ data: { email: `a-${tag}@example.test`, name: `A ${tag}`, deletionRequestedAt: new Date(Date.now() - DELETION_DELAY_MS - 5000) } });
    const b = await prisma.user.create({ data: { email: `b-${tag}@example.test`, name: `B ${tag}` } });
    const c = await prisma.user.create({ data: { email: `c-${tag}@example.test`, name: `C ${tag}` } });
    const g = await prisma.group.create({ data: { name: `G ${tag}` } });
    await prisma.membership.create({ data: { userId: a.id, groupId: g.id, role: "ADMINISTRATEUR", status: "ACTIF", createdAt: new Date("2026-01-01") } });
    await prisma.membership.create({ data: { userId: b.id, groupId: g.id, role: "MEMBRE", status: "ACTIF", createdAt: new Date("2026-02-01") } });
    await prisma.membership.create({ data: { userId: c.id, groupId: g.id, role: "MEMBRE", status: "ACTIF", createdAt: new Date("2026-03-01") } });
    expect(await repo.anonymize({ userId: a.id, cutoff: new Date(), now: new Date() })).toBe(true);
    const admins = await prisma.membership.findMany({ where: { groupId: g.id, role: "ADMINISTRATEUR", status: "ACTIF" } });
    expect(admins.map((m) => m.userId)).toEqual([b.id]);
    expect(await prisma.moderationJournalEntry.count({ where: { groupId: g.id, type: "ADMINISTRATEUR_DESIGNE_AUTO" } })).toBe(1);
  });
});

describe("depart du 2e administrateur en parallele de l'anonymisation du 1er", () => {
  it("le groupe garde toujours au moins un administrateur actif (10 essais)", { timeout: 120_000 }, async () => {
    const { repo } = build();
    const groupRepo = createPrismaGroupRepo(prisma);
    for (let i = 0; i < 10; i += 1) {
      const tag = randomUUID().slice(0, 8);
      const a = await prisma.user.create({ data: { email: `ra-${tag}@example.test`, name: `RA ${tag}`, deletionRequestedAt: new Date(Date.now() - DELETION_DELAY_MS - 5000) } });
      const b = await prisma.user.create({ data: { email: `rb-${tag}@example.test`, name: `RB ${tag}` } });
      const c = await prisma.user.create({ data: { email: `rc-${tag}@example.test`, name: `RC ${tag}` } });
      const g = await prisma.group.create({ data: { name: `RG ${tag}` } });
      await prisma.membership.create({ data: { userId: a.id, groupId: g.id, role: "ADMINISTRATEUR", status: "ACTIF", createdAt: new Date("2026-01-01") } });
      const mb = await prisma.membership.create({ data: { userId: b.id, groupId: g.id, role: "ADMINISTRATEUR", status: "ACTIF", createdAt: new Date("2026-01-02") } });
      await prisma.membership.create({ data: { userId: c.id, groupId: g.id, role: "MEMBRE", status: "ACTIF", createdAt: new Date("2026-02-01") } });
      await Promise.all([repo.anonymize({ userId: a.id, cutoff: new Date(), now: new Date() }), groupRepo.leaveMembershipUnlessLastAdmin(mb.id)]);
      const admins = await prisma.membership.count({ where: { groupId: g.id, role: "ADMINISTRATEUR", status: "ACTIF" } });
      expect(admins, `essai ${i}`).toBeGreaterThanOrEqual(1);
    }
  });
});

describe("scrubText", () => {
  it("l'adresse n'est remplacee qu'en mot entier : n@x.fr ne touche pas ann@x.fr", () => {
    expect(scrubText("ecrire a ann@x.fr ou n@x.fr, merci", [], "n@x.fr")).toBe("ecrire a ann@x.fr ou adresse supprimée, merci");
    expect(scrubText("N@X.FR.", [], "n@x.fr")).toBe("adresse supprimée.");
  });
  it("remplace le nom en mot entier et l'adresse, jamais une sous-chaine d'un autre mot", () => {
    expect(scrubText("Al et Alice ; al.", ["Al"], "x@y.test")).toBe("Ancien membre et Alice ; Ancien membre.");
    expect(scrubText("ecrire a X@Y.test merci", [], "x@y.test")).toBe("ecrire a adresse supprimée merci");
    expect(scrubText("Zoé (Zoé) Zoéline", ["Zoé"], "z@z.test")).toBe("Ancien membre (Ancien membre) Zoéline");
  });
});
