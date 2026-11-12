import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { createDataExportService, EXPORT_MAX_DOWNLOADS, type DirectMailPort } from "../src/domain/dataExportService";
import { createPrismaAuthRepo } from "../src/repositories/prismaAuthRepo";
import { createPrismaExportCollector } from "../src/repositories/prismaExportCollector";
import { createPrismaExportRepo } from "../src/repositories/prismaExportRepo";

const prisma = new PrismaClient();
afterAll(async () => {
  await prisma.$disconnect();
});
const KEY = "test-key-0123456789abcdef0123456789";

async function seed() {
  const tag = randomUUID().slice(0, 8);
  const me = await prisma.user.create({ data: { email: `me-${tag}@example.test`, name: `Marie Moi ${tag}` } });
  const other = await prisma.user.create({ data: { email: `other-${tag}@example.test`, name: `Intrus Autrui ${tag}` } });
  const group = await prisma.group.create({ data: { name: `Groupe ${tag}` } });
  await prisma.membership.createMany({ data: [{ userId: me.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" }, { userId: other.id, groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" }] });
  const project = await prisma.project.create({ data: { groupId: group.id, name: "P", createdByUserId: other.id } });
  const sujet = await prisma.sujet.create({ data: { projectId: project.id, groupId: group.id, title: "Sujet d'autrui", description: "d", authorUserId: other.id } });
  await prisma.argument.create({ data: { sujetId: sujet.id, authorUserId: me.id, orientation: "POUR", text: `MON-ARGUMENT-${tag}` } });
  await prisma.argument.create({ data: { sujetId: sujet.id, authorUserId: other.id, orientation: "CONTRE", text: `ARGUMENT-D-AUTRUI-${tag}` } });
  await prisma.voteInteret.create({ data: { sujetId: sujet.id, userId: me.id, valeur: "OUI" } });
  await prisma.voteFinalParticipation.create({ data: { sujetId: sujet.id, userId: me.id, envelope: `v1.deadbeef.ENVELOPPESECRETE${tag}.BBBB.CCCC` } });
  // Sondage anonyme : participation chiffree ; sondage nominatif : reponse en clair.
  const anon = await prisma.poll.create({ data: { groupId: group.id, createdByUserId: other.id, question: `Anonyme ${tag}`, format: "CHOIX", anonyme: true, endsAt: new Date(Date.now() + 1e9) } });
  const anonOpt = await prisma.pollOption.create({ data: { pollId: anon.id, position: 0, label: "A" } });
  await prisma.pollParticipation.create({ data: { pollId: anon.id, userId: me.id, envelope: `p1.deadbeef.ENVANONYME${tag}.BBBB.CCCC` } });
  const nominative = await prisma.poll.create({ data: { groupId: group.id, createdByUserId: me.id, question: `Nominatif ${tag}`, format: "CHOIX", anonyme: false, endsAt: new Date(Date.now() + 1e9) } });
  const nomOpt = await prisma.pollOption.create({ data: { pollId: nominative.id, position: 0, label: "Option nominative" } });
  await prisma.pollAnswer.create({ data: { pollId: nominative.id, userId: me.id, optionId: nomOpt.id, value: "OUI" } });
  void anonOpt;
  await prisma.sanction.create({ data: { groupId: group.id, userId: me.id, niveau: "AVERTISSEMENT", motif: `MOTIF-SANCTION-${tag}`, appliedByUserId: other.id } });
  await prisma.signalement.create({ data: { contentType: "ARGUMENT", contentId: randomUUID(), groupId: group.id, reporterUserId: me.id, motif: "INSULTE", commentaire: `MON-SIGNALEMENT-${tag}` } });
  await prisma.groupPin.create({ data: { userId: me.id, groupId: group.id, position: 0 } });
  const theirArg = await prisma.argument.findFirstOrThrow({ where: { authorUserId: other.id, sujetId: sujet.id } });
  await prisma.argumentReaction.create({ data: { argumentId: theirArg.id, userId: me.id, type: "D_ACCORD", camp: "POUR" } });
  await prisma.announcement.create({ data: { groupId: group.id, createdByUserId: me.id, titre: `Annonce ${tag}`, texte: "Texte", publishAt: new Date() } });
  return { me, other, tag };
}

function build(sent: Array<{ to: string; text: string }>) {
  const mail: DirectMailPort = { send: async (m) => void sent.push({ to: m.to, text: m.text }) };
  const authRepo = createPrismaAuthRepo(prisma);
  const jobs: string[] = [];
  const service = createDataExportService({ repo: createPrismaExportRepo(prisma), collector: createPrismaExportCollector(prisma), authRepo, mail, scheduler: { enqueuePrepare: async (id) => void jobs.push(id) }, serverKey: KEY, webBaseUrl: "https://app.example.test" });
  return { service, jobs };
}

describe("export de donnees sur Postgres reel", () => {
  it("contient les donnees de la personne ; aucun vote secret, aucune enveloppe, aucune donnee d'autrui", async () => {
    const { me, other, tag } = await seed();
    const sent: Array<{ to: string; text: string }> = [];
    const { service } = build(sent);
    const now = new Date();
    const r = await service.request({ userId: me.id, now });
    expect(r.ok).toBe(true);
    const id = (await service.status({ userId: me.id, now })).id!;
    expect(await service.prepare({ exportId: id, now })).toBe(true);
    const token = /telechargement\/([A-Za-z0-9_-]+)/.exec(sent[0]!.text)![1]!;
    const file = await service.download({ token, file: "donnees", now });
    expect(file).not.toBeNull();
    const json = file!.body;
    // contenu de la personne
    expect(json).toContain(`MON-ARGUMENT-${tag}`);
    expect(json).toContain(`me-${tag}@example.test`);
    expect(json).toContain(`Marie Moi ${tag}`);
    expect(json).toContain(`Annonce ${tag}`);
    expect(json).toContain(`Nominatif ${tag}`);
    expect(json).toContain("Option nominative");
    // rubriques completees : sanctions recues (avec motif, sans auteur), signalements emis, epingles, reactions
    expect(json).toContain(`MOTIF-SANCTION-${tag}`);
    expect(json).toContain(`MON-SIGNALEMENT-${tag}`);
    expect(json).toContain("groupesEpingles");
    expect(json).toContain("D_ACCORD");
    expect(json).toContain("rubriquesTronquees");
    expect(JSON.parse(json).rubriquesTronquees).toEqual([]);
    // jamais de vote secret ni d'enveloppe
    expect(json).not.toContain(`ENVELOPPESECRETE${tag}`);
    expect(json).not.toContain(`ENVANONYME${tag}`);
    expect(json).not.toContain(`Anonyme ${tag}`);
    expect(json).not.toMatch(/voteInteret|voteFinal|enveloppe|envelope|bulletin|ballot/i);
    // jamais de donnee d'autrui
    expect(json).not.toContain(`ARGUMENT-D-AUTRUI-${tag}`);
    expect(json).not.toContain(`Intrus Autrui ${tag}`);
    expect(json).not.toContain(`other-${tag}@example.test`);
    expect(json).not.toContain(other.id);
    expect(() => JSON.parse(json)).not.toThrow();
    // le jeton n'est jamais stocke en clair
    const stored = await prisma.dataExport.findFirstOrThrow({ where: { userId: me.id } });
    expect(JSON.stringify({ ...stored, payload: undefined })).not.toContain(token);
    expect(stored.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("30 telechargements simultanes : au plus 10 reussissent ; une seule demande active en parallele", async () => {
    const { me } = await seed();
    const sent: Array<{ to: string; text: string }> = [];
    const { service } = build(sent);
    const now = new Date();
    const attempts = await Promise.all(Array.from({ length: 6 }, () => service.request({ userId: me.id, now })));
    expect(attempts.filter((a) => a.ok)).toHaveLength(1);
    const id = (await service.status({ userId: me.id, now })).id!;
    await service.prepare({ exportId: id, now });
    const token = /telechargement\/([A-Za-z0-9_-]+)/.exec(sent[0]!.text)![1]!;
    const results = await Promise.all(Array.from({ length: 30 }, () => service.download({ token, file: "donnees", now })));
    expect(results.filter((x) => x !== null)).toHaveLength(EXPORT_MAX_DOWNLOADS);
  });

  it("deux preparations simultanees : un seul e-mail ; expiration et purge", async () => {
    const { me } = await seed();
    const sent: Array<{ to: string; text: string }> = [];
    const { service } = build(sent);
    const now = new Date();
    await service.request({ userId: me.id, now });
    const id = (await service.status({ userId: me.id, now })).id!;
    await Promise.all([service.prepare({ exportId: id, now }), service.prepare({ exportId: id, now })]);
    expect(sent).toHaveLength(1);
    const later = new Date(now.getTime() + 8 * 86_400_000);
    await service.sweep(later);
    const row = await prisma.dataExport.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: "EXPIREE", payload: null, tokenHash: null });
  });
});

import { capBundle } from "../src/repositories/prismaExportCollector";

describe("troncature signalee", () => {
  it("une rubrique au-dela de la borne est coupee ET nommee dans rubriquesTronquees", () => {
    const out = capBundle({ a: [1, 2, 3, 4], b: { c: [1, 2], d: [1, 2, 3] }, e: "x" }, 3);
    expect(out.a).toEqual([1, 2, 3]);
    expect(out.b.d).toEqual([1, 2, 3]);
    expect(out.rubriquesTronquees).toEqual(["a"]);
    expect(out.limiteParRubrique).toBe(3);
    expect(capBundle({ a: [1] }, 3).rubriquesTronquees).toEqual([]);
  });
});
