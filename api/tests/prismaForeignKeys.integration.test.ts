import "dotenv/config";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";

/**
 * Integrite referentielle (tranche 14) : toute colonne `*UserId` / `userId` est liee a users(id) ; la politique ON DELETE
 * est celle de doc/integrite-referentielle.md ; la migration de validation ne valide que les contraintes SANS orphelin.
 */
const prisma = new PrismaClient();
afterAll(async () => {
  await prisma.$disconnect();
});

interface ColumnRow {
  table_name: string;
  column_name: string;
  fk: string | null;
  ondelete: string | null;
  indexed: boolean;
}

async function userColumns(): Promise<ColumnRow[]> {
  return prisma.$queryRawUnsafe<ColumnRow[]>(`
    SELECT c.table_name, c.column_name,
      (SELECT k.conname FROM pg_constraint k JOIN pg_class r ON r.oid = k.conrelid JOIN pg_attribute a ON a.attrelid = r.oid AND a.attnum = k.conkey[1]
        WHERE k.contype = 'f' AND k.confrelid = 'users'::regclass AND r.relname = c.table_name AND a.attname = c.column_name LIMIT 1) AS fk,
      (SELECT k.confdeltype::text FROM pg_constraint k JOIN pg_class r ON r.oid = k.conrelid JOIN pg_attribute a ON a.attrelid = r.oid AND a.attnum = k.conkey[1]
        WHERE k.contype = 'f' AND k.confrelid = 'users'::regclass AND r.relname = c.table_name AND a.attname = c.column_name LIMIT 1) AS ondelete,
      EXISTS (SELECT 1 FROM pg_index i JOIN pg_class r ON r.oid = i.indrelid JOIN pg_attribute a ON a.attrelid = r.oid AND a.attnum = i.indkey[0]
        WHERE r.relname = c.table_name AND a.attname = c.column_name) AS indexed
    FROM information_schema.columns c
    JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
    WHERE c.table_schema = 'public' AND c.column_name ILIKE '%userid' AND c.table_name <> 'users'
    ORDER BY 1, 2`);
}

describe("cles etrangeres vers users", () => {
  it("INVENTAIRE : chaque colonne *UserId a une cle etrangere et un index en tete (sauf le vote final, traite a part)", async () => {
    const rows = await userColumns();
    expect(rows.length).toBeGreaterThanOrEqual(60);
    const unbound = rows.filter((r) => r.fk === null && r.table_name !== "votes_finaux").map((r) => `${r.table_name}.${r.column_name}`);
    expect(unbound).toEqual([]);
    const unindexed = rows.filter((r) => !r.indexed && r.table_name !== "votes_finaux").map((r) => `${r.table_name}.${r.column_name}`);
    expect(unindexed).toEqual([]);
  });

  it("TOUTE cle etrangere du schema public a un index dont la premiere colonne est la sienne", async () => {
    const rows = await prisma.$queryRawUnsafe<Array<{ conname: string }>>(`
      SELECT k.conname FROM pg_constraint k JOIN pg_class r ON r.oid = k.conrelid JOIN pg_namespace n ON n.oid = r.relnamespace AND n.nspname = 'public'
      WHERE k.contype = 'f' AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = r.oid AND (i.indkey::int2[])[0:array_length(k.conkey, 1) - 1] = k.conkey)`);
    expect(rows.map((r) => r.conname)).toEqual([]);
  });

  it("politique ON DELETE : SET NULL pour les colonnes nullables de moderation/cloture, CASCADE pour les donnees derivees, RESTRICT pour les auteurs", async () => {
    const rows = new Map((await userColumns()).map((r) => [`${r.table_name}.${r.column_name}`, r.ondelete]));
    // 'n' = SET NULL, 'c' = CASCADE, 'r' = RESTRICT, 'a' = NO ACTION (Prisma n'en emet pas)
    for (const k of ["arguments.masqueByUserId", "problemes.closedByUserId", "projects.closedByUserId", "signalements.traiteByUserId", "sanctions.contestationExamineByUserId"]) {
      expect(rows.get(k), k).toBe("n");
    }
    for (const k of ["sujet_avis.userId", "votes_interet.userId", "argument_reactions.userId", "tache_aides.userId", "choix_votes.userId"]) {
      expect(rows.get(k), k).toBe("c");
    }
    for (const k of ["arguments.authorUserId", "sujets.authorUserId", "sanctions.userId", "moderation_journal_entries.authorUserId", "projects.createdByUserId"]) {
      expect(rows.get(k), k).toBe("r");
    }
  });

  it("un orphelin est REFUSE a l'ecriture (nouvelle ligne), meme sur une contrainte posee NOT VALID", async () => {
    const group = await prisma.group.create({ data: { name: `FK-${randomUUID().slice(0, 6)}` } });
    await expect(
      prisma.$executeRawUnsafe(
        `INSERT INTO projects (id, "groupId", name, "createdByUserId") VALUES ($1, $2, 'p', $3)`,
        randomUUID(),
        group.id,
        randomUUID(),
      ),
    ).rejects.toThrow(/23503|foreign key|cl. .trang.re/i);
  });

  it("supprimer un utilisateur : RESTRICT si auteur, CASCADE sur ses donnees derivees", async () => {
    const author = await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, name: "A" } });
    const group = await prisma.group.create({ data: { name: `FK-${randomUUID().slice(0, 6)}` } });
    const project = await prisma.project.create({ data: { groupId: group.id, name: "P", createdByUserId: author.id } });
    await expect(prisma.user.delete({ where: { id: author.id } })).rejects.toThrow();
    await prisma.project.delete({ where: { id: project.id } });
    await prisma.user.delete({ where: { id: author.id } });
    expect(await prisma.user.findUnique({ where: { id: author.id } })).toBeNull();
  });

  it("la migration de validation ne valide que les contraintes SANS orphelin, et ne supprime rien", async () => {
    const sql = readFileSync(path.resolve(__dirname, "../prisma/migrations/20261024100100_slice14_cles_etrangeres_validation/migration.sql"), "utf8");
    const owner = await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, name: "O" } });
    const group = await prisma.group.create({ data: { name: `FK-${randomUUID().slice(0, 6)}` } });
    const ghost = randomUUID();
    const projectId = randomUUID();
    await prisma.project.create({ data: { id: projectId, groupId: group.id, name: "P", createdByUserId: owner.id } });
    const state = async () =>
      (await prisma.$queryRawUnsafe<Array<{ convalidated: boolean }>>(`SELECT convalidated FROM pg_constraint WHERE conname = 'projects_closedByUserId_fkey'`))[0]!.convalidated;
    try {
      // Etat « donnees existantes » : contrainte NOT VALID + une ligne orpheline posee AVANT la contrainte.
      await prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`ALTER TABLE projects DROP CONSTRAINT "projects_closedByUserId_fkey"`);
        await tx.$executeRawUnsafe(`UPDATE projects SET "closedByUserId" = '${ghost}', "closedAt" = now(), status = 'CLOS' WHERE id = '${projectId}'`);
        await tx.$executeRawUnsafe(
          `ALTER TABLE projects ADD CONSTRAINT "projects_closedByUserId_fkey" FOREIGN KEY ("closedByUserId") REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE NOT VALID`,
        );
        await tx.$executeRawUnsafe(sql);
        const [row] = await tx.$queryRawUnsafe<Array<{ convalidated: boolean }>>(`SELECT convalidated FROM pg_constraint WHERE conname = 'projects_closedByUserId_fkey'`);
        expect(row!.convalidated).toBe(false); // orphelin : laissee NOT VALID, ligne intacte
        const [kept] = await tx.$queryRawUnsafe<Array<{ n: number }>>(`SELECT count(*)::int AS n FROM projects WHERE id = '${projectId}' AND "closedByUserId" = '${ghost}'`);
        expect(kept!.n).toBe(1);
        // Apres correction de l'orphelin : la meme migration valide.
        await tx.$executeRawUnsafe(`UPDATE projects SET "closedByUserId" = NULL, "closedAt" = now() WHERE id = '${projectId}'`);
        await tx.$executeRawUnsafe(sql);
        const [row2] = await tx.$queryRawUnsafe<Array<{ convalidated: boolean }>>(`SELECT convalidated FROM pg_constraint WHERE conname = 'projects_closedByUserId_fkey'`);
        expect(row2!.convalidated).toBe(true);
        throw new Error("ROLLBACK");
      });
    } catch (e) {
      if (!(e instanceof Error) || e.message !== "ROLLBACK") throw e;
    }
    expect(await state()).toBe(true);
  });
});
