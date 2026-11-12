import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { env } from "../src/env";
import { addSseConnection } from "../src/lib/sseHub";
import { startRealtimeListener } from "../src/lib/pgListen";
import { createPgRealtimePort } from "../src/lib/pgRealtime";

/**
 * Test d'intégration contre la vraie base Postgres (tranche 6, Bug #2 du
 * feedback d'itération 1 : `pgListen.ts`/`pgRealtime.ts` n'étaient couverts
 * par aucun test automatisé, seulement par une vérification manuelle de
 * l'évaluateur avec `pg_stat_activity`). Émet un événement via
 * `pg_notify` (le vrai mécanisme de production, pas un mock) et vérifie
 * qu'il est effectivement reçu côté `LISTEN`, redistribué au bon
 * utilisateur via `sseHub`, et jamais à un autre.
 */
const realtimePort = createPgRealtimePort(env.databaseUrl);
const listener = startRealtimeListener(env.databaseUrl);

/** Attend qu'une condition devienne vraie, pour ne pas dépendre d'un `sleep` fixe fragile face à la latence réseau réelle de LISTEN/NOTIFY. */
async function waitUntil(predicate: () => boolean, timeoutMs = 3000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error("waitUntil: condition jamais remplie avant le délai.");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

/**
 * Le LISTEN s'établit de façon asynchrone après `startRealtimeListener` : un
 * premier `pg_notify` émis avant que la connexion dédiée soit réellement en
 * écoute est perdu (c'est le comportement normal de LISTEN/NOTIFY, pas un
 * défaut du code), ce qui rendait le premier test intermittent. On attend donc,
 * par sondes répétées vers un utilisateur factice, que l'écoute soit effective.
 */
beforeAll(async () => {
  const probeUser = randomUUID();
  let ready = false;
  const unregister = addSseConnection(probeUser, () => {
    ready = true;
  });
  try {
    for (let attempt = 0; attempt < 100 && !ready; attempt++) {
      await realtimePort.publish({
        kind: "notification",
        targetUserIds: [probeUser],
        payload: { groupId: "sonde", sujetId: null, unreadCount: 0 },
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  } finally {
    unregister();
  }
  if (!ready) throw new Error("Le listener LISTEN n'est pas devenu actif à temps.");
}, 15_000);

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()!();
});

afterAll(async () => {
  await listener.stop();
  await realtimePort.close();
});

describe("pgRealtime + pgListen — pg_notify réel, LISTEN réel, routage via sseHub", () => {
  it("un événement publié via pg_notify est reçu par le bon destinataire", async () => {
    const userId = randomUUID();
    const received: Array<{ event: string; data: unknown }> = [];
    const unregister = addSseConnection(userId, (event, data) => received.push({ event, data }));
    cleanups.push(unregister);

    await realtimePort.publish({
      kind: "notification",
      targetUserIds: [userId],
      payload: { groupId: "g1", sujetId: null, unreadCount: 2 },
    });

    await waitUntil(() => received.length > 0);
    expect(received[0]).toEqual({
      event: "notification",
      data: { groupId: "g1", sujetId: null, unreadCount: 2 },
    });
  });

  it("sécurité : un événement ciblant seulement A n'atteint jamais B, même publié via le vrai canal pg_notify", async () => {
    const userA = randomUUID();
    const userB = randomUUID();
    const receivedByA: unknown[] = [];
    const receivedByB: unknown[] = [];
    const unregisterA = addSseConnection(userA, (_event, data) => receivedByA.push(data));
    const unregisterB = addSseConnection(userB, (_event, data) => receivedByB.push(data));
    cleanups.push(unregisterA, unregisterB);

    await realtimePort.publish({
      kind: "contribution",
      targetUserIds: [userA],
      payload: { groupId: "g1", sujetId: "s1" },
    });

    await waitUntil(() => receivedByA.length > 0);
    expect(receivedByA).toHaveLength(1);
    expect(receivedByB).toHaveLength(0); // jamais de fuite cross-utilisateur sur le canal réel.
  });

  it("targetUserIds vide : rien n'est publié (pas de NOTIFY inutile, pas d'erreur)", async () => {
    await expect(realtimePort.publish({ kind: "notification", targetUserIds: [], payload: { groupId: "g1", sujetId: null, unreadCount: 0 } })).resolves.toBeUndefined();
  });

  it("plusieurs destinataires simultanés reçoivent tous le même événement", async () => {
    const userA = randomUUID();
    const userB = randomUUID();
    const receivedByA: unknown[] = [];
    const receivedByB: unknown[] = [];
    const unregisterA = addSseConnection(userA, (_event, data) => receivedByA.push(data));
    const unregisterB = addSseConnection(userB, (_event, data) => receivedByB.push(data));
    cleanups.push(unregisterA, unregisterB);

    await realtimePort.publish({
      kind: "contribution",
      targetUserIds: [userA, userB],
      payload: { groupId: "g1", sujetId: "s1" },
    });

    await waitUntil(() => receivedByA.length > 0 && receivedByB.length > 0);
    expect(receivedByA).toHaveLength(1);
    expect(receivedByB).toHaveLength(1);
  });
});
