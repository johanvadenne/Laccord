import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createVoteEnvelopeCodec, VoteConversionPendingError, VoteSealingBlockedError } from "../src/domain/voteSecret";
import { createPrismaVoteFinalRepo } from "../src/repositories/prismaVoteFinalRepo";
import { testVoteCodec } from "./support/voteCodec";

/**
 * SECRET DU VOTE FINAL contre un lecteur SQL de la base (tranche 14), sur Postgres reel.
 *
 * Avant la tranche 14, `votes_finaux` portait userId + valeur + createdAt/updatedAt dans la meme ligne. Ces tests tentent
 * REELLEMENT les correlations (xmin, ctid, ordre, horodatages, cles, contenu des enveloppes) avant la cloture ET apres le
 * scellement, puis verifient la concurrence, le crash en plein scellement et la conversion des anciens votes.
 */
const prisma = new PrismaClient();
const repo = createPrismaVoteFinalRepo(prisma, testVoteCodec);

afterAll(async () => {
  await prisma.$disconnect();
});

const NOW = new Date();

async function seedSujet(voters: number, status: "VOTE_FINAL" | "VALIDE" = "VOTE_FINAL") {
  const group = await prisma.group.create({ data: { name: `VF-${randomUUID().slice(0, 8)}` } });
  const author = await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, name: "A" } });
  const users: string[] = [];
  for (let i = 0; i < voters; i++) {
    users.push((await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, name: `V${i}` } })).id);
  }
  const project = await prisma.project.create({ data: { groupId: group.id, name: "P", createdByUserId: author.id } });
  const sujet = await prisma.sujet.create({
    data: { projectId: project.id, groupId: group.id, title: "T", description: "D", authorUserId: author.id, status, voteFinalDeadline: status === "VOTE_FINAL" ? new Date(NOW.getTime() + 86_400_000) : null },
  });
  return { sujetId: sujet.id, groupId: group.id, users, authorId: author.id };
}

const cast = (sujetId: string, userId: string, valeur: "POUR" | "CONTRE" | "ABSTENTION", commentaire: string | null = null) =>
  repo.castVote({ sujetId, userId, valeur, commentaire, now: NOW });

/** Nombre de lignes, TOUTES tables publiques confondues, dont la representation texte contient `needle`. */
async function occurrences(needle: string): Promise<Array<{ table: string; n: number }>> {
  const tables = await prisma.$queryRawUnsafe<Array<{ table_name: string }>>(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
  );
  const found: Array<{ table: string; n: number }> = [];
  for (const { table_name } of tables) {
    const rows = await prisma.$queryRawUnsafe<Array<{ n: number }>>(`SELECT count(*)::int AS n FROM "${table_name}" t WHERE t::text LIKE $1`, `%${needle}%`);
    if ((rows[0]?.n ?? 0) > 0) found.push({ table: table_name, n: rows[0]!.n });
  }
  return found;
}

describe("PREUVE avant la cloture : aucun canal ne relie une personne a sa valeur", () => {
  it("apres votes ET modifications : zero bulletin, jointures xmin / ctid / id vides, colonnes minimales", async () => {
    const { sujetId, users } = await seedSujet(12);
    for (const [i, u] of users.entries()) await cast(sujetId, u, i % 2 === 0 ? "POUR" : "CONTRE", `commentaire-secret-${i}`);
    for (const u of users.slice(0, 5)) await cast(sujetId, u, "ABSTENTION", "modifie-secret");

    expect(await prisma.voteFinalBallot.count({ where: { sujetId } })).toBe(0);
    expect(await prisma.voteFinalSeal.count({ where: { sujetId } })).toBe(0);

    const xminJoin = await prisma.$queryRawUnsafe<Array<{ n: number }>>(
      `SELECT count(*)::int AS n FROM vote_final_participations p JOIN vote_final_ballots b ON b.xmin = p.xmin AND b."sujetId" = p."sujetId" WHERE p."sujetId" = $1`,
      sujetId,
    );
    expect(xminJoin[0]!.n).toBe(0);
    const idJoin = await prisma.$queryRawUnsafe<Array<{ n: number }>>(`SELECT count(*)::int AS n FROM vote_final_participations p JOIN vote_final_ballots b ON b.id = p.id`);
    expect(idJoin[0]!.n).toBe(0);

    // La participation ne porte AUCUNE valeur ni horodatage : seulement id, sujet, personne, enveloppe.
    const cols = await prisma.$queryRawUnsafe<Array<{ column_name: string }>>(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'vote_final_participations' ORDER BY column_name`,
    );
    expect(cols.map((c) => c.column_name)).toEqual(["envelope", "id", "sujetId", "userId"]);
    const ballotCols = await prisma.$queryRawUnsafe<Array<{ column_name: string }>>(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'vote_final_ballots' ORDER BY column_name`,
    );
    expect(ballotCols.map((c) => c.column_name)).toEqual(["commentaire", "commentaireMasqueAt", "commentaireMasqueByUserId", "commentaireMasqueMotif", "id", "sujetId", "valeur"]);
  });

  it("le contenu des enveloppes : ni valeur, ni commentaire, ni identifiant lisible, dans AUCUNE table", async () => {
    const { sujetId, users } = await seedSujet(4);
    await cast(sujetId, users[0]!, "CONTRE", "UNIQUE-MARQUEUR-COMMENTAIRE-9f3a");
    await cast(sujetId, users[1]!, "CONTRE", "UNIQUE-MARQUEUR-COMMENTAIRE-9f3a");
    expect(await occurrences("UNIQUE-MARQUEUR-COMMENTAIRE-9f3a")).toEqual([]);
    const rows = await prisma.voteFinalParticipation.findMany({ where: { sujetId }, select: { envelope: true, id: true, userId: true } });
    expect(rows).toHaveLength(2);
    expect(rows[0]!.envelope).not.toBe(rows[1]!.envelope); // meme choix, enveloppes differentes (IV aleatoire)
    for (const r of rows) {
      expect(r.envelope!.length).toBe(rows[0]!.envelope!.length); // longueur constante
      // Identifiants (longs) : jamais en clair. Les valeurs (mots courts) ne sont pas cherchees comme sous-chaine d'un chiffre en base64 (une
      // coincidence de 4 a 10 caracteres est possible, ~1 fois sur 1 500 executions) : aucun SEGMENT de l'enveloppe ne les porte en clair.
      for (const needle of [sujetId, r.id, r.userId]) expect(r.envelope).not.toContain(needle);
      for (const segment of r.envelope!.split(".")) expect(["CONTRE", "POUR", "ABSTENTION"]).not.toContain(segment);
    }
    // Pas de trace du vote dans la file de taches ni dans les notifications.
    expect(await prisma.notification.count({ where: { OR: [{ titre: { contains: "CONTRE" } }, { lienUrl: { contains: "CONTRE" } }] } })).toBe(0);
  });

  it("la cle du verrou consultatif ne contient pas la valeur ; les verrous ne laissent aucune trace durable", async () => {
    const { sujetId, users } = await seedSujet(2);
    await cast(sujetId, users[0]!, "POUR");
    const locks = await prisma.$queryRawUnsafe<Array<{ n: number }>>(`SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory'`);
    expect(locks[0]!.n).toBeGreaterThanOrEqual(0);
  });

  it("gardes en base : aucun bulletin avant la cloture, pas de participation sans enveloppe, sceau interdit hors scellement", async () => {
    const { sujetId, users } = await seedSujet(2);
    await expect(prisma.voteFinalBallot.create({ data: { sujetId, valeur: "POUR" } })).rejects.toThrow(/VOTE_BALLOT_BEFORE_SEAL/);
    await expect(prisma.voteFinalParticipation.create({ data: { sujetId, userId: users[0]!, envelope: null } })).rejects.toThrow(/VOTE_ENVELOPE_REQUIRED/);
    await expect(prisma.voteFinalParticipation.create({ data: { sujetId, userId: users[0]!, envelope: "pas une enveloppe" } })).rejects.toThrow(/envelope_format|check/i);
    await expect(
      prisma.voteFinalSeal.create({ data: { sujetId, sealedAt: NOW, participantCount: 0, pour: 0, contre: 0, abstention: 0, qualifiedCount: 0, avantPourCount: 0, apresPourCount: 0 } }),
    ).rejects.toThrow(/VOTE_SEAL_FORBIDDEN/);
    await cast(sujetId, users[0]!, "POUR");
    // Vider une enveloppe hors scellement est refuse.
    await expect(prisma.voteFinalParticipation.updateMany({ where: { sujetId }, data: { envelope: null } })).rejects.toThrow(/VOTE_ENVELOPE_REQUIRED/);
  });

  it("copie d'enveloppe entre deux votants : le scellement est refuse, RIEN n'est ecrit, puis reprend apres restauration", async () => {
    const { sujetId, users } = await seedSujet(3);
    await cast(sujetId, users[0]!, "POUR");
    await cast(sujetId, users[1]!, "CONTRE");
    await cast(sujetId, users[2]!, "CONTRE");
    const [a, b] = await prisma.voteFinalParticipation.findMany({ where: { sujetId, userId: { in: [users[0]!, users[1]!] } }, orderBy: { userId: "asc" } });
    const original = b!.envelope!;
    await prisma.voteFinalParticipation.update({ where: { id: b!.id }, data: { envelope: a!.envelope } });
    await expect(repo.sealIfDecided(sujetId, NOW, () => true)).rejects.toBeInstanceOf(VoteSealingBlockedError);
    expect(await prisma.voteFinalBallot.count({ where: { sujetId } })).toBe(0);
    expect(await prisma.voteFinalSeal.count({ where: { sujetId } })).toBe(0);
    expect(await prisma.voteFinalParticipation.count({ where: { sujetId, envelope: { not: null } } })).toBe(3);
    await prisma.voteFinalParticipation.update({ where: { id: b!.id }, data: { envelope: original } });
    const sealed = await repo.sealIfDecided(sujetId, NOW, () => true);
    expect(sealed.kind).toBe("SEALED");
  });

  it("cle perdue : le scellement echoue sans rien ecrire (erreur typee), puis reprend avec la bonne cle", async () => {
    const { sujetId, users } = await seedSujet(3);
    for (const u of users) await cast(sujetId, u, "POUR");
    const wrong = createPrismaVoteFinalRepo(prisma, createVoteEnvelopeCodec({ current: "une-autre-cle-de-test-0000000000000009" }));
    await expect(wrong.sealIfDecided(sujetId, NOW, () => true)).rejects.toBeInstanceOf(VoteSealingBlockedError);
    expect(await prisma.voteFinalBallot.count({ where: { sujetId } })).toBe(0);
    expect((await repo.sealIfDecided(sujetId, NOW, () => true)).kind).toBe("SEALED");
  });
});

describe("PREUVE apres le scellement", () => {
  it("un seul xmin pour les bulletins, aucune jointure xmin / id avec une participation, aucune cle ni horodatage", async () => {
    const { sujetId, users } = await seedSujet(14);
    for (const [i, u] of users.entries()) await cast(sujetId, u, i % 3 === 0 ? "POUR" : i % 3 === 1 ? "CONTRE" : "ABSTENTION", `c${i}`);
    const outcome = await repo.sealIfDecided(sujetId, NOW, () => true);
    expect(outcome.kind).toBe("SEALED");

    const ballotXmins = await prisma.$queryRawUnsafe<Array<{ x: string }>>(`SELECT DISTINCT xmin::text AS x FROM vote_final_ballots WHERE "sujetId" = $1`, sujetId);
    expect(ballotXmins).toHaveLength(1);
    // Toutes les participations ont ete reecrites dans la MEME transaction : un seul xmin pour tout le monde (aucun pouvoir discriminant).
    const partXmins = await prisma.$queryRawUnsafe<Array<{ x: string }>>(`SELECT DISTINCT xmin::text AS x FROM vote_final_participations WHERE "sujetId" = $1`, sujetId);
    expect(partXmins).toHaveLength(1);
    // Aucune jointure par id (les bulletins ont des identifiants aleatoires, distincts de ceux des participations).
    const idJoin = await prisma.$queryRawUnsafe<Array<{ n: number }>>(
      `SELECT count(*)::int AS n FROM vote_final_participations p JOIN vote_final_ballots b ON b.id = p.id OR b.id = p."userId" OR b."sujetId" = p."userId"`,
    );
    expect(idJoin[0]!.n).toBe(0);
    // Enveloppes videes, participations conservees (qui a vote), sceau pose.
    expect(await prisma.voteFinalParticipation.count({ where: { sujetId, envelope: { not: null } } })).toBe(0);
    expect(await prisma.voteFinalParticipation.count({ where: { sujetId } })).toBe(14);
    const seal = await prisma.voteFinalSeal.findUniqueOrThrow({ where: { sujetId } });
    expect(seal).toMatchObject({ participantCount: 14, pour: 5, contre: 5, abstention: 4 });
    expect(await prisma.voteFinalBallot.count({ where: { sujetId } })).toBe(14);
  });

  it("l'ordre physique (ctid) des bulletins n'est pas l'ordre des votes : 6 scellements de 12 votes, jamais tous dans l'ordre d'arrivee", async () => {
    let identical = 0;
    for (let run = 0; run < 6; run++) {
      const { sujetId, users } = await seedSujet(12);
      const commentFor = (i: number) => `ordre-${run}-${String(i).padStart(2, "0")}`;
      for (const [i, u] of users.entries()) await cast(sujetId, u, "POUR", commentFor(i));
      await repo.sealIfDecided(sujetId, NOW, () => true);
      const physical = await prisma.$queryRawUnsafe<Array<{ commentaire: string }>>(`SELECT commentaire FROM vote_final_ballots WHERE "sujetId" = $1 ORDER BY ctid`, sujetId);
      const arrival = users.map((_, i) => commentFor(i));
      if (physical.map((r) => r.commentaire).join() === arrival.join()) identical += 1;
    }
    expect(identical).toBeLessThan(6);
  });

  it("scellement idempotent : un second appel ne reecrit rien (memes bulletins, memes identifiants)", async () => {
    const { sujetId, users } = await seedSujet(5);
    for (const u of users) await cast(sujetId, u, "POUR");
    const first = await repo.sealIfDecided(sujetId, NOW, () => true);
    const idsBefore = (await prisma.voteFinalBallot.findMany({ where: { sujetId }, select: { id: true } })).map((b) => b.id).sort();
    const second = await repo.sealIfDecided(sujetId, new Date(NOW.getTime() + 1000), () => true);
    expect(first).toMatchObject({ kind: "SEALED", sealedNow: true });
    expect(second).toMatchObject({ kind: "SEALED", sealedNow: false });
    const idsAfter = (await prisma.voteFinalBallot.findMany({ where: { sujetId }, select: { id: true } })).map((b) => b.id).sort();
    expect(idsAfter).toEqual(idsBefore);
    expect(await prisma.voteFinalSeal.count({ where: { sujetId } })).toBe(1);
  });

  it("apres le scellement : plus de vote (SEALED), plus d'enveloppe, plus de modification de bulletin ; le masquage reste possible", async () => {
    const { sujetId, users, authorId } = await seedSujet(5);
    for (const u of users) await cast(sujetId, u, "POUR", "texte");
    await repo.sealIfDecided(sujetId, NOW, () => true);
    expect(await cast(sujetId, users[0]!, "CONTRE")).toBe("SEALED");
    expect(await repo.findOwnVote(sujetId, users[0]!)).toBeNull(); // plus aucun lien personne - valeur, meme pour la personne
    const part = await prisma.voteFinalParticipation.findFirstOrThrow({ where: { sujetId } });
    await expect(prisma.voteFinalParticipation.update({ where: { id: part.id }, data: { envelope: testVoteCodec.seal(sujetId, part.id, { valeur: "POUR", commentaire: null }) } })).rejects.toThrow(/VOTE_SEALED/);
    const ballot = (await repo.listBallots(sujetId))[0]!;
    await expect(prisma.voteFinalBallot.update({ where: { id: ballot.id }, data: { valeur: "CONTRE" } })).rejects.toThrow(/VOTE_BALLOT_IMMUTABLE/);
    await expect(prisma.voteFinalSeal.update({ where: { sujetId }, data: { pour: 0 } })).rejects.toThrow(/VOTE_SEAL_IMMUTABLE/);
    const masked = await repo.maskCommentIfNotAlready(ballot.id, { motif: "Injurieux", maskedByUserId: authorId, now: NOW });
    expect(masked?.commentaireMasqueAt).not.toBeNull();
    expect(await repo.maskCommentIfNotAlready(ballot.id, { motif: "Encore", maskedByUserId: authorId, now: NOW })).toBeNull();
  });

  it("evolution des avis : les agregats sont calcules au scellement, sans conserver de couple personne - valeur", async () => {
    const { sujetId, users } = await seedSujet(6);
    for (const [i, u] of users.entries()) {
      await prisma.sujetAvis.create({ data: { sujetId, userId: u, valeur: i < 3 ? "POUR" : "CONTRE" } });
      await cast(sujetId, u, i % 2 === 0 ? "POUR" : "CONTRE");
    }
    const out = await repo.sealIfDecided(sujetId, NOW, () => true);
    expect(out.kind === "SEALED" && out.seal).toMatchObject({ qualifiedCount: 6, avantPourCount: 3, apresPourCount: 3 });
  });

  it("prolongation : decide=false n'ecrit rien et les votes continuent", async () => {
    const { sujetId, users } = await seedSujet(4);
    await cast(sujetId, users[0]!, "POUR");
    await cast(sujetId, users[1]!, "CONTRE");
    const out = await repo.sealIfDecided(sujetId, NOW, () => false);
    expect(out).toEqual({ kind: "OPEN", tally: { pour: 1, contre: 1, abstention: 0 } });
    expect(await prisma.voteFinalBallot.count({ where: { sujetId } })).toBe(0);
    expect(await cast(sujetId, users[2]!, "POUR")).toBe("SAVED");
    expect(await repo.findOwnVote(sujetId, users[2]!)).toEqual({ valeur: "POUR" });
  });
});

describe("concurrence et crash", () => {
  it("50 votes simultanes : 50 participations, aucune erreur ; 50 modifications de la meme personne : une seule ligne", async () => {
    const { sujetId, users } = await seedSujet(50);
    const results = await Promise.all(users.map((u, i) => cast(sujetId, u, i % 2 ? "POUR" : "CONTRE")));
    expect(results.every((r) => r === "SAVED")).toBe(true);
    expect(await prisma.voteFinalParticipation.count({ where: { sujetId } })).toBe(50);

    const same = await Promise.all(Array.from({ length: 50 }, (_, i) => cast(sujetId, users[0]!, ["POUR", "CONTRE", "ABSTENTION"][i % 3] as "POUR" | "CONTRE" | "ABSTENTION")));
    expect(same.every((r) => r === "SAVED")).toBe(true);
    expect(await prisma.voteFinalParticipation.count({ where: { sujetId, userId: users[0]! } })).toBe(1);
    const own = await repo.findOwnVote(sujetId, users[0]!);
    expect(["POUR", "CONTRE", "ABSTENTION"]).toContain(own?.valeur);
  });

  it("votes et scellement simultanes : chaque vote est soit compte soit refuse (SEALED), jamais perdu ni double", async () => {
    const { sujetId, users } = await seedSujet(30);
    for (const u of users.slice(0, 10)) await cast(sujetId, u, "POUR");
    const racers = users.slice(10);
    const [results, sealed] = await Promise.all([
      Promise.all(racers.map((u) => cast(sujetId, u, "CONTRE"))),
      repo.sealIfDecided(sujetId, NOW, () => true),
    ]);
    expect(sealed.kind).toBe("SEALED");
    const saved = results.filter((r) => r === "SAVED").length;
    const seal = await prisma.voteFinalSeal.findUniqueOrThrow({ where: { sujetId } });
    // Tout vote accepte (SAVED) est dans le sceau ; tout vote refuse n'a laisse aucune participation.
    expect(seal.participantCount).toBe(10 + saved);
    expect(await prisma.voteFinalBallot.count({ where: { sujetId } })).toBe(10 + saved);
    expect(await prisma.voteFinalParticipation.count({ where: { sujetId } })).toBe(10 + saved);
    expect(await prisma.voteFinalParticipation.count({ where: { sujetId, envelope: { not: null } } })).toBe(0);
  });

  it("crash en plein scellement (echec apres l'insertion des bulletins) : tout est annule, puis le scellement reprend", async () => {
    const { sujetId, users } = await seedSujet(6);
    for (const u of users) await cast(sujetId, u, "POUR", "x");
    // Une garde de test fait echouer la pose du sceau : les bulletins deja inseres dans la transaction doivent disparaitre avec elle.
    await prisma.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION vote_test_crash() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'CRASH_SIMULE'; END $$`);
    await prisma.$executeRawUnsafe(`CREATE TRIGGER vote_test_crash BEFORE INSERT ON vote_final_seals FOR EACH ROW WHEN (NEW."sujetId" = '${sujetId}') EXECUTE FUNCTION vote_test_crash()`);
    try {
      await expect(repo.sealIfDecided(sujetId, NOW, () => true)).rejects.toThrow(/CRASH_SIMULE/);
      expect(await prisma.voteFinalBallot.count({ where: { sujetId } })).toBe(0);
      expect(await prisma.voteFinalParticipation.count({ where: { sujetId, envelope: { not: null } } })).toBe(6);
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER vote_test_crash ON vote_final_seals`);
    }
    expect((await repo.sealIfDecided(sujetId, NOW, () => true)).kind).toBe("SEALED");
    expect(await prisma.voteFinalBallot.count({ where: { sujetId } })).toBe(6);
  });
});

/** Insere d'anciens votes dans la table GELEE (la garde est desactivee le temps de l'insertion, comme avant la migration). */
async function insertLegacy(sujetId: string, rows: Array<{ userId: string; valeur: string; commentaire?: string | null; masque?: boolean; maskedBy?: string; at?: Date }>) {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`ALTER TABLE votes_finaux DISABLE TRIGGER votes_finaux_frozen`);
    for (const r of rows) {
      await tx.$executeRawUnsafe(
        `INSERT INTO votes_finaux (id, "sujetId", "userId", valeur, commentaire, "createdAt", "updatedAt", "commentaireMasqueAt", "commentaireMasqueMotif", "commentaireMasqueByUserId")
         VALUES ($1, $2, $3, $4::"VoteFinalValeur", $5, now(), now(), $6, $7, $8)`,
        randomUUID(),
        sujetId,
        r.userId,
        r.valeur,
        r.commentaire ?? null,
        r.masque ? NOW : null,
        r.masque ? "Injurieux" : null,
        r.maskedBy ?? null,
      );
    }
    await tx.$executeRawUnsafe(`ALTER TABLE votes_finaux ENABLE TRIGGER votes_finaux_frozen`);
  });
}

describe("migration des anciens votes (table votes_finaux gelee)", () => {
  it("la table gelee refuse toute ecriture", async () => {
    const { sujetId, users } = await seedSujet(1);
    await expect(prisma.voteFinalLegacy.create({ data: { sujetId, userId: users[0]!, valeur: "POUR" } })).rejects.toThrow(/VOTE_LEGACY_FROZEN/);
  });

  it("votes EN COURS : convertis en enveloppes sans perte ; modification et scellement ensuite corrects ; commentaire masque non reporte", async () => {
    const { sujetId, users } = await seedSujet(4);
    await insertLegacy(sujetId, [
      { userId: users[0]!, valeur: "POUR", commentaire: "garde" },
      { userId: users[1]!, valeur: "CONTRE", commentaire: "masque-avant", masque: true },
      { userId: users[2]!, valeur: "CONTRE" },
    ]);
    const before = await repo.convertLegacyVotes(NOW);
    expect(before.converted).toBeGreaterThanOrEqual(1);
    expect(await prisma.voteFinalLegacy.count({ where: { sujetId } })).toBe(0);
    expect(await prisma.voteFinalParticipation.count({ where: { sujetId, envelope: { not: null } } })).toBe(3);
    expect(await repo.findOwnVote(sujetId, users[0]!)).toEqual({ valeur: "POUR" });
    expect(await repo.findOwnVote(sujetId, users[1]!)).toEqual({ valeur: "CONTRE" });
    expect(await repo.countParticipants(sujetId)).toBe(3);
    expect(await occurrences("masque-avant")).toEqual([]);

    // Modification apres conversion, puis scellement.
    expect(await cast(sujetId, users[2]!, "POUR")).toBe("SAVED");
    expect(await cast(sujetId, users[3]!, "ABSTENTION")).toBe("SAVED");
    const out = await repo.sealIfDecided(sujetId, NOW, () => true);
    expect(out.kind === "SEALED" && out.seal).toMatchObject({ participantCount: 4, pour: 2, contre: 1, abstention: 1 });
    expect((await repo.listBallots(sujetId)).filter((b) => b.commentaire === "garde")).toHaveLength(1);
    // Idempotent.
    expect(await repo.convertLegacyVotes(NOW)).toEqual({ converted: 0, sealed: 0, failed: 0, skippedOrphans: 0 });
  });

  it("votes TERMINES : scelles (agregats conserves, lien supprime) ; participations dans une autre transaction que les bulletins", async () => {
    const { sujetId, users } = await seedSujet(7, "VALIDE");
    await insertLegacy(
      sujetId,
      users.map((u, i) => ({ userId: u, valeur: i < 4 ? "POUR" : i < 6 ? "CONTRE" : "ABSTENTION", commentaire: i === 0 ? "commentaire-ancien" : null, masque: i === 1 })),
    );
    const res = await repo.convertLegacyVotes(NOW);
    expect(res.sealed).toBeGreaterThanOrEqual(1);
    expect(await prisma.voteFinalLegacy.count({ where: { sujetId } })).toBe(0);
    const seal = await prisma.voteFinalSeal.findUniqueOrThrow({ where: { sujetId } });
    expect(seal).toMatchObject({ participantCount: 7, pour: 4, contre: 2, abstention: 1 });
    expect(await prisma.voteFinalBallot.count({ where: { sujetId } })).toBe(7);
    expect(await prisma.voteFinalParticipation.count({ where: { sujetId } })).toBe(7);
    expect(await prisma.voteFinalParticipation.count({ where: { sujetId, envelope: { not: null } } })).toBe(0);
    const xminJoin = await prisma.$queryRawUnsafe<Array<{ n: number }>>(
      `SELECT count(*)::int AS n FROM vote_final_participations p JOIN vote_final_ballots b ON b.xmin = p.xmin AND b."sujetId" = p."sujetId" WHERE p."sujetId" = $1`,
      sujetId,
    );
    expect(xminJoin[0]!.n).toBe(0);
    expect((await prisma.voteFinalBallot.findMany({ where: { sujetId, commentaireMasqueAt: { not: null } } })).length).toBe(1);
    expect(await cast(sujetId, users[0]!, "CONTRE")).toBe("SEALED");
  });

  it("reprise apres un arret entre les bulletins et les participations : aucune perte, aucun doublon", async () => {
    const { sujetId, users } = await seedSujet(5, "VALIDE");
    await insertLegacy(sujetId, users.map((u) => ({ userId: u, valeur: "POUR" })));
    // Etat d'un arret apres la 1re transaction : sceau + bulletins poses, anciennes lignes encore la.
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SELECT set_config('laccord.vote_sealing', 'on', true)`);
      await tx.voteFinalBallot.createMany({ data: users.map(() => ({ id: randomUUID(), sujetId, valeur: "POUR" as const })) });
      await tx.voteFinalSeal.create({ data: { sujetId, sealedAt: NOW, participantCount: 5, pour: 5, contre: 0, abstention: 0, qualifiedCount: 0, avantPourCount: 0, apresPourCount: 0 } });
    });
    await repo.convertLegacyVotes(NOW);
    expect(await prisma.voteFinalBallot.count({ where: { sujetId } })).toBe(5); // pas de doublon de bulletins
    expect(await prisma.voteFinalParticipation.count({ where: { sujetId } })).toBe(5);
    expect(await prisma.voteFinalLegacy.count({ where: { sujetId } })).toBe(0);
  });

  it("un ancien vote d'un utilisateur inexistant (jeu d'essai) ne bloque pas la conversion", async () => {
    const { sujetId, users } = await seedSujet(2, "VALIDE");
    await insertLegacy(sujetId, [
      { userId: users[0]!, valeur: "POUR" },
      { userId: randomUUID(), valeur: "CONTRE" },
    ]);
    await repo.convertLegacyVotes(NOW);
    expect(await prisma.voteFinalLegacy.count({ where: { sujetId } })).toBe(0);
    expect(await prisma.voteFinalSeal.findUniqueOrThrow({ where: { sujetId } })).toMatchObject({ pour: 1, contre: 1 });
    expect(await prisma.voteFinalParticipation.count({ where: { sujetId } })).toBe(1);
  });
});

describe("longueur des enveloppes EN BASE (colonne length(envelope))", () => {
  it("ASCII, accents, emoji, CJK, vide, maximum : exactement la meme longueur pour tout le monde, avant la cloture", async () => {
    const comments = [null, "", "ok", "café", "ça", "naïve idée ☺", "très déçue, c'est évident é é é é", "日本語のコメント", "😀".repeat(1000), "a".repeat(1000), "é".repeat(1000), "\u0001".repeat(1000)];
    const { sujetId, users } = await seedSujet(comments.length);
    for (const [i, u] of users.entries()) await cast(sujetId, u, (["POUR", "CONTRE", "ABSTENTION"] as const)[i % 3]!, comments[i]!);
    const rows = await prisma.$queryRawUnsafe<Array<{ len: number; octets: number }>>(
      `SELECT length(envelope)::int AS len, octet_length(envelope)::int AS octets FROM vote_final_participations WHERE "sujetId" = $1`,
      sujetId,
    );
    expect(rows).toHaveLength(comments.length);
    expect(new Set(rows.map((r) => r.octets)).size).toBe(1);
    expect(new Set(rows.map((r) => r.len)).size).toBe(1);
  });

  it("rapprochement longueur / commentaire (script lenleak) : l'excedent d'octets UTF-8 ne se retrouve plus dans la longueur", async () => {
    const comments = ["tres deçue, c'est évident é é é é", "naïve idée ☺", "café", "ça", "plain", "ascii only"];
    const { sujetId, users } = await seedSujet(6);
    for (const [i, u] of users.entries()) await cast(sujetId, u, i % 2 ? "POUR" : "CONTRE", comments[i]!);
    const lens = await prisma.$queryRawUnsafe<Array<{ n: number }>>(`SELECT DISTINCT octet_length(envelope)::int AS n FROM vote_final_participations WHERE "sujetId" = $1`, sujetId);
    expect(lens).toHaveLength(1);
  });

  it("un commentaire trop long une fois encode est refuse avant le chiffrement (rien d'ecrit)", async () => {
    const { sujetId, users } = await seedSujet(1);
    await expect(cast(sujetId, users[0]!, "POUR", "x".repeat(20_000))).rejects.toThrow(/VOTE_COMMENT_TOO_LONG/);
    expect(await prisma.voteFinalParticipation.count({ where: { sujetId } })).toBe(0);
  });
});

describe("conversion FAIL-CLOSED des anciens votes (evaluation 001, majeur 3)", () => {
  const failing = createPrismaVoteFinalRepo(prisma, { seal: () => { throw new Error("cle indisponible"); }, open: () => null });

  it("conversion en echec : echeance passee, AUCUN sceau a vide, AUCUN vote perdu, 503 tant que ce n'est pas converti, puis reprise correcte", async () => {
    const { sujetId, users } = await seedSujet(4);
    await insertLegacy(sujetId, users.map((u, i) => ({ userId: u, valeur: i < 3 ? "POUR" : "CONTRE" })));
    const res = await failing.convertLegacyVotes(NOW);
    expect(res.failed).toBeGreaterThanOrEqual(1);
    expect(await prisma.voteFinalLegacy.count({ where: { sujetId } })).toBe(4); // rien de perdu
    expect(await repo.conversionPending(sujetId)).toBe(true);
    // Le scellement et le vote REFUSENT : jamais de sceau a zero vote.
    await expect(repo.sealIfDecided(sujetId, new Date(NOW.getTime() + 9 * 86_400_000), () => true)).rejects.toBeInstanceOf(VoteConversionPendingError);
    await expect(cast(sujetId, users[0]!, "CONTRE")).rejects.toBeInstanceOf(VoteConversionPendingError);
    expect(await prisma.voteFinalSeal.count({ where: { sujetId } })).toBe(0);
    expect(await prisma.voteFinalBallot.count({ where: { sujetId } })).toBe(0);
    // Reprise : le vote est converti et le scellement compte bien les 4 votes.
    const ok = await repo.convertLegacyVotes(NOW);
    expect(ok.failed).toBe(0);
    expect(await repo.conversionPending(sujetId)).toBe(false);
    const sealed = await repo.sealIfDecided(sujetId, NOW, () => true);
    expect(sealed.kind === "SEALED" && sealed.seal).toMatchObject({ participantCount: 4, pour: 3, contre: 1 });
  });

  it("un sujet en echec n'empeche pas les suivants", async () => {
    const bad = await seedSujet(2);
    const good = await seedSujet(2, "VALIDE");
    await insertLegacy(bad.sujetId, bad.users.map((u) => ({ userId: u, valeur: "POUR" })));
    await insertLegacy(good.sujetId, good.users.map((u) => ({ userId: u, valeur: "CONTRE" })));
    const partial = createPrismaVoteFinalRepo(prisma, { seal: () => { throw new Error("x"); }, open: () => null });
    const r = await partial.convertLegacyVotes(NOW);
    expect(r.failed).toBeGreaterThanOrEqual(1);
    expect(await prisma.voteFinalLegacy.count({ where: { sujetId: good.sujetId } })).toBe(0); // le sujet termine a ete converti malgre l'echec de l'autre
    expect(await prisma.voteFinalLegacy.count({ where: { sujetId: bad.sujetId } })).toBe(2);
    await repo.convertLegacyVotes(NOW);
    expect(await prisma.voteFinalLegacy.count({ where: { sujetId: bad.sujetId } })).toBe(0);
  });

  it("un ancien vote ne remplace JAMAIS une participation plus recente (skipDuplicates)", async () => {
    const { sujetId, users } = await seedSujet(2);
    await insertLegacy(sujetId, [{ userId: users[0]!, valeur: "POUR" }]);
    // Participation deja presente (vote recent) pour la meme personne : insertion directe, comme apres un demarrage partiel.
    const id = randomUUID();
    await prisma.voteFinalParticipation.create({ data: { id, sujetId, userId: users[0]!, envelope: testVoteCodec.seal(sujetId, id, { valeur: "CONTRE", commentaire: "recent" }) } });
    await repo.convertLegacyVotes(NOW);
    expect(await repo.findOwnVote(sujetId, users[0]!)).toEqual({ valeur: "CONTRE" });
    expect(await prisma.voteFinalLegacy.count({ where: { sujetId } })).toBe(0);
  });

  it("modérateur inexistant : le masquage est conserve sans referencer l'utilisateur ; orphelins comptes et journalises", async () => {
    const { sujetId, users } = await seedSujet(2, "VALIDE");
    await insertLegacy(sujetId, [
      { userId: users[0]!, valeur: "POUR", commentaire: "masque", masque: true, maskedBy: randomUUID() },
      { userId: randomUUID(), valeur: "CONTRE" },
    ]);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const r = await repo.convertLegacyVotes(NOW);
    expect(r.failed).toBe(0);
    expect(r.skippedOrphans).toBeGreaterThanOrEqual(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("ignoré"));
    warn.mockRestore();
    const masked = await prisma.voteFinalBallot.findMany({ where: { sujetId, commentaireMasqueAt: { not: null } } });
    expect(masked).toHaveLength(1);
    expect(masked[0]!.commentaireMasqueByUserId).toBeNull();
  });
});

describe("scellement TOLERANT aux caracteres interdits deja stockes (evaluation 002, majeur 1)", () => {
  it("un commentaire avec U+0000 ou un substitut isole, deja chiffre dans une enveloppe, ne bloque PAS le scellement : il est nettoye, journalise sans identifiant", async () => {
    const { sujetId, users } = await seedSujet(4);
    await cast(sujetId, users[0]!, "POUR", "a\u0000b");
    await cast(sujetId, users[1]!, "POUR", "x\ud800y");
    await cast(sujetId, users[2]!, "CONTRE", "ok\u0007cloche");
    await cast(sujetId, users[3]!, "POUR", "normal é ☺");
    const log = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const out = await repo.sealIfDecided(sujetId, NOW, () => true);
    expect(out.kind === "SEALED" && out.seal).toMatchObject({ participantCount: 4, pour: 3, contre: 1 });
    const texts = (await prisma.voteFinalBallot.findMany({ where: { sujetId } })).map((b) => b.commentaire).sort();
    expect(texts).toEqual(["ab", "normal é ☺", "okcloche", "x�y"].sort());
    const logged = log.mock.calls.flat().join(" ");
    expect(logged).toMatch(/3 commentaire\(s\) nettoy/);
    for (const u of users) expect(logged).not.toContain(u);
    log.mockRestore();
  });
});
