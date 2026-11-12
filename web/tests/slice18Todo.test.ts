import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TodoActionDto } from "@laccord/api/contract";

const m = vi.hoisted(() => ({
  getTodo: vi.fn(),
  getEvent: vi.fn(),
  respondToEvent: vi.fn(),
  confirmAnnouncementRead: vi.fn(),
}));
vi.mock("$lib/server/api", () => ({ api: Object.fromEntries(Object.entries(m).map(([k, fn]) => [k, (...a: unknown[]) => fn(...a)])) }));

import { ApiError } from "../src/lib/server/apiClient";
import { actions, load } from "../src/routes/a-faire/+page.server";
import { actionsText, currentGroupId, mergeNav, navFromHome, type NavData } from "../src/lib/nav";
import { isStaleSnapshot, whenFullText, accessibleSuffix, cardContext, cardTitle, dayText, greetingName, hasVisibleTodoChange, kindLabel, mergeTodoUpdate, primaryHref, primaryLabel, summaryText, timeText, whenText } from "../src/lib/todo";

const action = (over: Partial<TodoActionDto>): TodoActionDto => ({
  id: "VOTE_FINAL:s1", kind: "VOTE_FINAL", groupId: "g1", groupName: "Amis de Montclair", projectId: "p1", projectName: "Fête", sujetId: "s1",
  announcementId: null, eventId: null, pollId: null, title: "Fermer la rue", libelle: "x", echeance: null, count: 1, urgent: false, ...over,
});

function ev(form: Record<string, string> = {}, parent: Record<string, unknown> = {}) {
  const body = new FormData();
  for (const [k, v] of Object.entries(form)) body.set(k, v);
  return {
    url: new URL("http://localhost/a-faire"),
    parent: async () => ({ user: { id: "u1", name: "Marie Durand", email: "m@example.test" }, apiDown: false, nav: { groupes: [{ groupId: "g1" }], actions: 0, failed: false }, ...parent }),
    request: { formData: async () => body },
  } as never;
}
const run = (fn: unknown, e: unknown) => (fn as (e: unknown) => Promise<unknown>)(e);
async function redirectOf(fn: () => unknown) {
  try {
    await fn();
  } catch (e) {
    const r = e as { status?: number; location?: string };
    if (typeof r.status === "number") return r;
    throw e;
  }
  return null;
}

beforeEach(() => Object.values(m).forEach((fn) => fn.mockReset()));

describe("textes de la liste", () => {
  it("accords exacts du résumé", () => {
    expect(summaryText(0)).toBe("Rien ne vous attend pour le moment.");
    expect(summaryText(1)).toBe("Une chose vous attend.");
    expect(summaryText(5)).toBe("5 choses vous attendent.");
    expect(actionsText(1)).toBe("1 action attendue");
    expect(actionsText(5)).toBe("5 actions attendues");
  });

  it("prénom, titres agrégés, contexte, libellés (4 mots au plus)", () => {
    expect(greetingName("Camille Roux")).toBe("Camille");
    expect(greetingName(null)).toBe("");
    expect(cardTitle(action({ kind: "ADHESION", count: 1, title: "" }))).toBe("Une demande d'adhésion");
    expect(cardTitle(action({ kind: "ADHESION", count: 3, title: "" }))).toBe("3 demandes d'adhésion");
    expect(cardTitle(action({ kind: "EVENEMENT_VALIDATION", count: 2, title: "" }))).toBe("2 événements proposés");
    expect(cardTitle(action({}))).toBe("Fermer la rue");
    expect(cardContext(action({}))).toBe("Fête · Amis de Montclair");
    expect(cardContext(action({ projectName: null }))).toBe("Amis de Montclair");
    for (const k of ["VOTE_FINAL", "VOTE_INTERET", "RESPONSABLE", "ADHESION", "ANNONCE_LECTURE", "EVENEMENT_REPONSE", "EVENEMENT_VALIDATION", "SONDAGE_REPONSE"] as const) {
      expect(primaryLabel(k).split(/\s+/).length).toBeLessThanOrEqual(4);
    }
    expect(kindLabel(action({ kind: "ANNONCE_LECTURE", urgent: true }))).toBe("Annonce urgente");
    expect(accessibleSuffix(action({}))).toBe("Fermer la rue");
    expect(accessibleSuffix(action({ kind: "ADHESION" }))).toBe("");
  });

  it("cibles des boutons par type", () => {
    expect(primaryHref(action({}))).toBe("/sujets/s1/vote-final");
    expect(primaryHref(action({ kind: "VOTE_INTERET" }))).toBe("/sujets/s1");
    expect(primaryHref(action({ kind: "RESPONSABLE" }))).toBe("/sujets/s1/realisation");
    expect(primaryHref(action({ kind: "ADHESION" }))).toBe("/groupes/g1/membres");
    expect(primaryHref(action({ kind: "EVENEMENT_VALIDATION" }))).toBe("/groupes/g1/agenda");
    expect(primaryHref(action({ kind: "SONDAGE_REPONSE", pollId: "q1" }))).toBe("/groupes/g1/sondages/q1");
    expect(primaryHref(action({ kind: "EVENEMENT_REPONSE", eventId: "e1" }))).toBe("/groupes/g1/evenements/e1");
    expect(primaryHref(action({ kind: "ANNONCE_LECTURE", announcementId: "a1" }))).toBe("/groupes/g1/annonces/a1");
  });

  it("échéances en clair (heure de Paris)", () => {
    const now = new Date("2026-11-04T10:00:00Z");
    expect(timeText(new Date("2026-11-05T17:00:00Z"))).toBe("18 h");
    expect(timeText(new Date("2026-11-05T17:30:00Z"))).toBe("18 h 30");
    expect(dayText(new Date("2026-11-05T17:00:00Z"), now)).toBe("demain");
    expect(dayText(new Date("2026-11-07T17:00:00Z"), now)).toBe("samedi");
    expect(dayText(new Date("2026-11-20T17:00:00Z"), now)).toBe("le 20 novembre");
    expect(whenFullText(action({ echeance: "2026-11-05T17:00:00Z" }), now)).toBe("Se termine demain à 18 h");
    expect(whenText(action({ echeance: "2026-11-05T17:00:00Z" }), now)).toBe("Demain, 18 h");
    expect(whenText(action({ echeance: "2026-11-07T17:00:00Z" }), now)).toBe("Jusqu'à samedi");
    expect(whenText(action({ echeance: "2026-11-12T22:31:00Z" }), now)).toBe("Jusqu'au 12 nov.");
    expect(whenText(action({ kind: "EVENEMENT_REPONSE", echeance: "2026-11-12T22:31:00Z" }), now)).toBe("Avant le 12 nov.");
    expect(whenFullText(action({ kind: "EVENEMENT_REPONSE", echeance: "2026-11-07T17:00:00Z" }), now)).toBe("Répondez avant samedi à 18 h");
    expect(whenText(action({ kind: "ANNONCE_LECTURE" }), now)).toBeNull();
    expect(whenText(action({ kind: "ADHESION" }), now)).toBe("À valider");
  });
});

describe("liens sûrs et course", () => {
  it("jamais de segment nul, identifiants encodés, repli ou null", () => {
    expect(primaryHref(action({ kind: "EVENEMENT_REPONSE", eventId: null }))).toBe("/groupes/g1/agenda");
    expect(primaryHref(action({ kind: "SONDAGE_REPONSE", pollId: null }))).toBe("/groupes/g1/sondages");
    expect(primaryHref(action({ kind: "ANNONCE_LECTURE", announcementId: null }))).toBe("/groupes/g1");
    expect(primaryHref(action({ sujetId: null }))).toBeNull();
    expect(primaryHref(action({ groupId: "", kind: "ADHESION" }))).toBeNull();
    expect(primaryHref(action({ sujetId: "a/../b" }))).toBe("/sujets/a%2F..%2Fb/vote-final");
    for (const k of ["VOTE_FINAL", "VOTE_INTERET", "RESPONSABLE", "ADHESION", "ANNONCE_LECTURE", "EVENEMENT_REPONSE", "EVENEMENT_VALIDATION", "SONDAGE_REPONSE"] as const) {
      const href = primaryHref(action({ kind: k, sujetId: null, eventId: null, pollId: null, announcementId: null }));
      if (href !== null) expect(href).not.toContain("null");
    }
  });
  it("un instantané plus vieux que celui affiché (état local) est ignoré, même s'il est plus récent que la donnée initiale", () => {
    // initial 10:00, affiché 10:05 après une relecture ; une réponse tardive de 10:03 doit être ignorée
    expect(isStaleSnapshot("2026-11-05T10:03:00Z", "2026-11-05T10:05:00Z")).toBe(true);
    expect(isStaleSnapshot("2026-11-05T10:06:00Z", "2026-11-05T10:05:00Z")).toBe(false);
    expect(isStaleSnapshot("2026-11-05T10:05:00Z", null)).toBe(false);
  });
});

describe("R-222 : une carte ne bouge pas sous le doigt", () => {
  const a = action({ id: "A", title: "A" });
  const b = action({ id: "B", title: "B" });
  const c = action({ id: "C", title: "C" });

  it("le contenu est remplacé tout de suite, l'ordre affiché ne change pas", () => {
    const r = mergeTodoUpdate([a, b], [{ ...b, title: "B2" }, a]);
    expect(r.items.map((x) => x.title)).toEqual(["A", "B2"]);
    expect(r.listChanged).toBe(true);
  });

  it("un ajout ou un retrait n'est pas appliqué mais signalé ; une liste identique ne signale rien", () => {
    expect(mergeTodoUpdate([a, b], [a, b, c])).toMatchObject({ listChanged: true });
    expect(mergeTodoUpdate([a, b], [a, b, c]).items).toHaveLength(2);
    expect(mergeTodoUpdate([a, b], [a]).items).toHaveLength(2);
    expect(mergeTodoUpdate([a, b], [a, b]).listChanged).toBe(false);
  });

  it("« Liste mise à jour » seulement si ce qui est vu change", () => {
    expect(hasVisibleTodoChange([a], [{ ...a }])).toBe(false);
    expect(hasVisibleTodoChange([a], [{ ...a, echeance: "2026-11-05T10:00:00Z" }])).toBe(true);
    expect(hasVisibleTodoChange([a], [a, b])).toBe(true);
  });
});

describe("coquille : données de navigation", () => {
  const home = (statuses: Array<[string, string, number]>) =>
    ({
      groupes: statuses.map(([id, status, n]) => ({
        groupId: id,
        name: `G${id}`,
        status,
        epingle: false,
        actionsAttendues: n,
        indicateur: { type: n ? "ACTION" : "AUCUN", compte: n, affichage: String(n), texte: actionsText(n) },
      })),
    }) as never;

  it("ne garde que les groupes actifs ou suspendus, et somme les actions", () => {
    const nav = navFromHome(home([["a", "ACTIF", 3], ["b", "EN_ATTENTE", 0], ["c", "SUSPENDU", 0], ["d", "REFUSE", 0], ["e", "ACTIF", 2]]));
    expect(nav.groupes.map((g) => g.groupId)).toEqual(["a", "c", "e"]);
    expect(nav.actions).toBe(5);
  });

  it("mise à jour en direct : contenu remplacé, ordre conservé, nouveau groupe en fin", () => {
    const cur: NavData = navFromHome(home([["a", "ACTIF", 1], ["b", "ACTIF", 0]]));
    const fresh = navFromHome(home([["b", "ACTIF", 4], ["a", "ACTIF", 1], ["z", "ACTIF", 0]]));
    const merged = mergeNav(cur, fresh);
    expect(merged.groupes.map((g) => g.groupId)).toEqual(["a", "b", "z"]);
    expect(merged.groupes[1]?.actions).toBe(4);
    expect(merged.actions).toBe(5);
  });

  it("groupe courant : adresse du groupe ou fil d'Ariane du projet", () => {
    expect(currentGroupId("/groupes/g1/agenda", [])).toBe("g1");
    expect(currentGroupId("/groupes/nouveau", [])).toBeNull();
    expect(currentGroupId("/projets/p1", [{ label: "Accueil", href: "/a-faire" }, { label: "G", href: "/groupes/g7" }, { label: "P" }])).toBe("g7");
    expect(currentGroupId("/a-faire", [])).toBeNull();
  });
});

describe("page /a-faire : chargement", () => {
  it("redirige vers la connexion, puis vers la saisie du nom", async () => {
    expect((await redirectOf(() => run(load, ev({}, { user: null }))))?.status).toBe(303);
    expect((await redirectOf(() => run(load, ev({}, { user: { name: null } }))))?.status).toBe(303);
  });

  it("renvoie la liste ; « aucun groupe » seulement si la lecture de la coquille a réussi", async () => {
    m.getTodo.mockResolvedValue({ actions: [], total: 0, nouveautes: [], generatedAt: "x" });
    expect(await run(load, ev({}, { nav: { groupes: [], actions: 0, failed: false } }))).toMatchObject({ noGroup: true, loadError: null });
    expect(await run(load, ev({}, { nav: { groupes: [], actions: 0, failed: true } }))).toMatchObject({ noGroup: false });
  });

  it("API injoignable : message affiché, pas de plantage", async () => {
    m.getTodo.mockRejectedValue(new Error("ECONNREFUSED"));
    expect(await run(load, ev())).toMatchObject({ todo: null });
    expect(await run(load, ev({}, { apiDown: true }))).toMatchObject({ todo: null });
  });
});

describe("page /a-faire : « Je viens » et « J'ai lu »", () => {
  type Out = { status?: number; data?: Record<string, unknown> } & Record<string, unknown>;
  const repondre = (form: Record<string, string>) => run(actions.repondre, ev(form)) as Promise<Out>;

  it("« Je viens » : relit la fiche puis enregistre une réponse complète (1 personne)", async () => {
    m.getEvent.mockResolvedValue({ canRespond: true, complet: false });
    m.respondToEvent.mockResolvedValue({ maReponse: { reponse: "VIENT" } });
    const r = await repondre({ eventId: "e1", reponse: "VIENT" });
    expect(m.respondToEvent).toHaveBeenCalledWith(expect.anything(), "e1", { reponse: "VIENT", personnes: 1 });
    expect(r).toMatchObject({ scope: "reponse", eventId: "e1", message: "Réponse enregistrée : vous venez." });
  });

  it("« Je ne viens pas » enregistre la bonne réponse, même si l'événement est complet", async () => {
    m.getEvent.mockResolvedValue({ canRespond: true, complet: true });
    m.respondToEvent.mockResolvedValue({ maReponse: { reponse: "NE_VIENT_PAS" } });
    const r = await repondre({ eventId: "e1", reponse: "NE_VIENT_PAS" });
    expect(m.respondToEvent).toHaveBeenCalledWith(expect.anything(), "e1", { reponse: "NE_VIENT_PAS", personnes: 1 });
    expect(r.message).toBe("Réponse enregistrée : vous ne venez pas.");
  });

  it("événement complet : RIEN n'est enregistré, la carte propose « Répondre » (la fiche)", async () => {
    m.getEvent.mockResolvedValue({ canRespond: true, complet: true, listeAttenteActive: true });
    const r = await repondre({ eventId: "e1", reponse: "VIENT" });
    expect(m.respondToEvent).not.toHaveBeenCalled();
    expect(r.status).toBe(409);
    expect(r.data).toMatchObject({ fiche: true, eventId: "e1" });
  });

  it("fenêtre fermée : rien n'est enregistré, lien vers la fiche", async () => {
    m.getEvent.mockResolvedValue({ canRespond: false, complet: false });
    const r = await repondre({ eventId: "e1", reponse: "NE_VIENT_PAS" });
    expect(m.respondToEvent).not.toHaveBeenCalled();
    expect(r.data).toMatchObject({ fiche: true });
  });

  it("refus de l'API relayé : 409 avec repli vers la fiche, 403 sans repli", async () => {
    m.getEvent.mockResolvedValue({ canRespond: true, complet: false });
    m.respondToEvent.mockRejectedValue(new ApiError(409, { error: "RESPONSES_CLOSED", message: "La date limite de réponse est dépassée." }));
    const closed = await repondre({ eventId: "e1", reponse: "VIENT" });
    expect(closed.status).toBe(409);
    expect(closed.data).toMatchObject({ error: "La date limite de réponse est dépassée.", fiche: true });
    m.respondToEvent.mockRejectedValue(new ApiError(403, { error: "FORBIDDEN", message: "Réservé aux membres." }));
    const denied = await repondre({ eventId: "e1", reponse: "VIENT" });
    expect(denied.status).toBe(403);
    expect(denied.data).toMatchObject({ fiche: false });
  });

  it("place prise entre-temps : liste d'attente annoncée, jamais présentée comme « vous venez »", async () => {
    m.getEvent.mockResolvedValue({ canRespond: true, complet: false });
    m.respondToEvent.mockResolvedValue({ maReponse: { reponse: "EN_ATTENTE" } });
    const r = await repondre({ eventId: "e1", reponse: "VIENT" });
    expect(String(r.message)).toMatch(/liste d'attente/);
    expect(String(r.message)).not.toMatch(/vous venez/);
  });

  it("identifiant ou réponse invalide : 400 sans aucun appel à l'API", async () => {
    expect((await repondre({ eventId: "../x", reponse: "VIENT" })).status).toBe(400);
    expect((await repondre({ eventId: "e1", reponse: "PEUT_ETRE" })).status).toBe(400);
    expect(m.getEvent).not.toHaveBeenCalled();
  });

  it("« J'ai lu » confirme la lecture de l'annonce visée ; identifiant invalide refusé", async () => {
    m.confirmAnnouncementRead.mockResolvedValue({ alreadyConfirmed: false });
    expect(await run(actions.lire, ev({ announcementId: "a1" }))).toMatchObject({ scope: "lecture", announcementId: "a1", message: "Lecture confirmée." });
    expect(m.confirmAnnouncementRead).toHaveBeenCalledWith(expect.anything(), "a1");
    const bad = (await run(actions.lire, ev({ announcementId: "a b" }))) as { status: number };
    expect(bad.status).toBe(400);
  });
});

describe("HTML valide de /a-faire (aucun bloc dans un paragraphe)", () => {
  it("l'aide « ? » (qui rend un <p> ou un <details>) n'est jamais dans un <p>", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync(new URL("../src/routes/a-faire/+page.svelte", import.meta.url), "utf8");
    const markup = source.slice(0, source.indexOf("<style>"));
    const help = markup.indexOf("<HelpButton");
    expect(help).toBeGreaterThan(0);
    const before = markup.slice(0, help);
    expect(before.lastIndexOf("<p")).toBeLessThanOrEqual(before.lastIndexOf("</p>"));
  });
});
