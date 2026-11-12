import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import PgBoss from "pg-boss";
import { afterAll, describe, expect, it } from "vitest";
import { createAccountDeletionService, DELETION_DELAY_MS } from "../src/domain/accountDeletionService";
import { createEmailChangeService } from "../src/domain/emailChangeService";
import { createSessionService } from "../src/domain/sessionService";
import { createPrismaEmailChangeRepo } from "../src/repositories/prismaAccountRepos";
import { createPrismaAccountDeletionRepo } from "../src/repositories/prismaAccountDeletionRepo";
import { createPrismaAuthRepo } from "../src/repositories/prismaAuthRepo";
import { createPrismaSessionRepo } from "../src/repositories/prismaSessionRepo";

/**
 * Changement d'adresse PUIS suppression du compte : l'ANCIENNE adresse ne reste nulle part (public + pgboss), parce qu'elle est purgee a la bascule
 * (connexions et e-mails de l'ancienne adresse), sans jamais toucher a une autre adresse (egalite exacte, pas de sous-chaine).
 */
const prisma = new PrismaClient();
afterAll(async () => {
  await prisma.$disconnect();
});

async function scan(needle: string): Promise<string[]> {
  const cols = await prisma.$queryRaw<Array<{ table_schema: string; table_name: string; column_name: string }>>`
    SELECT table_schema, table_name, column_name FROM information_schema.columns
    WHERE table_schema IN ('public', 'pgboss') AND data_type IN ('text', 'character varying', 'json', 'jsonb', 'ARRAY', 'USER-DEFINED')
      AND table_name IN (SELECT table_name FROM information_schema.tables WHERE table_type = 'BASE TABLE')`;
  const hits: string[] = [];
  // Occurrence en MOT ENTIER : une adresse voisine qui contient celle-ci comme sous-chaine (xancienne-...) n'est pas une trace de cette adresse.
  const escaped = needle.replace(/[.*+?^${}()|[\]\\-]/g, (ch) => "\\" + ch);
  const pattern = `(^|[^a-z0-9._%+-])${escaped}($|[^a-z0-9_-])`;
  for (const c of cols) {
    const rows = await prisma.$queryRawUnsafe<Array<{ n: number }>>(`SELECT count(*)::int AS n FROM "${c.table_schema}"."${c.table_name}" WHERE "${c.column_name}"::text ~* $1`, pattern);
    if ((rows[0]?.n ?? 0) > 0) hits.push(`${c.table_schema}.${c.table_name}.${c.column_name}`);
  }
  return hits;
}

describe("ancienne adresse apres changement puis suppression (Postgres, pg-boss reel)", () => {
  it("scan complet public + pgboss : 0 occurrence de l'ancienne adresse ; les taches d'une adresse voisine restent", { timeout: 120_000 }, async () => {
    const boss = new PgBoss({ connectionString: process.env.DATABASE_URL! });
    boss.on("error", () => undefined);
    await boss.start();
    try {
      const tag = randomUUID().replace(/-/g, "").slice(0, 10);
      const oldEmail = `ancienne-${tag}@example.test`;
      const newEmail = `nouvelle-${tag}@example.test`;
      const neighbour = `xancienne-${tag}@example.test`; // contient l'ancienne adresse comme sous-chaine
      const user = await prisma.user.create({ data: { email: oldEmail, name: `Personne ${tag}` } });
      const now = new Date();
      // Sous l'ancienne adresse : une connexion (demande de code) et deux e-mails empiles (code de connexion, acceptation dans un groupe)
      await prisma.authRequest.create({ data: { email: oldEmail, codeHash: "a".repeat(64), linkTokenHash: `l-${tag}`, expiresAt: new Date(now.getTime() + 600_000) } });
      await prisma.authRequest.create({ data: { email: neighbour, codeHash: "b".repeat(64), linkTokenHash: `n-${tag}`, expiresAt: new Date(now.getTime() + 600_000) } });
      await boss.send("send-email", { to: oldEmail, code: "123456", linkUrl: "http://x/y", invitedGroupName: null });
      await boss.send("send-notification-email", { to: oldEmail.toUpperCase(), subject: "Votre demande est acceptée", text: "Bienvenue", html: "<p>Bienvenue</p>" });
      const kept = await boss.send("send-notification-email", { to: neighbour, subject: "Autre personne", text: "t", html: "<p>t</p>" });

      // Changement d'adresse
      const authRepo = createPrismaAuthRepo(prisma);
      const sessionService = createSessionService({ repo: createPrismaSessionRepo(prisma), serverKey: "test-key-0123456789abcdef0123456789" });
      const sent: Array<{ to: string; text: string }> = [];
      const change = createEmailChangeService({ repo: createPrismaEmailChangeRepo(prisma), authRepo, mail: { send: async (m) => void sent.push({ to: m.to, text: m.text }) }, serverKey: "test-key-0123456789abcdef0123456789", sessions: sessionService });
      expect((await change.request({ userId: user.id, newEmail, now })).ok).toBe(true);
      const code = /confirmer : (\d{6})/.exec(sent.find((m) => m.to === newEmail)!.text)![1]!;
      expect((await change.confirm({ userId: user.id, code, now })).ok).toBe(true);

      // Des la bascule : plus aucune trace de l'ancienne adresse (hors historique du compte lui-meme : aucun)
      expect(await scan(oldEmail)).toEqual([]);
      // la tache d'une adresse voisine (sous-chaine) est intacte
      const still = await prisma.$queryRawUnsafe<Array<{ n: number }>>("SELECT count(*)::int AS n FROM pgboss.job WHERE id = $1::uuid", kept);
      expect(still[0]?.n).toBe(1);
      expect(await prisma.authRequest.count({ where: { email: neighbour } })).toBe(1);

      // Suppression du compte
      await prisma.user.update({ where: { id: user.id }, data: { deletionRequestedAt: new Date(now.getTime() - DELETION_DELAY_MS - 1000) } });
      const deletion = createAccountDeletionService({ repo: createPrismaAccountDeletionRepo(prisma), authRepo, sessionService, mail: { send: async () => undefined } });
      expect(await deletion.execute({ userId: user.id, now: new Date() })).toBe(true);
      expect(await scan(oldEmail)).toEqual([]);
      expect(await scan(newEmail)).toEqual([]);
      expect(await scan(`Personne ${tag}`)).toEqual([]);
    } finally {
      await boss.stop({ graceful: false, timeout: 2000 });
    }
  });
});
