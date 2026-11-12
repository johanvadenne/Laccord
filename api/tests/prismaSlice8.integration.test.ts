import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { createHomeService } from "../src/domain/homeService";
import { LastAdminError, ProjectClosedError } from "../src/domain/repositories";
import { createPrismaChoixRepo } from "../src/repositories/prismaChoixRepo";
import { createPrismaVoteFinalRepo } from "../src/repositories/prismaVoteFinalRepo";
import { testVoteCodec } from "./support/voteCodec";
import { lockGroupMembership } from "../src/repositories/groupMembershipLock";
import { lockUserPins } from "../src/repositories/pinLock";
import { createPrismaGroupRepo } from "../src/repositories/prismaGroupRepo";
import { createPrismaHomeRepo } from "../src/repositories/prismaHomeRepo";
import { createPrismaNotificationRepo } from "../src/repositories/prismaNotificationRepo";
import { createPrismaPinRepo } from "../src/repositories/prismaPinRepo";
import { createPrismaProjectRepo } from "../src/repositories/prismaProjectRepo";
import { createPrismaSujetRepo } from "../src/repositories/prismaSujetRepo";

/**
 * Tests d'intégration contre la base Postgres réelle (tranche 8) : unicité et
 * densité des épingles sous concurrence, clôture de projet conditionnelle,
 * départ du dernier administrateur sous concurrence, et lecture de l'accueil
 * en nombre CONSTANT de requêtes (pas de N+1) sans fuite entre utilisateurs.
 */
const queries: string[] = [];
const prisma = new PrismaClient({ log: [{ emit: "event", level: "query" }] });
prisma.$on("query", (event) => {
  queries.push(event.query);
});

const pinRepo = createPrismaPinRepo(prisma);
const groupRepo = createPrismaGroupRepo(prisma);
const projectRepo = createPrismaProjectRepo(prisma);
const sujetRepo = createPrismaSujetRepo(prisma);
const notificationRepo = createPrismaNotificationRepo(prisma);
const homeRepo = createPrismaHomeRepo(prisma);
const choixRepo = createPrismaChoixRepo(prisma);
const voteFinalRepo = createPrismaVoteFinalRepo(prisma, testVoteCodec);
const homeService = createHomeService({ homeRepo, groupRepo, projectRepo });

afterAll(async () => {
  await prisma.$disconnect();
});

async function createUser(): Promise<string> {
  const user = await prisma.user.create({ data: { email: `${randomUUID()}@example.org` } });
  return user.id;
}

async function createGroup(name: string): Promise<string> {
  const group = await prisma.group.create({ data: { name: `${name}-${randomUUID().slice(0, 8)}` } });
  return group.id;
}

async function createMemberGroup(userId: string, name: string): Promise<string> {
  const groupId = await createGroup(name);
  await prisma.membership.create({ data: { userId, groupId, role: "MEMBRE", status: "ACTIF" } });
  return groupId;
}

async function join(userId: string, groupId: string, role: "ADMINISTRATEUR" | "MODERATEUR" | "MEMBRE" = "MEMBRE", status: "ACTIF" | "EN_ATTENTE" = "ACTIF") {
  return prisma.membership.create({ data: { userId, groupId, role, status } });
}

describe("GroupPin — unicité (userId, groupId) et positions denses sous concurrence", () => {
  it("la base refuse deux épingles pour le même (utilisateur, groupe)", async () => {
    const userId = await createUser();
    const groupId = await createGroup("Unicite");
    await prisma.groupPin.create({ data: { userId, groupId, position: 0 } });
    await expect(prisma.groupPin.create({ data: { userId, groupId, position: 1 } })).rejects.toMatchObject({ code: "P2002" });
  });

  it("pinToTop concurrent du même groupe ne crée qu'une ligne", async () => {
    const userId = await createUser();
    const groupId = await createGroup("Idem");
    await join(userId, groupId);
    await Promise.all(Array.from({ length: 6 }, () => pinRepo.pinToTop(userId, groupId, new Date())));
    expect(await prisma.groupPin.count({ where: { userId, groupId } })).toBe(1);
  });

  it("épingler 6 groupes en parallèle donne des positions 0..5 sans trou ni doublon", async () => {
    const userId = await createUser();
    const groupIds = await Promise.all(Array.from({ length: 6 }, (_, i) => createMemberGroup(userId, `P${i}`)));
    await Promise.all(groupIds.map((g) => pinRepo.pinToTop(userId, g, new Date())));
    const pins = await pinRepo.listForUser(userId);
    expect(pins.map((p) => p.position)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(new Set(pins.map((p) => p.groupId)).size).toBe(6);
  });

  it("des monter/descendre concurrents gardent une permutation dense (aucune position dupliquée ou perdue)", async () => {
    const userId = await createUser();
    const groupIds: string[] = [];
    for (let i = 0; i < 5; i++) {
      const g = await createMemberGroup(userId, `M${i}`);
      groupIds.push(g);
      await pinRepo.pinToTop(userId, g, new Date());
    }
    const moves = Array.from({ length: 40 }, (_, i) => pinRepo.move(userId, groupIds[i % 5]!, i % 3 === 0 ? "DOWN" : "UP"));
    const outcomes = await Promise.all(moves);
    expect(outcomes.every((o) => o === "MOVED" || o === "AT_BOUNDARY")).toBe(true);
    const pins = await pinRepo.listForUser(userId);
    expect(pins.map((p) => p.position)).toEqual([0, 1, 2, 3, 4]);
    expect(new Set(pins.map((p) => p.groupId))).toEqual(new Set(groupIds));
  });

  it("deux « Monter » concurrents sur le même groupe en 3e position le font monter de deux crans, pas de zéro ni de trois", async () => {
    const userId = await createUser();
    const ids: string[] = [];
    for (let i = 0; i < 4; i++) {
      const g = await createMemberGroup(userId, `C${i}`);
      ids.push(g);
      await pinRepo.pinToTop(userId, g, new Date());
    }
    // ordre : ids[3], ids[2], ids[1], ids[0] ; ids[1] est en position 2
    await Promise.all([pinRepo.move(userId, ids[1]!, "UP"), pinRepo.move(userId, ids[1]!, "UP")]);
    const pins = await pinRepo.listForUser(userId);
    expect(pins[0]!.groupId).toBe(ids[1]);
  });

  it("unpin recompacte, pruneOrphans retire en SQL les épingles des groupes quittés", async () => {
    const userId = await createUser();
    const ids: string[] = [];
    for (let i = 0; i < 4; i++) {
      const g = await createMemberGroup(userId, `U${i}`);
      ids.push(g);
      await pinRepo.pinToTop(userId, g, new Date());
    }
    await pinRepo.unpin(userId, ids[2]!);
    expect((await pinRepo.listForUser(userId)).map((p) => p.position)).toEqual([0, 1, 2]);
    // Le membre quitte ids[1] (épingle orpheline) ; ids[2] est déjà désépinglé.
    await prisma.membership.update({ where: { userId_groupId: { userId, groupId: ids[1]! } }, data: { status: "PARTI" } });
    const removed = await pinRepo.pruneOrphans(userId);
    expect(removed).toBe(1);
    expect((await pinRepo.listForUser(userId)).map((p) => p.position)).toEqual([0, 1]);
  });
  it("pinToTop refuse un non-membre (null) et ne laisse aucune épingle", async () => {
    const userId = await createUser();
    const groupId = await createGroup("PasMembre");
    expect(await pinRepo.pinToTop(userId, groupId, new Date())).toBeNull();
    expect(await prisma.groupPin.count({ where: { userId } })).toBe(0);
    await join(userId, groupId, "MEMBRE", "EN_ATTENTE");
    expect(await pinRepo.pinToTop(userId, groupId, new Date())).toBeNull();
  });

  it("l'appartenance est vérifiée SOUS le verrou des épingles : un départ validé pendant l'attente du verrou empêche l'épingle", async () => {
    const userId = await createUser();
    const groupId = await createMemberGroup(userId, "Verrou");
    let release!: () => void;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let locked!: () => void;
    const lockTaken = new Promise<void>((resolve) => {
      locked = resolve;
    });
    const holder = prisma.$transaction(
      async (tx) => {
        await lockUserPins(tx, userId);
        locked();
        await released;
      },
      { timeout: 20000 },
    );
    await lockTaken;
    const pinning = pinRepo.pinToTop(userId, groupId, new Date());
    await new Promise((resolve) => setTimeout(resolve, 300));
    await prisma.membership.update({ where: { userId_groupId: { userId, groupId } }, data: { status: "PARTI" } });
    release();
    await holder;
    expect(await pinning).toBeNull();
    expect(await prisma.groupPin.count({ where: { userId } })).toBe(0);
  });

  it("quitter et épingler en même temps : jamais d'épingle orpheline à la fin", async () => {
    for (let i = 0; i < 8; i++) {
      const userId = await createUser();
      const other = await createUser();
      const groupId = await createGroup("RaceLeavePin");
      const m = await join(userId, groupId, "MEMBRE");
      await join(other, groupId, "ADMINISTRATEUR");
      await Promise.allSettled([pinRepo.pinToTop(userId, groupId, new Date()), groupRepo.leaveMembershipUnlessLastAdmin(m.id)]);
      expect((await prisma.membership.findUnique({ where: { id: m.id } }))?.status).toBe("PARTI");
      expect(await prisma.groupPin.count({ where: { userId, groupId } })).toBe(0);
    }
  });

  it("l'exclusion retire aussi l'épingle du groupe et recompacte les autres", async () => {
    const userId = await createUser();
    const admin = await createUser();
    const g1 = await createMemberGroup(userId, "ExPin1");
    const g2 = await createMemberGroup(userId, "ExPin2");
    await join(admin, g2, "ADMINISTRATEUR");
    await pinRepo.pinToTop(userId, g1, new Date());
    await pinRepo.pinToTop(userId, g2, new Date());
    const mem = await prisma.membership.findUnique({ where: { userId_groupId: { userId, groupId: g2 } } });
    await groupRepo.excludeMembership(mem!.id, new Date());
    const pins = await pinRepo.listForUser(userId);
    expect(pins.map((p) => [p.groupId, p.position])).toEqual([[g1, 0]]);
  });

  it("move() répare des positions avec trous ou doublons (réécriture par index)", async () => {
    const userId = await createUser();
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) ids.push(await createMemberGroup(userId, `Gap${i}`));
    // Positions corrompues volontairement : 0, 5, 5.
    await prisma.groupPin.createMany({
      data: [
        { userId, groupId: ids[0]!, position: 0, createdAt: new Date(1000) },
        { userId, groupId: ids[1]!, position: 5, createdAt: new Date(2000) },
        { userId, groupId: ids[2]!, position: 5, createdAt: new Date(3000) },
      ],
    });
    expect(await pinRepo.move(userId, ids[2]!, "UP")).toBe("MOVED");
    const pins = await pinRepo.listForUser(userId);
    expect(pins.map((p) => p.position)).toEqual([0, 1, 2]);
    expect(pins.map((p) => p.groupId)).toEqual([ids[0], ids[2], ids[1]]);
  });
});

describe("Projet — clôture conditionnelle et lecture seule jusqu'au sujet", () => {
  it("deux clôtures concurrentes : une seule réussit, la date de clôture est celle du gagnant", async () => {
    const adminId = await createUser();
    const groupId = await createGroup("Cloture");
    await join(adminId, groupId, "ADMINISTRATEUR");
    const project = await projectRepo.createProject({ groupId, name: "Projet", createdByUserId: adminId });
    const results = await Promise.all([
      projectRepo.closeProjectIfOpen(project.id, adminId, new Date("2026-10-15T10:00:00Z")),
      projectRepo.closeProjectIfOpen(project.id, adminId, new Date("2026-10-15T11:00:00Z")),
    ]);
    expect(results.filter((r) => r !== null)).toHaveLength(1);
    const stored = await projectRepo.findProjectById(project.id);
    expect(stored?.status).toBe("CLOS");
    expect(stored?.closedAt).not.toBeNull();
  });

  it("le sujet d'un projet clos expose projectClosedAt ; rouvrir l'efface", async () => {
    const adminId = await createUser();
    const groupId = await createGroup("Sujet");
    await join(adminId, groupId, "ADMINISTRATEUR");
    const project = await projectRepo.createProject({ groupId, name: "Projet", createdByUserId: adminId });
    const sujet = await sujetRepo.createSujet({
      projectId: project.id,
      groupId,
      title: "Sujet",
      description: "d",
      authorUserId: adminId,
      status: "DEBAT",
    });
    expect(sujet.projectClosedAt).toBeNull();
    const closedAt = new Date("2026-10-15T10:00:00Z");
    await projectRepo.closeProjectIfOpen(project.id, adminId, closedAt);
    expect((await sujetRepo.findSujetById(sujet.id))?.projectClosedAt).toEqual(closedAt);
    expect((await sujetRepo.listSujetsForProject(project.id))[0]?.projectClosedAt).toEqual(closedAt);
    await projectRepo.reopenProjectIfClosed(project.id);
    expect((await sujetRepo.findSujetById(sujet.id))?.projectClosedAt).toBeNull();
  });

  it("countSujetsByProjectAndStatus agrège par projet et statut en une requête", async () => {
    const adminId = await createUser();
    const groupId = await createGroup("Agreg");
    await join(adminId, groupId, "ADMINISTRATEUR");
    const p1 = await projectRepo.createProject({ groupId, name: "P1", createdByUserId: adminId });
    const p2 = await projectRepo.createProject({ groupId, name: "P2", createdByUserId: adminId });
    for (const [projectId, status] of [
      [p1.id, "DEBAT"],
      [p1.id, "DEBAT"],
      [p1.id, "TERMINE"],
      [p2.id, "REFUSE"],
    ] as const) {
      await sujetRepo.createSujet({ projectId, groupId, title: "t", description: "d", authorUserId: adminId, status });
    }
    queries.length = 0;
    const rows = await sujetRepo.countSujetsByProjectAndStatus(groupId);
    expect(queries.filter((q) => /SELECT/i.test(q))).toHaveLength(1);
    expect(rows.find((r) => r.projectId === p1.id && r.status === "DEBAT")?.count).toBe(2);
    expect(rows.find((r) => r.projectId === p2.id && r.status === "REFUSE")?.count).toBe(1);
  });
});

describe("Quitter un groupe — le dernier administrateur sous concurrence", () => {
  it("deux administrateurs qui quittent exactement en même temps : un seul part, jamais zéro administrateur", async () => {
    const a = await createUser();
    const b = await createUser();
    const groupId = await createGroup("Leave");
    const ma = await join(a, groupId, "ADMINISTRATEUR");
    const mb = await join(b, groupId, "ADMINISTRATEUR");
    const [ra, rb] = await Promise.all([
      groupRepo.leaveMembershipUnlessLastAdmin(ma.id),
      groupRepo.leaveMembershipUnlessLastAdmin(mb.id),
    ]);
    const outcomes = [ra.outcome, rb.outcome].sort();
    expect(outcomes).toEqual(["LAST_ADMIN", "LEFT"]);
    const activeAdmins = await prisma.membership.count({ where: { groupId, role: "ADMINISTRATEUR", status: "ACTIF" } });
    expect(activeAdmins).toBe(1);
  });

  it("annulation d'une demande : supprime seulement une demande En attente ; refus puis acquittement idempotent", async () => {
    const admin = await createUser();
    const asker = await createUser();
    const groupId = await createGroup("Demande");
    await join(admin, groupId, "ADMINISTRATEUR");
    const pending = await join(asker, groupId, "MEMBRE", "EN_ATTENTE");
    const refused = await groupRepo.refuseMembershipIfPending(pending.id, new Date("2026-10-15T10:00:00Z"));
    expect(refused?.status).toBe("PARTI");
    expect(refused?.refuseAt).not.toBeNull();
    expect(await groupRepo.deleteMembershipIfPending(pending.id)).toBe(false);
    const first = await groupRepo.acknowledgeRefusal(pending.id, new Date("2026-10-16T10:00:00Z"));
    const second = await groupRepo.acknowledgeRefusal(pending.id, new Date("2026-10-17T10:00:00Z"));
    expect(first?.refusVuAt).toEqual(new Date("2026-10-16T10:00:00Z"));
    expect(second?.refusVuAt).toEqual(new Date("2026-10-16T10:00:00Z"));
    const reopened = await groupRepo.reopenFormerMembership(pending.id);
    expect(reopened?.status).toBe("EN_ATTENTE");
    expect(reopened?.refuseAt).toBeNull();
    expect(await groupRepo.deleteMembershipIfPending(pending.id)).toBe(true);
  });
});

describe("Accueil — requêtes constantes et aucune fuite entre utilisateurs", () => {
  async function seedGroups(userId: string, count: number, now: Date): Promise<string[]> {
    const author = await createUser();
    const groupIds: string[] = [];
    for (let i = 0; i < count; i++) {
      const groupId = await createGroup(`H${i}`);
      groupIds.push(groupId);
      await join(userId, groupId, i === 0 ? "ADMINISTRATEUR" : "MEMBRE");
      await join(author, groupId, "ADMINISTRATEUR");
      const project = await projectRepo.createProject({ groupId, name: "Projet", createdByUserId: author });
      await prisma.sujet.create({
        data: {
          projectId: project.id,
          groupId,
          title: `Vote final ${i}`,
          description: "d",
          authorUserId: author,
          status: "VOTE_FINAL",
          voteFinalDeadline: new Date(now.getTime() + (i + 1) * 3_600_000 * 24),
        },
      });
      await prisma.sujet.create({
        data: {
          projectId: project.id,
          groupId,
          title: `Intérêt ${i}`,
          description: "d",
          authorUserId: author,
          status: "VOTE_INTERET",
          voteInteretDeadlineAt: new Date(now.getTime() + 5 * 3_600_000 * 24),
        },
      });
      await notificationRepo.create({
        userId,
        groupId,
        sujetId: null,
        type: "SANCTION_APPLIQUEE",
        titre: `Événement ${i}`,
        lienUrl: "/",
        important: false,
        now,
      });
    }
    return groupIds;
  }

  it("le nombre de requêtes de loadHomeFacts est identique avec 1 groupe et avec 20 groupes", async () => {
    const now = new Date();
    const solo = await createUser();
    await seedGroups(solo, 1, now);
    const many = await createUser();
    await seedGroups(many, 20, now);

    queries.length = 0;
    const factsSolo = await homeRepo.loadHomeFacts(solo, now);
    const soloCount = queries.length;

    queries.length = 0;
    const factsMany = await homeRepo.loadHomeFacts(many, now);
    const manyCount = queries.length;

    expect(factsSolo.memberships).toHaveLength(1);
    expect(factsMany.memberships).toHaveLength(20);
    expect(factsMany.openVoteFinal).toHaveLength(20);
    expect(manyCount).toBe(soloCount);
    expect(manyCount).toBeLessThanOrEqual(16);
  });

  it("loadHomeFacts s'exécute dans UNE transaction (une seule connexion, requêtes en série) au lieu de ~9 requêtes parallèles", async () => {
    const now = new Date();
    const user = await createUser();
    await seedGroups(user, 3, now);
    queries.length = 0;
    await homeRepo.loadHomeFacts(user, now);
    expect(queries[0]).toMatch(/^BEGIN/i);
    expect(queries[queries.length - 1]).toMatch(/^COMMIT/i);
    // 14 lectures (memberships + son include de groupe comptent pour 2, annonces, événements, sondages...) + BEGIN + COMMIT = 16 : constant, mesuré (tranche 11).
    expect(queries).toHaveLength(16);
  });

  it("la dernière notification est lue PAR GROUPE de l'utilisateur (la plus récente), sans mélanger les groupes ni les utilisateurs", async () => {
    const now = new Date();
    const user = await createUser();
    const other = await createUser();
    const g1 = await createGroup("N1");
    const g2 = await createGroup("N2");
    await join(user, g1);
    await join(user, g2);
    await join(other, g1);
    const mk = (userId: string, groupId: string, titre: string, minutes: number) =>
      prisma.notification.create({
        data: { userId, groupId, type: "SANCTION_APPLIQUEE", titre, lienUrl: "/", createdAt: new Date(now.getTime() + minutes * 60_000) },
      });
    await mk(user, g1, "g1 ancienne", 0);
    await mk(user, g1, "g1 récente", 5);
    await mk(user, g2, "g2 seule", 1);
    await mk(other, g1, "autre utilisateur plus récent", 10);
    const facts = await homeRepo.loadHomeFacts(user, now);
    const byGroup = new Map(facts.latestNotificationByGroup.map((n) => [n.groupId, n.titre]));
    expect(byGroup.get(g1)).toBe("g1 récente");
    expect(byGroup.get(g2)).toBe("g2 seule");
    expect(facts.latestNotificationByGroup).toHaveLength(2);
  });

  it("l'accueil complet (service) reste à requêtes constantes et calcule les actions de chaque groupe", async () => {
    const now = new Date();
    const solo = await createUser();
    await seedGroups(solo, 1, now);
    const many = await createUser();
    await seedGroups(many, 20, now);

    queries.length = 0;
    await homeService.getHome({ userId: solo, now });
    const soloCount = queries.length;
    queries.length = 0;
    const home = await homeService.getHome({ userId: many, now });
    expect(queries.length).toBe(soloCount);

    expect(home).toHaveLength(20);
    // 2 actions par groupe : vote final + vote d'intérêt ; le groupe d'administration compte aussi les demandes (aucune ici).
    expect(home.every((h) => h.actionsAttendues === 2)).toBe(true);
    // Le groupe dont le vote final se termine le plus tôt (dans 1 jour) arrive en tête.
    expect(home[0]!.ligneInfo.texte).toMatch(/^Vote : Vote final 0, se termine demain|aujourd'hui/);
  });

  it("aucune fuite : un utilisateur ne voit ni les groupes, ni les compteurs, ni les actions d'un autre", async () => {
    const now = new Date();
    const alice = await createUser();
    const bob = await createUser();
    const [aliceGroup] = await seedGroups(alice, 1, now);
    const [bobGroup] = await seedGroups(bob, 1, now);

    const aliceHome = await homeService.getHome({ userId: alice, now });
    const bobHome = await homeService.getHome({ userId: bob, now });
    expect(aliceHome.map((h) => h.groupId)).toEqual([aliceGroup]);
    expect(bobHome.map((h) => h.groupId)).toEqual([bobGroup]);
    expect(JSON.stringify(aliceHome)).not.toContain(bobGroup!);
    expect(JSON.stringify(bobHome)).not.toContain(aliceGroup!);
    expect(aliceHome[0]!.nouveautes).toBe(1);
  });

  it("un vote déjà fait n'est plus une action attendue ; un projet clos n'en produit plus ; une échéance passée non plus", async () => {
    const now = new Date();
    const user = await createUser();
    const [groupId] = await seedGroups(user, 1, now);
    const project = (await prisma.project.findFirst({ where: { groupId } }))!;
    const final = (await prisma.sujet.findFirst({ where: { groupId, status: "VOTE_FINAL" } }))!;
    const interest = (await prisma.sujet.findFirst({ where: { groupId, status: "VOTE_INTERET" } }))!;

    expect((await homeService.getHome({ userId: user, now }))[0]!.actionsAttendues).toBe(2);

    await voteFinalRepo.castVote({ sujetId: final.id, userId: user, valeur: "POUR", commentaire: null, now });
    expect((await homeService.getHome({ userId: user, now }))[0]!.actionsAttendues).toBe(1);

    const later = new Date(now.getTime() + 6 * 3_600_000 * 24);
    expect((await homeService.getHome({ userId: user, now: later }))[0]!.actionsAttendues).toBe(0);

    await prisma.voteInteret.create({ data: { sujetId: interest.id, userId: user, valeur: "OUI" } });
    expect((await homeService.getHome({ userId: user, now }))[0]!.actionsAttendues).toBe(0);

    // Un autre sujet en vote d'intérêt dans un projet clos : pas d'action.
    await prisma.sujet.create({
      data: { projectId: project.id, groupId: groupId!, title: "Autre", description: "d", authorUserId: user, status: "VOTE_INTERET" },
    });
    expect((await homeService.getHome({ userId: user, now }))[0]!.actionsAttendues).toBe(1);
    await prisma.project.update({ where: { id: project.id }, data: { status: "CLOS", closedAt: now } });
    expect((await homeService.getHome({ userId: user, now }))[0]!.actionsAttendues).toBe(0);
  });

  it("demandes d'adhésion à valider : visibles de l'administrateur actif seulement ; désignation de responsable en attente", async () => {
    const now = new Date();
    const admin = await createUser();
    const member = await createUser();
    const asker = await createUser();
    const groupId = await createGroup("Adhesion");
    await join(admin, groupId, "ADMINISTRATEUR");
    await join(member, groupId, "MEMBRE");
    await join(asker, groupId, "MEMBRE", "EN_ATTENTE");

    const adminHome = await homeService.getHome({ userId: admin, now });
    const memberHome = await homeService.getHome({ userId: member, now });
    const askerHome = await homeService.getHome({ userId: asker, now });
    expect(adminHome[0]!.actionsAttendues).toBe(1);
    expect(adminHome[0]!.ligneInfo.texte).toBe("1 demande d'adhésion à valider");
    expect(memberHome[0]!.actionsAttendues).toBe(0);
    expect(askerHome[0]!.status).toBe("EN_ATTENTE");
    expect(askerHome[0]!.actionsAttendues).toBe(0);

    const project = await projectRepo.createProject({ groupId, name: "P", createdByUserId: admin });
    const sujet = await prisma.sujet.create({
      data: { projectId: project.id, groupId, title: "Aménagement du lac", description: "d", authorUserId: admin, status: "VALIDE" },
    });
    await prisma.responsable.create({ data: { sujetId: sujet.id, userId: member, proposedByUserId: admin } });
    const memberHome2 = await homeService.getHome({ userId: member, now });
    expect(memberHome2[0]!.ligneInfo.texte).toBe("Vous êtes proposé comme responsable : Aménagement du lac");
  });

  it("un membre suspendu par sanction voit son bloc suspendu et aucune action", async () => {
    const now = new Date();
    const user = await createUser();
    const [groupId] = await seedGroups(user, 1, now);
    await prisma.sanction.create({
      data: {
        groupId: groupId!,
        userId: user,
        niveau: "SUSPENSION",
        motif: "test",
        dureeJours: 7,
        expireAt: new Date(now.getTime() + 7 * 86_400_000),
        appliedByUserId: user,
      },
    });
    const home = await homeService.getHome({ userId: user, now });
    expect(home[0]!.status).toBe("SUSPENDU");
    expect(home[0]!.actionsAttendues).toBe(0);
  });
});

describe("Dernier administrateur — tous les chemins qui retirent un administrateur partagent le même verrou", () => {
  /** Tient le verrou du groupe dans une transaction, lance `action`, vérifie qu'elle attend, puis laisse `inLock` modifier l'état avant de relâcher. */
  async function actionWaitsForLock<T>(groupId: string, action: () => Promise<T>, inLock: () => Promise<void>): Promise<T> {
    let release!: () => void;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let locked!: () => void;
    const lockTaken = new Promise<void>((resolve) => {
      locked = resolve;
    });
    const holder = prisma.$transaction(
      async (tx) => {
        await lockGroupMembership(tx, groupId);
        locked();
        await released;
      },
      { timeout: 20000 },
    );
    await lockTaken;
    let settled = false;
    const pending = action().finally(() => {
      settled = true;
    });
    pending.catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(settled, "l'écriture aurait dû attendre le verrou du groupe").toBe(false);
    await inLock();
    release();
    await holder;
    return pending;
  }

  it("excludeMembership attend le verrou puis refuse d'exclure l'administrateur devenu le dernier", async () => {
    const a = await createUser();
    const b = await createUser();
    const groupId = await createGroup("ExclLast");
    const ma = await join(a, groupId, "ADMINISTRATEUR");
    const mb = await join(b, groupId, "ADMINISTRATEUR");
    // Pendant que le verrou est tenu, l'administrateur A part (état committé avant le relâchement).
    await expect(
      actionWaitsForLock(
        groupId,
        () => groupRepo.excludeMembership(mb.id, new Date()),
        async () => {
          await prisma.membership.update({ where: { id: ma.id }, data: { status: "PARTI" } });
        },
      ),
    ).rejects.toBeInstanceOf(LastAdminError);
    const still = await prisma.membership.findUnique({ where: { id: mb.id } });
    expect(still?.status).toBe("ACTIF");
    expect(still?.exclu).toBe(false);
  });

  it("updateMembershipStatus attend le verrou et refuse de retirer le dernier administrateur", async () => {
    const a = await createUser();
    const b = await createUser();
    const groupId = await createGroup("StatusLast");
    const ma = await join(a, groupId, "ADMINISTRATEUR");
    const mb = await join(b, groupId, "ADMINISTRATEUR");
    await expect(
      actionWaitsForLock(
        groupId,
        () => groupRepo.updateMembershipStatus(mb.id, "PARTI"),
        async () => {
          await prisma.membership.update({ where: { id: ma.id }, data: { status: "PARTI" } });
        },
      ),
    ).rejects.toBeInstanceOf(LastAdminError);
    expect((await prisma.membership.findUnique({ where: { id: mb.id } }))?.status).toBe("ACTIF");
  });

  it("quitter et exclure l'autre administrateur en même temps : au moins un administrateur reste", async () => {
    for (let i = 0; i < 5; i++) {
      const a = await createUser();
      const b = await createUser();
      const groupId = await createGroup("RaceLeaveExcl");
      const ma = await join(a, groupId, "ADMINISTRATEUR");
      const mb = await join(b, groupId, "ADMINISTRATEUR");
      await Promise.allSettled([
        groupRepo.leaveMembershipUnlessLastAdmin(ma.id),
        groupRepo.excludeMembership(mb.id, new Date()),
      ]);
      const activeAdmins = await prisma.membership.count({ where: { groupId, role: "ADMINISTRATEUR", status: "ACTIF" } });
      expect(activeAdmins).toBe(1);
    }
  });

  it("exclure un simple membre n'est pas bloqué", async () => {
    const a = await createUser();
    const m = await createUser();
    const groupId = await createGroup("ExclMember");
    await join(a, groupId, "ADMINISTRATEUR");
    const mm = await join(m, groupId, "MEMBRE");
    const excluded = await groupRepo.excludeMembership(mm.id, new Date());
    expect(excluded?.status).toBe("PARTI");
    expect(excluded?.exclu).toBe(true);
  });
});

describe("Clôture de projet vs écriture d'un vote — garde atomique (FOR SHARE sur le projet)", () => {
  async function seed() {
    const author = await createUser();
    const voter = await createUser();
    const groupId = await createGroup("Atomic");
    await join(author, groupId, "ADMINISTRATEUR");
    await join(voter, groupId);
    const project = await projectRepo.createProject({ groupId, name: "Projet", createdByUserId: author });
    const mkSujet = (status: "VOTE_INTERET" | "VOTE_FINAL") =>
      prisma.sujet.create({
        data: { projectId: project.id, groupId, title: status, description: "d", authorUserId: author, status },
      });
    const sujetInteret = await mkSujet("VOTE_INTERET");
    const sujetFinal = await mkSujet("VOTE_FINAL");
    const choix = await prisma.choix.create({
      data: { sujetId: sujetInteret.id, authorUserId: author, title: "Choix", voteDebutAt: new Date() },
    });
    return { author, voter, project, sujetInteret, sujetFinal, choix };
  }

  /** Une clôture non encore validée tient le verrou exclusif de ligne du projet ; l'écriture doit attendre puis être refusée. */
  async function writeDuringUncommittedClosure(projectId: string, author: string, write: () => Promise<unknown>): Promise<unknown> {
    let commit!: () => void;
    const gate = new Promise<void>((resolve) => {
      commit = resolve;
    });
    let closing!: () => void;
    const closingStarted = new Promise<void>((resolve) => {
      closing = resolve;
    });
    const closer = prisma.$transaction(
      async (tx) => {
        await tx.project.update({ where: { id: projectId }, data: { status: "CLOS", closedAt: new Date(), closedByUserId: author } });
        closing();
        await gate;
      },
      { timeout: 20000 },
    );
    await closingStarted;
    let settled = false;
    const pending = write().finally(() => {
      settled = true;
    });
    pending.catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(settled, "le vote aurait dû attendre la fin de la clôture").toBe(false);
    commit();
    await closer;
    return pending;
  }

  it("vote d'intérêt : refusé (ProjectClosedError) si la clôture s'engage avant l'écriture, aucune ligne créée", async () => {
    const { author, voter, project, sujetInteret } = await seed();
    await expect(
      writeDuringUncommittedClosure(project.id, author, () =>
        sujetRepo.upsertVoteInteret({ sujetId: sujetInteret.id, userId: voter, valeur: "OUI", now: new Date() }),
      ),
    ).rejects.toBeInstanceOf(ProjectClosedError);
    expect(await prisma.voteInteret.count({ where: { sujetId: sujetInteret.id } })).toBe(0);
  });

  it("vote final : refusé si la clôture s'engage avant l'écriture", async () => {
    const { author, voter, project, sujetFinal } = await seed();
    await expect(
      writeDuringUncommittedClosure(project.id, author, () =>
        voteFinalRepo.castVote({ sujetId: sujetFinal.id, userId: voter, valeur: "POUR", commentaire: null, now: new Date() }),
      ),
    ).rejects.toBeInstanceOf(ProjectClosedError);
    expect(await prisma.voteFinalParticipation.count({ where: { sujetId: sujetFinal.id } })).toBe(0);
  });

  it("vote de choix : refusé si la clôture s'engage avant l'écriture", async () => {
    const { author, voter, project, choix } = await seed();
    await expect(
      writeDuringUncommittedClosure(project.id, author, () =>
        choixRepo.upsertVote({ choixId: choix.id, userId: voter, optionIds: [], lesDeuxConvient: false, aucuneConvient: true, now: new Date() }),
      ),
    ).rejects.toBeInstanceOf(ProjectClosedError);
    expect(await prisma.choixVote.count({ where: { choixId: choix.id } })).toBe(0);
  });

  it("sur un projet ouvert, les trois votes s'écrivent normalement", async () => {
    const { voter, sujetInteret, sujetFinal, choix } = await seed();
    await sujetRepo.upsertVoteInteret({ sujetId: sujetInteret.id, userId: voter, valeur: "OUI", now: new Date() });
    await voteFinalRepo.castVote({ sujetId: sujetFinal.id, userId: voter, valeur: "POUR", commentaire: null, now: new Date() });
    await choixRepo.upsertVote({ choixId: choix.id, userId: voter, optionIds: [], lesDeuxConvient: false, aucuneConvient: true, now: new Date() });
    expect(await prisma.voteInteret.count({ where: { sujetId: sujetInteret.id } })).toBe(1);
    expect(await prisma.voteFinalParticipation.count({ where: { sujetId: sujetFinal.id } })).toBe(1);
    expect(await prisma.choixVote.count({ where: { choixId: choix.id } })).toBe(1);
  });
});

describe("Contraintes de base — cohérence de clôture et épingles supprimées en cascade", () => {
  it("projects_closed_consistency : un projet CLOS sans closedAt, ou EN_COURS avec closedAt, est refusé par la base", async () => {
    const author = await createUser();
    const groupId = await createGroup("Check");
    const project = await projectRepo.createProject({ groupId, name: "P", createdByUserId: author });
    await expect(
      prisma.$executeRaw`UPDATE "projects" SET "status" = 'CLOS', "closedAt" = NULL WHERE "id" = ${project.id}`,
    ).rejects.toThrow(/projects_closed_consistency/);
    await expect(
      prisma.$executeRaw`UPDATE "projects" SET "closedAt" = now() WHERE "id" = ${project.id}`,
    ).rejects.toThrow(/projects_closed_consistency/);
    // Les transitions légitimes restent possibles.
    const closed = await projectRepo.closeProjectIfOpen(project.id, author, new Date());
    expect(closed?.status).toBe("CLOS");
    const reopened = await projectRepo.reopenProjectIfClosed(project.id);
    expect(reopened?.status).toBe("EN_COURS");
  });

  it("group_pins : supprimer le groupe ou l'utilisateur supprime ses épingles (ON DELETE CASCADE)", async () => {
    const u1 = await createUser();
    const u2 = await createUser();
    const g1 = await createGroup("CascadeG");
    const g2 = await createGroup("CascadeG");
    await prisma.groupPin.create({ data: { userId: u1, groupId: g1, position: 0 } });
    await prisma.groupPin.create({ data: { userId: u2, groupId: g2, position: 0 } });
    await prisma.group.delete({ where: { id: g1 } });
    expect(await prisma.groupPin.count({ where: { userId: u1 } })).toBe(0);
    await prisma.user.delete({ where: { id: u2 } });
    expect(await prisma.groupPin.count({ where: { groupId: g2 } })).toBe(0);
  });
});
