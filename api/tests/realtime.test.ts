import { randomUUID } from "node:crypto";
import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";
import { dispatchToUser, countConnectionsForUser } from "../src/lib/sseHub";
import { registerRealtimeRoutes } from "../src/routes/realtime";
import type { AppEnv } from "../src/types";

/**
 * Tests de `routes/realtime.ts` (tranche 6, Bug #2 du feedback d'itération
 * 1 : zéro test automatisé ne couvrait cette route). Une requête SSE réelle
 * ne se termine jamais d'elle-même : on ouvre le flux via `app.request`,
 * on lit le premier événement ("ready") pour confirmer l'enregistrement,
 * puis on simule la déconnexion du client en annulant le `ReadableStream`
 * de la réponse (`response.body.cancel()`), ce qui déclenche exactement le
 * même chemin que la fermeture réelle d'un onglet côté navigateur (Hono
 * appelle `onAbort` sur l'annulation du flux de sortie — voir
 * `node_modules/hono/dist/utils/stream.js`).
 */
function buildAppAs(userId: string | null) {
  const app = new OpenAPIHono<AppEnv>();
  app.use("*", async (c, next) => {
    c.set("userId", userId);
    await next();
  });
  // Session toujours valable (la revérification à chaque battement est testée dans sseSessionClose.test.ts).
  registerRealtimeRoutes(app, { sessionService: { isActive: async () => true } as never });
  return app;
}

async function readOneEvent(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<string> {
  const { value } = await reader.read();
  return new TextDecoder().decode(value);
}

describe("GET /evenements/flux — connexion/déconnexion SSE", () => {
  it("401 sans session (requireAuth)", async () => {
    const app = buildAppAs(null);
    const res = await app.request("/evenements/flux");
    expect(res.status).toBe(401);
  });

  it("enregistre une connexion pour le userId authentifié, puis la désenregistre à la déconnexion (pas de fuite)", async () => {
    const userId = randomUUID();
    const app = buildAppAs(userId);

    expect(countConnectionsForUser(userId)).toBe(0);

    const res = await app.request("/evenements/flux");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");

    const reader = res.body!.getReader();
    const firstChunk = await readOneEvent(reader);
    expect(firstChunk).toContain("event: ready");

    // La connexion est bien enregistrée pendant que le flux est ouvert.
    expect(countConnectionsForUser(userId)).toBe(1);

    // Simule la fermeture de l'onglet / la perte de connexion côté client.
    await reader.cancel();

    expect(countConnectionsForUser(userId)).toBe(0);
  });

  it("répète 20 cycles de connexion/déconnexion sans laisser le moindre abonné résiduent (métrique sseHub)", async () => {
    const userId = randomUUID();
    const app = buildAppAs(userId);

    for (let i = 0; i < 20; i++) {
      const res = await app.request("/evenements/flux");
      const reader = res.body!.getReader();
      await readOneEvent(reader); // "ready"
      expect(countConnectionsForUser(userId)).toBe(1);
      await reader.cancel();
      expect(countConnectionsForUser(userId)).toBe(0);
    }
  });

  it("sécurité : un événement destiné uniquement à l'utilisateur A n'est jamais reçu par l'utilisateur B connecté en parallèle", async () => {
    const userA = randomUUID();
    const userB = randomUUID();
    const appA = buildAppAs(userA);
    const appB = buildAppAs(userB);

    const resA = await appA.request("/evenements/flux");
    const resB = await appB.request("/evenements/flux");
    const readerA = resA.body!.getReader();
    const readerB = resB.body!.getReader();
    await readOneEvent(readerA); // "ready"
    await readOneEvent(readerB); // "ready"

    // Événement ciblé uniquement sur A, exactement comme le ferait
    // `lib/pgListen.ts` en retransmettant un `RealtimeEvent.targetUserIds`
    // calculé par un service de domaine (notificationService.emit, etc.).
    dispatchToUser(userA, "notification", { unreadCount: 1 });

    const nextForA = await readOneEvent(readerA);
    expect(nextForA).toContain("event: notification");

    // B ne doit jamais recevoir cet événement : on vérifie qu'aucune donnée
    // n'est disponible immédiatement pour B (pas de nouvelle lecture
    // bloquante, on utilise une course avec un timeout court plutôt qu'une
    // lecture qui attendrait indéfiniment).
    const raceResult = await Promise.race([
      readerB.read().then(() => "got-data" as const),
      new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), 50)),
    ]);
    expect(raceResult).toBe("timeout");

    await readerA.cancel();
    await readerB.cancel();
  });
});
