import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { neutralErrors, runSweepSteps } from "../src/lib/accountQueue";
import { purgeExpiredAuthRequests } from "../src/repositories/prismaAuthRequestPurge";

const prisma = new PrismaClient();
afterAll(async () => {
  await prisma.$disconnect();
});

function captureErrors() {
  const logs: string[] = [];
  const spy = console.error;
  console.error = (...a: unknown[]) => void logs.push(a.map(String).join(" "));
  return { logs, restore: () => (console.error = spy) };
}

describe("balayage planifie du compte : etapes isolees", () => {
  it("la suppression des comptes passe EN PREMIER ; l'echec d'une etape n'empeche pas les suivantes ; seul le nom du type d'erreur est journalise", async () => {
    const order: string[] = [];
    const cap = captureErrors();
    try {
      const failed = await runSweepSteps(
        [
          { label: "suppression des comptes", run: async () => void order.push("suppression") },
          { label: "exports", run: async () => { throw Object.assign(new Error("550 5.1.1 <victime@example.test> rejected"), { name: "SmtpError" }); } },
          { label: "purges", run: async () => void order.push("purges") },
        ],
        new Date(),
      );
      expect(failed).toEqual(["exports"]);
    } finally {
      cap.restore();
    }
    expect(order).toEqual(["suppression", "purges"]);
    expect(cap.logs.join("\n")).toContain("SmtpError");
    expect(cap.logs.join("\n")).not.toContain("victime@example.test");
  });
  it("une etape de suppression en echec ne bloque pas les exports (ordre inverse de gravite)", async () => {
    const ran: string[] = [];
    const cap = captureErrors();
    try {
      const failed = await runSweepSteps([{ label: "suppression", run: async () => { throw new Error("boom"); } }, { label: "exports", run: async () => void ran.push("exports") }], new Date());
      expect(failed).toEqual(["suppression"]);
    } finally {
      cap.restore();
    }
    expect(ran).toEqual(["exports"]);
  });
  it("neutralErrors : erreur neutre (code seul), type journalise, message jamais", async () => {
    const cap = captureErrors();
    let thrown: unknown;
    try {
      await neutralErrors("EXPORT_PREPARE_FAILED", async () => { throw new TypeError("adresse secrete@example.test"); });
    } catch (e) {
      thrown = e;
    } finally {
      cap.restore();
    }
    expect((thrown as Error).message).toBe("EXPORT_PREPARE_FAILED");
    expect(cap.logs.join("\n")).toContain("TypeError");
    expect(cap.logs.join("\n")).not.toContain("secrete@example.test");
  });
});

describe("purge des demandes de connexion expirees", () => {
  it("supprime celles expirees depuis plus de 24 h, garde les autres", async () => {
    const tag = Date.now().toString(36);
    const now = new Date();
    const old = new Date(now.getTime() - 3 * 86_400_000);
    await prisma.authRequest.create({ data: { email: `purge-old-${tag}@example.test`, codeHash: "a".repeat(64), linkTokenHash: `old-${tag}`, expiresAt: old, createdAt: old } });
    await prisma.authRequest.create({ data: { email: `purge-new-${tag}@example.test`, codeHash: "b".repeat(64), linkTokenHash: `new-${tag}`, expiresAt: new Date(now.getTime() + 600_000) } });
    expect(await purgeExpiredAuthRequests(prisma, now)).toBeGreaterThanOrEqual(1);
    expect(await prisma.authRequest.count({ where: { email: `purge-old-${tag}@example.test` } })).toBe(0);
    expect(await prisma.authRequest.count({ where: { email: `purge-new-${tag}@example.test` } })).toBe(1);
  });
});
