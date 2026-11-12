import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests unitaires de `lib/pgListen.ts` (revues #3/#4, itération 3) — avec un
 * faux client `pg` (jamais la vraie base, voir `pgRealtime.integration.test.ts`
 * pour la couverture contre Postgres réel) :
 *
 * 1. une connexion qui se termine ("end"/"error") déclenche bien une
 *    tentative de reconnexion (nouveau `Client`, nouveau `connect()`+`LISTEN`) ;
 * 2. un message dont le payload est un JSON valide mais de forme incorrecte
 *    (ex. `targetUserIds` manquant) est ignoré proprement, sans jamais lever
 *    d'exception non interceptée dans le handler `"notification"`.
 */
class FakeClient extends EventEmitter {
  connectMock = vi.fn(async () => undefined);
  queryMock = vi.fn(async (_sql: string) => undefined);
  endMock = vi.fn(async () => undefined);

  connect(): Promise<void> {
    return this.connectMock();
  }

  query(sql: string): Promise<void> {
    return this.queryMock(sql);
  }

  end(): Promise<void> {
    return this.endMock();
  }
}

const createdClients: FakeClient[] = [];

vi.mock("pg", () => ({
  Client: vi.fn().mockImplementation(() => {
    const client = new FakeClient();
    createdClients.push(client);
    return client;
  }),
}));

vi.mock("../src/lib/sseHub", () => ({
  dispatchToUser: vi.fn(),
}));

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe("startRealtimeListener — reconnexion et validation de payload", () => {
  beforeEach(() => {
    createdClients.length = 0;
  });

  afterEach(() => {
    // Jamais `vi.restoreAllMocks()` ici : `Client` est un `vi.fn()` sans
    // implémentation "originale" (ce n'est pas un spy sur un module réel),
    // donc `mockRestore()` le réinitialiserait à une fonction vide — un
    // `new Client(...)` suivant renverrait alors un objet nu sans `.on`.
    vi.clearAllMocks();
  });

  it("se reconnecte (nouveau client, nouveau LISTEN) quand la connexion se termine (\"end\")", async () => {
    const { startRealtimeListener } = await import("../src/lib/pgListen");
    const listener = startRealtimeListener("postgres://fake", { initialReconnectDelayMs: 5, maxReconnectDelayMs: 20 });
    await flushMicrotasks();

    expect(createdClients).toHaveLength(1);
    const first = createdClients[0]!;
    expect(first.connectMock).toHaveBeenCalledTimes(1);
    expect(first.queryMock).toHaveBeenCalledWith(expect.stringContaining("LISTEN"));

    // Simule une coupure réseau / redémarrage Postgres.
    first.emit("end");

    // Attend le délai de reconnexion (configuré très court pour ce test).
    await new Promise((resolve) => setTimeout(resolve, 30));
    await flushMicrotasks();

    expect(createdClients).toHaveLength(2);
    const second = createdClients[1]!;
    expect(second.connectMock).toHaveBeenCalledTimes(1);
    expect(second.queryMock).toHaveBeenCalledWith(expect.stringContaining("LISTEN"));

    await listener.stop();
  });

  it("se reconnecte aussi après un évènement \"error\" sans planter le process", async () => {
    const { startRealtimeListener } = await import("../src/lib/pgListen");
    const listener = startRealtimeListener("postgres://fake", { initialReconnectDelayMs: 5, maxReconnectDelayMs: 20 });
    await flushMicrotasks();

    const first = createdClients[0]!;
    expect(() => first.emit("error", new Error("connexion perdue"))).not.toThrow();

    await new Promise((resolve) => setTimeout(resolve, 30));
    await flushMicrotasks();

    expect(createdClients.length).toBeGreaterThanOrEqual(2);

    await listener.stop();
  });

  it("ignore un payload JSON valide mais de forme incorrecte, sans lever d'exception ni planter le process", async () => {
    const { startRealtimeListener } = await import("../src/lib/pgListen");
    const { dispatchToUser } = await import("../src/lib/sseHub");
    const listener = startRealtimeListener("postgres://fake", { initialReconnectDelayMs: 5, maxReconnectDelayMs: 20 });
    await flushMicrotasks();

    const client = createdClients[0]!;

    // Forme incorrecte : `targetUserIds` manquant (schema invalide).
    expect(() =>
      client.emit("notification", {
        channel: "laccord_events",
        payload: JSON.stringify({ kind: "notification", payload: { groupId: "g1", sujetId: null, unreadCount: 1 } }),
      }),
    ).not.toThrow();

    expect(dispatchToUser).not.toHaveBeenCalled();

    // Un message valide ensuite sur le même canal doit toujours fonctionner
    // normalement : la validation ne doit pas désactiver le listener.
    client.emit("notification", {
      channel: "laccord_events",
      payload: JSON.stringify({
        kind: "notification",
        targetUserIds: ["user-1"],
        payload: { groupId: "g1", sujetId: null, unreadCount: 2 },
      }),
    });
    expect(dispatchToUser).toHaveBeenCalledWith("user-1", "notification", { groupId: "g1", sujetId: null, unreadCount: 2 });

    await listener.stop();
  });

  it("ignore un payload qui n'est même pas du JSON valide, sans lever d'exception", async () => {
    const { startRealtimeListener } = await import("../src/lib/pgListen");
    const { dispatchToUser } = await import("../src/lib/sseHub");
    const listener = startRealtimeListener("postgres://fake", { initialReconnectDelayMs: 5, maxReconnectDelayMs: 20 });
    await flushMicrotasks();

    const client = createdClients[0]!;
    expect(() => client.emit("notification", { channel: "laccord_events", payload: "{not-json" })).not.toThrow();
    expect(dispatchToUser).not.toHaveBeenCalled();

    await listener.stop();
  });
});
