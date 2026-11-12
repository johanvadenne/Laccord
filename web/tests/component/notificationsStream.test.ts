// @vitest-environment jsdom
//
// Revue #1 (accessibilite-rgaa.md §2.7) : le compteur de la cloche
// annonçait une interruption aria-live à CHAQUE événement SSE individuel
// reçu, même quand plusieurs événements correspondent à un seul
// regroupement en base (ex. 3 réponses groupées en une notification
// `groupedCount: 3` déclenchaient 3 annonces séparées côté client).
//
// Ce test vérifie, sans rendu de composant (directement sur les stores
// exposés par $lib/notificationsStream.ts, pilotés par un `EventSource`
// factice et des timers simulés) :
// 1. que le compteur *visuel* (`unreadCount`) reste réactif immédiatement,
//    événement par événement ;
// 2. qu'une rafale rapprochée d'événements ne produit qu'UNE seule mise à
//    jour de la valeur à annoncer (`announcedUnreadCount`), après un court
//    silence suivant le dernier événement — jamais une par événement reçu ;
// 3. que deux rafales suffisamment espacées produisent bien deux annonces
//    distinctes (le debounce ne doit jamais avaler une vraie mise à jour
//    ultérieure).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { get } from "svelte/store";

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  listeners: Record<string, Array<(event: MessageEvent) => void>> = {};

  constructor(public url: string) {
    FakeEventSource.instances.push(this);
  }

  addEventListener(type: string, callback: (event: MessageEvent) => void): void {
    (this.listeners[type] ??= []).push(callback);
  }

  emit(type: string, payload: unknown): void {
    const event = { data: JSON.stringify(payload) } as MessageEvent;
    for (const callback of this.listeners[type] ?? []) callback(event);
  }
}

async function loadFreshModule() {
  vi.resetModules();
  return import("../../src/lib/notificationsStream");
}

describe("notificationsStream — lastHomeEvent (signal de rafraîchissement de l'accueil)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeEventSource.instances = [];
    vi.stubGlobal("EventSource", FakeEventSource);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("chaque événement SSE notifie les abonnés, même quand le compteur ne change pas (réponses regroupées)", async () => {
    const { ensureNotificationsStream, lastHomeEvent } = await loadFreshModule();
    ensureNotificationsStream(2);
    const seen: unknown[] = [];
    const stop = lastHomeEvent.subscribe((value) => seen.push(value));
    const source = FakeEventSource.instances[0]!;
    source.emit("notification", { unreadCount: 2 });
    source.emit("notification", { unreadCount: 2 });
    stop();
    // 1 valeur initiale (null) + 2 événements, alors que unreadCount est resté à 2.
    expect(seen).toHaveLength(3);
    expect(seen[0]).toBeNull();
  });

  it("l'événement `home` (action attendue apparue ou disparue) rafraîchit l'accueil sans toucher au compteur de la cloche", async () => {
    const { ensureNotificationsStream, lastHomeEvent, unreadCount } = await loadFreshModule();
    ensureNotificationsStream(4);
    const seen: unknown[] = [];
    const stop = lastHomeEvent.subscribe((value) => seen.push(value));
    FakeEventSource.instances[0]!.emit("home", { groupId: "g1" });
    stop();
    expect(seen).toHaveLength(2);
    expect(get(unreadCount)).toBe(4);
  });

  it("un événement `home` mal formé est ignoré sans erreur", async () => {
    const { ensureNotificationsStream, lastHomeEvent } = await loadFreshModule();
    ensureNotificationsStream(0);
    const source = FakeEventSource.instances[0]!;
    expect(() => source.emit("home", undefined)).not.toThrow();
    expect(get(lastHomeEvent)).not.toBeNull();
  });
});

describe("notificationsStream — débounce des annonces aria-live", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeEventSource.instances = [];
    vi.stubGlobal("EventSource", FakeEventSource);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("le compteur visuel (unreadCount) réagit immédiatement à chaque événement SSE, sans attendre", async () => {
    const { ensureNotificationsStream, unreadCount } = await loadFreshModule();
    ensureNotificationsStream(0);
    const source = FakeEventSource.instances[0]!;

    source.emit("notification", { unreadCount: 1 });
    expect(get(unreadCount)).toBe(1);

    source.emit("notification", { unreadCount: 2 });
    expect(get(unreadCount)).toBe(2);

    source.emit("notification", { unreadCount: 3 });
    expect(get(unreadCount)).toBe(3);
  });

  it("une rafale rapprochée de 3 événements ne produit qu'une seule annonce finale, jamais 3", async () => {
    const { ensureNotificationsStream, announcedUnreadCount } = await loadFreshModule();
    ensureNotificationsStream(0);
    const source = FakeEventSource.instances[0]!;

    const seen: number[] = [];
    announcedUnreadCount.subscribe((value) => seen.push(value));
    seen.length = 0; // efface la valeur initiale poussée synchroniquement par l'abonnement

    source.emit("notification", { unreadCount: 1 });
    source.emit("notification", { unreadCount: 2 });
    source.emit("notification", { unreadCount: 3 });

    // Juste après la rafale : aucune annonce déclenchée encore (en attente du silence).
    expect(seen).toEqual([]);

    await vi.advanceTimersByTimeAsync(1000);

    // Une seule annonce, avec la valeur finale de la rafale.
    expect(seen).toEqual([3]);
  });

  it("deux rafales suffisamment espacées dans le temps produisent deux annonces distinctes", async () => {
    const { ensureNotificationsStream, announcedUnreadCount } = await loadFreshModule();
    ensureNotificationsStream(0);
    const source = FakeEventSource.instances[0]!;

    const seen: number[] = [];
    const unsubscribe = announcedUnreadCount.subscribe((value) => seen.push(value));
    seen.length = 0;

    source.emit("notification", { unreadCount: 1 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(seen).toEqual([1]);

    source.emit("notification", { unreadCount: 2 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(seen).toEqual([1, 2]);

    unsubscribe();
  });

  it("ensureNotificationsStream(initial) affiche/annonce la valeur de chargement de page immédiatement, sans débounce", async () => {
    const { ensureNotificationsStream, announcedUnreadCount, unreadCount } = await loadFreshModule();
    ensureNotificationsStream(5);

    // Chargement de page (pas une mise à jour en direct) : rien à coalescer.
    expect(get(unreadCount)).toBe(5);
    expect(get(announcedUnreadCount)).toBe(5);
  });
});
