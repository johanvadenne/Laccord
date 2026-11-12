import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import type { CompteRenduContenu } from "../src/domain/types";
import { createPrismaCompteRenduRepo } from "../src/repositories/prismaCompteRenduRepo";
import { createPrismaProjectRepo } from "../src/repositories/prismaProjectRepo";
import { createPrismaRealisationRepo } from "../src/repositories/prismaRealisationRepo";
import { createPrismaSujetRepo } from "../src/repositories/prismaSujetRepo";
import { createPrismaVoteFinalRepo } from "../src/repositories/prismaVoteFinalRepo";
import { testVoteCodec } from "./support/voteCodec";

/**
 * Tests d'intégration contre la base Postgres réelle (tranche 4) : vérifie
 * les contraintes d'unicité en base (section 3 de la grille d'évaluation),
 * les clés étrangères réellement déclarées, et les transitions optimistes
 * persistées réellement (pas seulement en mémoire).
 */
const prisma = new PrismaClient();
const projectRepo = createPrismaProjectRepo(prisma);
const sujetRepo = createPrismaSujetRepo(prisma);
const compteRenduRepo = createPrismaCompteRenduRepo(prisma);
const voteFinalRepo = createPrismaVoteFinalRepo(prisma, testVoteCodec);
const realisationRepo = createPrismaRealisationRepo(prisma);

/**
 * Élargit volontairement, pour un seul test, la fenêtre entre la lecture des
 * inscriptions existantes et l'écriture qui suit (le TOCTOU que la revue
 * base de données a dû provoquer manuellement en entrecoupant deux sessions
 * psql). Sans ce délai artificiel, les deux appels `Promise.all` ont de
 * fortes chances de s'exécuter l'un après l'autre sur une machine de
 * développement et de ne jamais découvrir la course. Avec le verrou
 * `SELECT ... FOR UPDATE` du correctif, la seconde transaction est bloquée
 * *avant* même d'atteindre cette lecture, donc ce délai n'a plus d'effet.
 */
let widenRaceWindow = false;
prisma.$use(async (params, next) => {
  const result = await next(params);
  if (widenRaceWindow && params.model === "TacheBenevolesInscription" && params.action === "findMany") {
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return result;
});

const EMPTY_SECTION = { titre: "T", lignes: [] as CompteRenduContenu["sections"]["leSujet"]["lignes"] };
const MINIMAL_CONTENU: CompteRenduContenu = {
  enBref: ["a", "b", "c"],
  sections: {
    leSujet: EMPTY_SECTION,
    voteInteret: EMPTY_SECTION,
    participation: EMPTY_SECTION,
    pointsAccord: EMPTY_SECTION,
    argumentsPour: EMPTY_SECTION,
    argumentsContre: EMPTY_SECTION,
    pointsDesaccord: EMPTY_SECTION,
    positionsMinoritaires: EMPTY_SECTION,
    questionsReponses: EMPTY_SECTION,
    problemesSolutions: EMPTY_SECTION,
    choixTranches: EMPTY_SECTION,
    propositionVote: EMPTY_SECTION,
  },
  resultatVote: null,
};

async function createGroupWithUsers(n: number) {
  const group = await prisma.group.create({ data: { name: `Village-${randomUUID()}` } });
  const users = [];
  for (let i = 0; i < n; i++) {
    const user = await prisma.user.create({ data: { email: `${randomUUID()}@example.org` } });
    await prisma.membership.create({ data: { userId: user.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" } });
    users.push(user);
  }
  return { group, users };
}

async function createValideSujet(groupId: string, authorUserId: string) {
  const project = await projectRepo.createProject({ groupId, name: "Projet", createdByUserId: authorUserId });
  return sujetRepo.createSujet({ projectId: project.id, groupId, title: "T", description: "D", authorUserId, status: "VALIDE" });
}

afterAll(async () => {
  await prisma.$disconnect();
});

describe("contraintes d'unicité en base — tranche 4", () => {
  it("rejects a second VoteFinal participation for the same (sujet, user)", async () => {
    // Tranche 14 : le vote final est une participation (sans valeur en clair) portant une enveloppe chiffree.
    const { group, users } = await createGroupWithUsers(1);
    const sujet = await createValideSujet(group.id, users[0]!.id);
    const envelope = (id: string) => testVoteCodec.seal(sujet.id, id, { valeur: "POUR", commentaire: null });
    const first = randomUUID();
    await prisma.voteFinalParticipation.create({ data: { id: first, sujetId: sujet.id, userId: users[0]!.id, envelope: envelope(first) } });
    const second = randomUUID();
    await expect(prisma.voteFinalParticipation.create({ data: { id: second, sujetId: sujet.id, userId: users[0]!.id, envelope: envelope(second) } })).rejects.toMatchObject({
      code: "P2002",
    });
  });

  it("rejects a second Responsable designation for the same (sujet, user)", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const sujet = await createValideSujet(group.id, users[0]!.id);
    await prisma.responsable.create({ data: { sujetId: sujet.id, userId: users[0]!.id, proposedByUserId: users[0]!.id } });
    await expect(
      prisma.responsable.create({ data: { sujetId: sujet.id, userId: users[0]!.id, proposedByUserId: users[0]!.id } }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("rejects a second TacheBenevolesInscription for the same (créneau, user)", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const sujet = await createValideSujet(group.id, users[0]!.id);
    const tache = await realisationRepo.createTache({
      sujetId: sujet.id,
      titre: "T",
      type: "BENEVOLES",
      description: null,
      echeance: null,
      chercheDeLAide: false,
      createdByUserId: users[0]!.id,
      now: new Date(),
    });
    const creneau = await realisationRepo.createCreneau({ tacheId: tache.id, debut: new Date(), fin: new Date(Date.now() + 1000), placesDisponibles: 5 });
    await prisma.tacheBenevolesInscription.create({ data: { creneauId: creneau.id, userId: users[0]!.id, quantite: 1 } });
    await expect(
      prisma.tacheBenevolesInscription.create({ data: { creneauId: creneau.id, userId: users[0]!.id, quantite: 2 } }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("rejects a second retrait for the same (compteRendu, section, ligne)", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const sujet = await createValideSujet(group.id, users[0]!.id);
    const compteRendu = await compteRenduRepo.create({ sujetId: sujet.id, contenu: MINIMAL_CONTENU, relectureDeadline: new Date(), now: new Date() });
    const first = await compteRenduRepo.applyRetrait({
      compteRenduId: compteRendu.id,
      sectionCle: "argumentsPour",
      ligneCle: "a1",
      retireByUserId: users[0]!.id,
      now: new Date(),
      newContenuActuel: MINIMAL_CONTENU,
    });
    expect(first.applied).toBe(true);
    const second = await compteRenduRepo.applyRetrait({
      compteRenduId: compteRendu.id,
      sectionCle: "argumentsPour",
      ligneCle: "a1",
      retireByUserId: users[0]!.id,
      now: new Date(),
      newContenuActuel: MINIMAL_CONTENU,
    });
    expect(second.applied).toBe(false);
  });

  it("rejects a second CompteRendu for the same sujetId (unique)", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const sujet = await createValideSujet(group.id, users[0]!.id);
    await compteRenduRepo.create({ sujetId: sujet.id, contenu: MINIMAL_CONTENU, relectureDeadline: new Date(), now: new Date() });
    await expect(compteRenduRepo.create({ sujetId: sujet.id, contenu: MINIMAL_CONTENU, relectureDeadline: new Date(), now: new Date() })).rejects.toMatchObject({
      code: "P2002",
    });
  });
});

describe("clés étrangères réellement déclarées — tranche 4", () => {
  it("rejects a VoteFinal referencing a non-existent sujet", async () => {
    await expect(
      (async () => {
        const id = randomUUID();
        const sujetId = randomUUID();
        return prisma.voteFinalParticipation.create({ data: { id, sujetId, userId: randomUUID(), envelope: testVoteCodec.seal(sujetId, id, { valeur: "POUR", commentaire: null }) } });
      })(),
    ).rejects.toMatchObject({ code: "P2003" });
  });

  it("rejects a TacheLieu referencing a non-existent tâche", async () => {
    await expect(
      prisma.tacheLieu.create({ data: { tacheId: randomUUID(), niveau: "VILLE", lieuTexte: "X" } }),
    ).rejects.toMatchObject({ code: "P2003" });
  });
});

describe("transitions optimistes persistées — tranche 4", () => {
  it("maskCommentIfNotAlready only masks once (concurrency guard persisted in DB)", async () => {
    const { group, users } = await createGroupWithUsers(1);
    const sujet = await createValideSujet(group.id, users[0]!.id);
    // Les bulletins n'existent qu'apres le scellement : on vote, on scelle, puis on masque.
    await voteFinalRepo.castVote({ sujetId: sujet.id, userId: users[0]!.id, valeur: "POUR", commentaire: "Oui", now: new Date() });
    await voteFinalRepo.sealIfDecided(sujet.id, new Date(), () => true);
    const vote = (await voteFinalRepo.listBallots(sujet.id))[0]!;
    const first = await voteFinalRepo.maskCommentIfNotAlready(vote.id, { motif: "Injurieux", maskedByUserId: users[0]!.id, now: new Date() });
    expect(first).not.toBeNull();
    const second = await voteFinalRepo.maskCommentIfNotAlready(vote.id, { motif: "Encore", maskedByUserId: users[0]!.id, now: new Date() });
    expect(second).toBeNull();
  });

  it("upsertInscriptionIfRoom refuses to exceed the available places, persisted in DB", async () => {
    const { group, users } = await createGroupWithUsers(2);
    const sujet = await createValideSujet(group.id, users[0]!.id);
    const tache = await realisationRepo.createTache({
      sujetId: sujet.id,
      titre: "T",
      type: "BENEVOLES",
      description: null,
      echeance: null,
      chercheDeLAide: false,
      createdByUserId: users[0]!.id,
      now: new Date(),
    });
    const creneau = await realisationRepo.createCreneau({ tacheId: tache.id, debut: new Date(), fin: new Date(Date.now() + 1000), placesDisponibles: 1 });
    const first = await realisationRepo.upsertInscriptionIfRoom({ creneauId: creneau.id, userId: users[0]!.id, quantite: 1, now: new Date() });
    expect(first).not.toBeNull();
    const second = await realisationRepo.upsertInscriptionIfRoom({ creneauId: creneau.id, userId: users[1]!.id, quantite: 1, now: new Date() });
    expect(second).toBeNull();
  });

  it("upsertInscriptionIfRoom allows only one winner when two users race for the last place (real concurrency)", async () => {
    const { group, users } = await createGroupWithUsers(2);
    const sujet = await createValideSujet(group.id, users[0]!.id);
    const tache = await realisationRepo.createTache({
      sujetId: sujet.id,
      titre: "T",
      type: "BENEVOLES",
      description: null,
      echeance: null,
      chercheDeLAide: false,
      createdByUserId: users[0]!.id,
      now: new Date(),
    });
    const creneau = await realisationRepo.createCreneau({ tacheId: tache.id, debut: new Date(), fin: new Date(Date.now() + 1000), placesDisponibles: 1 });
    // Les deux inscriptions sont lancées réellement en parallèle (pas en séquence) pour
    // reproduire la course sous Read Committed : sans verrouillage de la ligne du créneau,
    // les deux transactions peuvent toutes deux lire "0 place prise" avant que l'une n'écrive.
    widenRaceWindow = true;
    try {
      const [a, b] = await Promise.all([
        realisationRepo.upsertInscriptionIfRoom({ creneauId: creneau.id, userId: users[0]!.id, quantite: 1, now: new Date() }),
        realisationRepo.upsertInscriptionIfRoom({ creneauId: creneau.id, userId: users[1]!.id, quantite: 1, now: new Date() }),
      ]);
      const winners = [a, b].filter((r) => r !== null);
      expect(winners.length).toBe(1);
    } finally {
      widenRaceWindow = false;
    }
    const inscriptions = await realisationRepo.listInscriptionsForCreneau(creneau.id);
    const total = inscriptions.reduce((sum, i) => sum + i.quantite, 0);
    expect(total).toBe(1);
  });

  it("respondToAideIfProposed creates the TacheResponsable row atomically on acceptance", async () => {
    const { group, users } = await createGroupWithUsers(2);
    const sujet = await createValideSujet(group.id, users[0]!.id);
    const tache = await realisationRepo.createTache({
      sujetId: sujet.id,
      titre: "T",
      type: "SIMPLE",
      description: null,
      echeance: null,
      chercheDeLAide: false,
      createdByUserId: users[0]!.id,
      now: new Date(),
    });
    const aide = await realisationRepo.createTacheAide({ tacheId: tache.id, userId: users[1]!.id, now: new Date() });
    const accepted = await realisationRepo.respondToAideIfProposed(aide.id, { statut: "ACCEPTE", now: new Date() });
    expect(accepted?.statut).toBe("ACCEPTE");
    const responsables = await realisationRepo.listResponsablesForTache(tache.id);
    expect(responsables.some((r) => r.userId === users[1]!.id && r.estCoResponsable)).toBe(true);
  });
});
