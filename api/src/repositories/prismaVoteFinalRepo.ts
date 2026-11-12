import { randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import type { VoteEnvelopeCodec } from "../domain/voteSecret";
import { VoteConversionPendingError, VoteSealingBlockedError } from "../domain/voteSecret";
import type { VoteFinalRepository, VoteTally } from "../domain/repositories";
import type { VoteFinalValeur } from "../domain/types";
import { sanitizeForStorage } from "../domain/textSafety";
import { assertProjectOpenForSujet } from "./projectWriteGuard";
import { shuffleInPlace } from "./prismaPollRepo";

/**
 * Vote final SECRET (tranche 14). Pendant le vote : une ligne de PARTICIPATION par personne (sans horodatage) dont l'enveloppe
 * chiffree porte le choix ; aucun bulletin clair. Au scellement : bulletins inseres d'un coup dans un ordre aleatoire, identifiants
 * aleatoires, UN SEUL xmin, enveloppes videes, sceau pose - une seule transaction. Voir domain/voteSecret.ts pour les limites.
 */
type Db = Prisma.TransactionClient;

const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 } as const;

function isSealedError(err: unknown): boolean {
  return err instanceof Error && err.message.includes("VOTE_SEALED");
}

export function createPrismaVoteFinalRepo(prisma: PrismaClient, codec: VoteEnvelopeCodec): VoteFinalRepository {
  async function lock(tx: Db, key: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }

  /** Verrou partage du sujet : un scellement concurrent (FOR UPDATE) attend la fin du vote en cours, et inversement. */
  async function lockSujetShared(tx: Db, sujetId: string): Promise<boolean> {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "sujets" WHERE "id" = ${sujetId} FOR SHARE`;
    return rows.length > 0;
  }

  async function legacyPending(tx: Db, sujetId: string): Promise<boolean> {
    return (await tx.voteFinalLegacy.count({ where: { sujetId } })) > 0;
  }

  async function sealed(tx: Db, sujetId: string): Promise<boolean> {
    return (await tx.voteFinalSeal.count({ where: { sujetId } })) > 0;
  }

  async function existingUsers(tx: Db, ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    return new Set((await tx.user.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((u) => u.id));
  }

  /** Ouvre toutes les enveloppes du sujet EN MEMOIRE. Leve VoteSealingBlockedError si l'une est illisible (rien n'est ecrit). */
  async function openAll(tx: Db, sujetId: string): Promise<Array<{ participationId: string; userId: string; valeur: VoteFinalValeur; commentaire: string | null }>> {
    const rows = await tx.voteFinalParticipation.findMany({ where: { sujetId, envelope: { not: null } }, select: { id: true, userId: true, envelope: true } });
    const out: Array<{ participationId: string; userId: string; valeur: VoteFinalValeur; commentaire: string | null }> = [];
    for (const row of rows) {
      const choice = row.envelope ? codec.open(row.envelope, sujetId, row.id) : null;
      if (!choice) throw new VoteSealingBlockedError(sujetId);
      out.push({ participationId: row.id, userId: row.userId, valeur: choice.valeur, commentaire: choice.commentaire });
    }
    return out;
  }

  function tallyOf(votes: Array<{ valeur: VoteFinalValeur }>): VoteTally {
    return {
      pour: votes.filter((v) => v.valeur === "POUR").length,
      contre: votes.filter((v) => v.valeur === "CONTRE").length,
      abstention: votes.filter((v) => v.valeur === "ABSTENTION").length,
    };
  }

  /** Agregats de l'evolution des avis (R-930), calcules en memoire avant que le lien personne - valeur ne disparaisse. */
  async function evolutionOf(tx: Db, sujetId: string, votes: Array<{ userId: string; valeur: VoteFinalValeur }>) {
    const avis = await tx.sujetAvis.findMany({ where: { sujetId }, select: { userId: true, valeur: true } });
    const avisByUser = new Map(avis.map((a) => [a.userId, a.valeur] as const));
    let qualifiedCount = 0;
    let avantPourCount = 0;
    let apresPourCount = 0;
    for (const v of votes) {
      const initial = avisByUser.get(v.userId);
      if (initial === undefined) continue;
      qualifiedCount += 1;
      if (initial === "POUR") avantPourCount += 1;
      if (v.valeur === "POUR") apresPourCount += 1;
    }
    return { qualifiedCount, avantPourCount, apresPourCount };
  }

  async function sealWithin(tx: Db, sujetId: string, now: Date, votes: Array<{ userId: string; valeur: VoteFinalValeur; commentaire: string | null; mask?: { at: Date | null; motif: string | null; by: string | null } }>, participantCount: number, clearEnvelopes: boolean) {
    await tx.$executeRaw`SELECT set_config('laccord.vote_sealing', 'on', true)`;
    const evolution = await evolutionOf(tx, sujetId, votes);
    const tally = tallyOf(votes);
    // Ordre d'insertion aleatoire (Fisher-Yates, tirage cryptographique) et identifiants aleatoires : aucun bulletin ne suit l'ordre des votes.
    // TOLERANT : un commentaire déjà stocké avec U+0000, un substitut isolé ou un caractère de contrôle est nettoyé (jamais un scellement
    // impossible pour tout le groupe). Journal SANS identifiant de personne : seulement le nombre.
    let cleaned = 0;
    const safe = (text: string | null): string | null => {
      if (text === null) return null;
      const out = sanitizeForStorage(text);
      if (out !== text) cleaned += 1;
      return out;
    };
    const ballots = votes.map((v) => ({ id: randomUUID(), sujetId, valeur: v.valeur, commentaire: safe(v.commentaire), commentaireMasqueAt: v.mask?.at ?? null, commentaireMasqueMotif: v.mask?.motif ?? null, commentaireMasqueByUserId: v.mask?.by ?? null }));
    if (cleaned > 0) {
      // eslint-disable-next-line no-console
      console.warn(`[vote-final] ${cleaned} commentaire(s) nettoyé(s) au scellement (caractère interdit déjà stocké)`);
    }
    shuffleInPlace(ballots);
    if (ballots.length > 0) await tx.voteFinalBallot.createMany({ data: ballots });
    // Les participations sont mises a jour dans CETTE transaction : bulletins et participations partagent le MEME xmin (tous, pour tout le monde).
    if (clearEnvelopes) await tx.$executeRaw`UPDATE "vote_final_participations" SET "envelope" = NULL WHERE "sujetId" = ${sujetId} AND "envelope" IS NOT NULL`;
    return tx.voteFinalSeal.create({ data: { sujetId, sealedAt: now, participantCount, ...tally, ...evolution } });
  }

  return {
    async castVote({ sujetId, userId, valeur, commentaire }) {
      try {
        return await prisma.$transaction(async (tx) => {
          // Garde atomique de cloture du projet (SEC-5) : verrou partage sur le projet dans la meme transaction que l'ecriture.
          await assertProjectOpenForSujet(tx, sujetId);
          // Une ecriture a la fois par (sujet, personne) ; la cle du verrou ne contient aucune valeur de vote.
          await lock(tx, `vote-final:${sujetId}:${userId}`);
          if (!(await lockSujetShared(tx, sujetId))) return "SEALED" as const;
          if (await sealed(tx, sujetId)) return "SEALED" as const;
          if (await legacyPending(tx, sujetId)) throw new VoteConversionPendingError(sujetId);
          // L'enveloppe est liee a l'identifiant de la PARTICIPATION (authentifie, jamais ecrit dans l'enveloppe) : stable sous le verrou.
          const existing = await tx.voteFinalParticipation.findUnique({ where: { sujetId_userId: { sujetId, userId } }, select: { id: true } });
          const id = existing?.id ?? randomUUID();
          const envelope = codec.seal(sujetId, id, { valeur, commentaire });
          await tx.voteFinalParticipation.upsert({ where: { sujetId_userId: { sujetId, userId } }, create: { id, sujetId, userId, envelope }, update: { envelope } });
          return "SAVED" as const;
        }, TX_OPTIONS);
      } catch (err: unknown) {
        if (isSealedError(err)) return "SEALED";
        throw err;
      }
    },

    async findOwnVote(sujetId, userId) {
      const row = await prisma.voteFinalParticipation.findUnique({ where: { sujetId_userId: { sujetId, userId } }, select: { id: true, envelope: true } });
      if (!row?.envelope) return null;
      const choice = codec.open(row.envelope, sujetId, row.id);
      return choice ? { valeur: choice.valeur } : null;
    },

    async countParticipants(sujetId) {
      const seal = await prisma.voteFinalSeal.findUnique({ where: { sujetId }, select: { participantCount: true } });
      if (seal) return seal.participantCount;
      return prisma.voteFinalParticipation.count({ where: { sujetId } });
    },

    async sealIfDecided(sujetId, now, decide) {
      const result = await prisma.$transaction(async (tx) => {
        // Verrou exclusif du sujet : attend les votes en cours (FOR SHARE) ; les suivants verront le sceau et seront refuses.
        const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "sujets" WHERE "id" = ${sujetId} FOR UPDATE`;
        if (rows.length === 0) return { kind: "OPEN" as const, tally: { pour: 0, contre: 0, abstention: 0 }, sealedNow: false };
        const existing = await tx.voteFinalSeal.findUnique({ where: { sujetId } });
        if (existing) return { kind: "SEALED" as const, seal: existing, sealedNow: false };
        // Jamais de scellement « à vide » : des votes non convertis seraient détruits.
        if (await legacyPending(tx, sujetId)) throw new VoteConversionPendingError(sujetId);

        const votes = await openAll(tx, sujetId);
        const tally = tallyOf(votes);
        if (!decide(tally)) return { kind: "OPEN" as const, tally, sealedNow: false };
        const seal = await sealWithin(tx, sujetId, now, votes, votes.length, true);
        return { kind: "SEALED" as const, seal, sealedNow: true };
      }, TX_OPTIONS);
      return result.kind === "OPEN" ? { kind: "OPEN", tally: result.tally } : { kind: "SEALED", seal: result.seal, sealedNow: result.sealedNow };
    },

    async conversionPending(sujetId) {
      return (await prisma.voteFinalLegacy.count({ where: { sujetId } })) > 0;
    },

    async findSeal(sujetId) {
      return prisma.voteFinalSeal.findUnique({ where: { sujetId } });
    },

    async listBallots(sujetId) {
      return prisma.voteFinalBallot.findMany({ where: { sujetId } });
    },

    async findBallotById(id) {
      return prisma.voteFinalBallot.findUnique({ where: { id } });
    },

    async maskCommentIfNotAlready(id, data) {
      const result = await prisma.voteFinalBallot.updateMany({
        where: { id, commentaireMasqueAt: null },
        data: { commentaireMasqueAt: data.now, commentaireMasqueMotif: data.motif, commentaireMasqueByUserId: data.maskedByUserId },
      });
      if (result.count !== 1) return null;
      return prisma.voteFinalBallot.findUnique({ where: { id } });
    },

    async convertLegacyVotes(now) {
      let converted = 0;
      let sealedCount = 0;
      let failed = 0;
      let skippedOrphans = 0;
      const sujets = await prisma.$queryRaw<Array<{ sujetId: string; status: string }>>`
        SELECT DISTINCT v."sujetId", s."status"::text AS "status" FROM "votes_finaux" v JOIN "sujets" s ON s."id" = v."sujetId"`;
      for (const { sujetId, status } of sujets) {
        // Un sujet en échec n'empêche pas les suivants ; il reste « en attente de conversion » (503) et sera repris par la tâche planifiée.
        try {
          const r = status === "VOTE_FINAL" ? await convertRunning(sujetId) : await convertFinished(sujetId, now);
          converted += r.converted;
          sealedCount += r.sealed;
          skippedOrphans += r.skippedOrphans;
        } catch (err: unknown) {
          failed += 1;
          // eslint-disable-next-line no-console
          console.error(`[vote-final] conversion du sujet ${sujetId} impossible (503 CONVERSION_PENDING jusqu'à la reprise)`, err instanceof Error ? err.name : "erreur");
        }
      }
      if (skippedOrphans > 0) {
        // eslint-disable-next-line no-console
        console.warn(`[vote-final] ${skippedOrphans} ancien(s) vote(s) d'un utilisateur inexistant ignoré(s) (comptés dans le sceau pour les votes terminés)`);
      }
      return { converted, sealed: sealedCount, failed, skippedOrphans };
    },
  };

  /** EN COURS : chaque vote devient une enveloppe sur une participation ; les anciennes lignes disparaissent dans la même transaction. */
  async function convertRunning(sujetId: string): Promise<{ converted: number; sealed: number; skippedOrphans: number }> {
    return prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "sujets" WHERE "id" = ${sujetId} FOR UPDATE`;
        await tx.$executeRaw`SELECT set_config('laccord.vote_migrating', 'on', true)`;
        const legacy = await tx.voteFinalLegacy.findMany({ where: { sujetId } });
        if (legacy.length === 0) return { converted: 0, sealed: 0, skippedOrphans: 0 };
        const known = await existingUsers(tx, legacy.map((v) => v.userId));
        const rows = legacy
          .filter((v) => known.has(v.userId))
          .map((v) => {
            const id = randomUUID();
            // Un commentaire déjà masqué par un administrateur ne réapparaît jamais : le texte n'est pas reporté dans l'enveloppe.
            const envelope = codec.seal(sujetId, id, { valeur: v.valeur, commentaire: v.commentaireMasqueAt ? null : v.commentaire });
            return { id, sujetId, userId: v.userId, envelope };
          });
        // skipDuplicates : une participation DÉJÀ présente (vote plus récent) n'est JAMAIS écrasée par un ancien vote.
        if (rows.length > 0) await tx.voteFinalParticipation.createMany({ data: rows, skipDuplicates: true });
        await tx.voteFinalLegacy.deleteMany({ where: { sujetId } });
        return { converted: 1, sealed: 0, skippedOrphans: legacy.length - rows.length };
      },
      { maxWait: 10_000, timeout: 60_000 },
    );
  }

  /**
   * TERMINÉ : bulletins anonymes + agrégats dans une transaction ; participations (sans valeur) dans une AUTRE, afin qu'aucun xmin ne
   * rapproche un bulletin d'une participation ; puis l'ancienne table est vidée.
   */
  async function convertFinished(sujetId: string, now: Date): Promise<{ converted: number; sealed: number; skippedOrphans: number }> {
    const done = await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "sujets" WHERE "id" = ${sujetId} FOR UPDATE`;
        const legacy = await tx.voteFinalLegacy.findMany({ where: { sujetId } });
        if (legacy.length === 0) return false;
        if (!(await sealed(tx, sujetId))) {
          // Un modérateur qui n'existe plus ne peut pas être référencé (clé étrangère) : l'information est perdue, le masquage est conservé.
          const maskers = await existingUsers(tx, legacy.flatMap((v) => (v.commentaireMasqueByUserId ? [v.commentaireMasqueByUserId] : [])));
          await sealWithin(
            tx,
            sujetId,
            now,
            legacy.map((v) => ({
              userId: v.userId,
              valeur: v.valeur,
              commentaire: v.commentaire,
              mask: { at: v.commentaireMasqueAt, motif: v.commentaireMasqueMotif, by: v.commentaireMasqueByUserId && maskers.has(v.commentaireMasqueByUserId) ? v.commentaireMasqueByUserId : null },
            })),
            legacy.length,
            false,
          );
        }
        return true;
      },
      { maxWait: 10_000, timeout: 60_000 },
    );
    if (!done) return { converted: 0, sealed: 0, skippedOrphans: 0 };
    return prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT set_config('laccord.vote_migrating', 'on', true)`;
        const legacy = await tx.voteFinalLegacy.findMany({ where: { sujetId }, select: { userId: true } });
        const users = [...(await existingUsers(tx, legacy.map((l) => l.userId)))];
        shuffleInPlace(users);
        if (users.length > 0) await tx.voteFinalParticipation.createMany({ data: users.map((userId) => ({ id: randomUUID(), sujetId, userId })), skipDuplicates: true });
        await tx.voteFinalLegacy.deleteMany({ where: { sujetId } });
        return { converted: 0, sealed: 1, skippedOrphans: legacy.length - users.length };
      },
      { maxWait: 10_000, timeout: 60_000 },
    );
  }
}
