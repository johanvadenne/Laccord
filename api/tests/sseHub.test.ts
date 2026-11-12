import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { addSseConnection, countConnectionsForUser, dispatchToUser } from "../src/lib/sseHub";

/**
 * Tests unitaires de `lib/sseHub.ts` (tranche 6, Bug #2 du feedback
 * d'itération 1 : zéro test ne couvrait directement ce module). Chaque test
 * utilise un `userId` généré aléatoirement (jamais une constante partagée)
 * pour rester indépendant malgré le registre module-level partagé par tous
 * les tests de ce fichier (voir doc de `sseHub.ts` : un seul registre par
 * process, exactement comme en production).
 */
describe("sseHub — registre en mémoire des connexions SSE par utilisateur", () => {
  it("dispatchToUser appelle le sender enregistré pour ce userId", () => {
    const userId = randomUUID();
    const received: Array<{ event: string; data: unknown }> = [];
    const unregister = addSseConnection(userId, (event, data) => received.push({ event, data }));

    dispatchToUser(userId, "notification", { unreadCount: 3 });

    expect(received).toEqual([{ event: "notification", data: { unreadCount: 3 } }]);
    unregister();
  });

  it("ne fait rien (pas d'erreur) quand on dispatche vers un userId sans connexion active", () => {
    const userId = randomUUID();
    expect(() => dispatchToUser(userId, "notification", {})).not.toThrow();
  });

  it("n'atteint JAMAIS un autre utilisateur — pas de fuite cross-utilisateur (sécurité)", () => {
    const userA = randomUUID();
    const userB = randomUUID();
    const receivedByA: unknown[] = [];
    const receivedByB: unknown[] = [];
    const unregisterA = addSseConnection(userA, (_event, data) => receivedByA.push(data));
    const unregisterB = addSseConnection(userB, (_event, data) => receivedByB.push(data));

    dispatchToUser(userA, "notification", { secret: "pour A seulement" });

    expect(receivedByA).toEqual([{ secret: "pour A seulement" }]);
    expect(receivedByB).toEqual([]); // B ne reçoit jamais rien destiné à A.

    unregisterA();
    unregisterB();
  });

  it("diffuse à TOUTES les connexions actives d'un même utilisateur (plusieurs onglets)", () => {
    const userId = randomUUID();
    const receivedByTab1: unknown[] = [];
    const receivedByTab2: unknown[] = [];
    const unregister1 = addSseConnection(userId, (_e, data) => receivedByTab1.push(data));
    const unregister2 = addSseConnection(userId, (_e, data) => receivedByTab2.push(data));

    dispatchToUser(userId, "notification", { unreadCount: 1 });

    expect(receivedByTab1).toHaveLength(1);
    expect(receivedByTab2).toHaveLength(1);

    unregister1();
    unregister2();
  });

  it("countConnectionsForUser reflète l'enregistrement et le désenregistrement (pas de fuite de connexion)", () => {
    const userId = randomUUID();
    expect(countConnectionsForUser(userId)).toBe(0);

    const unregister1 = addSseConnection(userId, () => undefined);
    expect(countConnectionsForUser(userId)).toBe(1);

    const unregister2 = addSseConnection(userId, () => undefined);
    expect(countConnectionsForUser(userId)).toBe(2);

    unregister1();
    expect(countConnectionsForUser(userId)).toBe(1);

    unregister2();
    expect(countConnectionsForUser(userId)).toBe(0);
  });

  it("désenregistrer une connexion déjà désenregistrée (double appel) est sans effet, jamais d'erreur", () => {
    const userId = randomUUID();
    const unregister = addSseConnection(userId, () => undefined);
    unregister();
    expect(() => unregister()).not.toThrow();
    expect(countConnectionsForUser(userId)).toBe(0);
  });

  it("après le dernier désenregistrement d'un utilisateur, dispatchToUser ne touche plus aucun sender résiduel", () => {
    const userId = randomUUID();
    let callCount = 0;
    const unregister = addSseConnection(userId, () => {
      callCount += 1;
    });
    unregister();

    dispatchToUser(userId, "ping", {});

    expect(callCount).toBe(0);
    expect(countConnectionsForUser(userId)).toBe(0);
  });

  it("simule 50 cycles de connexion/déconnexion rapides sans laisser aucun abonné résiduel", () => {
    const userId = randomUUID();
    for (let i = 0; i < 50; i++) {
      const unregister = addSseConnection(userId, () => undefined);
      expect(countConnectionsForUser(userId)).toBe(1);
      unregister();
    }
    expect(countConnectionsForUser(userId)).toBe(0);
  });
});
