import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tranche 20 : `load` et actions de la page du sujet par statut et par rôle, page de repli `/ajouter`, `/cloturer-debat`, `/raisons/<id>`.
 * Les droits sont calculés côté serveur : une action interdite est ABSENTE des données (jamais seulement cachée), `?onglet=` / `?type=` ne
 * donnent aucun droit, les actions historiques restent appelables avec leurs clés de retour.
 */
const state = vi.hoisted(() => ({
  sujet: {} as Record<string, unknown>,
  created: [] as Array<Record<string, unknown>>,
  closed: 0,
  apiError: null as null | { status: number; message: string },
}));

vi.mock("$lib/server/api", async () => {
  const { ApiError } = await import("../src/lib/server/apiClient");
  const fire = () => {
    if (state.apiError) throw new ApiError(state.apiError.status, { error: "X", message: state.apiError.message });
  };
  const arg = (id: string, over: Record<string, unknown> = {}) => ({ id, sujetId: "s1", authorUserId: null, orientation: "POUR", text: "t", detail: null, linkedFromArgumentId: null, withdrawnAt: null, withdrawnTextCleared: false, createdAt: "", dAccordCount: 0, pasDAccordCount: 0, replyCount: 0, locked: false, precisedByArgumentId: null, ownReaction: null, estAnonyme: false, displayAuthorUserId: null, pseudonymeNumero: null, isOwnContribution: false, isMasked: false, maskedReason: null, ...over });
  return {
    api: {
      listGroupMemberNames: async () => [],
      listGroups: async () => [{ id: "g1", anonymatMode: "MIXTE" }],
      getVoteInteretSummary: async () => ({ participantCount: 0, ownVote: null, breakdown: null }),
      getAvisSummary: async () => ({ hasGiven: false, ownValeur: null, breakdown: null }),
      getBalance: async () => ({ pour: { shown: [], remainingCount: 0, totalCount: 0 }, contre: { shown: [], remainingCount: 0, totalCount: 0 } }),
      listQuestions: async () => [],
      listProblemes: async () => [],
      listChoix: async () => [],
      listTopPointsAccord: async () => ({ top: [], othersCount: 0 }),
      listArgumentsBySide: async (_e: unknown, _id: string, side: string) => (side === "POUR" ? [arg("a1")] : []),
      listArgumentReplies: async () => [],
      listResponsables: async () => [],
      listTaches: async () => [],
      createArgument: async (_e: unknown, _id: string, body: Record<string, unknown>) => {
        fire();
        state.created.push(body);
        return { id: "new-1" };
      },
      createQuestion: async (_e: unknown, _id: string, body: Record<string, unknown>) => {
        fire();
        state.created.push(body);
        return { id: "q-1" };
      },
      closeDebat: async () => void (state.closed += 1),
    },
  };
});
vi.mock("$lib/server/requestCache", () => ({ getSujetOnce: async () => state.sujet }));

import { load } from "../src/routes/sujets/[sujetId]/+page.server";
import * as sujetPage from "../src/routes/sujets/[sujetId]/+page.server";
import * as ajouter from "../src/routes/sujets/[sujetId]/ajouter/+page.server";
import * as cloturer from "../src/routes/sujets/[sujetId]/cloturer-debat/+page.server";
import * as raison from "../src/routes/sujets/[sujetId]/raisons/[argumentId]/+page.server";

type Fn = (e: never) => Promise<any>;
const sujetOf = (status: string, over: Record<string, unknown> = {}) => ({ id: "s1", projectId: "p1", groupId: "g1", title: "T", description: "D", authorUserId: "other", status, anonymatMode: null, projectClosedAt: null, voteInteretDeadlineAt: null, debatDeadlineAt: null, relectureDeadline: null, voteFinalDeadline: null, refusMotif: null, ...over });
function ev(role: string | null, status = "ACTIF", search = "", form: Record<string, string> = {}, params: Record<string, string> = {}) {
  const memberships = role ? [{ groupId: "g1", groupName: "G", status, role }] : [];
  const fd = new FormData();
  for (const [k, v] of Object.entries(form)) fd.append(k, v);
  return {
    params: { sujetId: "s1", ...params },
    url: new URL(`http://x/sujets/s1${search}`),
    parent: async () => ({ user: { id: "u1", name: "U", memberships } }),
    setHeaders: () => undefined,
    request: { formData: async () => fd },
  } as never;
}
beforeEach(() => {
  state.created = [];
  state.closed = 0;
  state.apiError = null;
  state.sujet = sujetOf("DEBAT");
});

describe("page du sujet : onglets et droits (load)", () => {
  it("onglet par défaut Débat au statut Débat ; valeur inconnue = onglet par défaut", async () => {
    expect(((await (load as Fn)(ev("MEMBRE"))) as { tab: string }).tab).toBe("debat");
    expect(((await (load as Fn)(ev("MEMBRE", "ACTIF", "?onglet=questions"))) as { tab: string }).tab).toBe("questions");
    expect(((await (load as Fn)(ev("MEMBRE", "ACTIF", "?onglet=%3Cscript%3E"))) as { tab: string }).tab).toBe("debat");
    expect(((await (load as Fn)(ev("MEMBRE", "ACTIF", "?onglet=taches"))) as { tab: string }).tab).toBe("debat");
  });
  it("?voir= ouvre le Débat avec la vue complète du camp", async () => {
    const data = (await (load as Fn)(ev("MEMBRE", "ACTIF", "?voir=pour"))) as { tab: string; extra: unknown[] };
    expect(data.tab).toBe("debat");
    expect(data.extra).toHaveLength(1);
  });
  it("lignes d'ajout : cinq pour un membre actif, aucune pour un membre en attente ou un projet clos", async () => {
    expect(((await (load as Fn)(ev("MEMBRE"))) as { addKinds: string[] }).addKinds).toHaveLength(5);
    expect(((await (load as Fn)(ev("MEMBRE", "EN_ATTENTE"))) as { addKinds: string[] }).addKinds).toEqual([]);
    state.sujet = sujetOf("DEBAT", { projectClosedAt: "2026-01-01T00:00:00Z" });
    expect(((await (load as Fn)(ev("ADMINISTRATEUR"))) as { addKinds: string[] }).addKinds).toEqual([]);
  });
  it("confidentialité modifiable : administrateur seulement, avant le débat", async () => {
    state.sujet = sujetOf("PROPOSE");
    expect(((await (load as Fn)(ev("ADMINISTRATEUR"))) as { canEditSujetAnonymatMode: boolean }).canEditSujetAnonymatMode).toBe(true);
    expect(((await (load as Fn)(ev("MODERATEUR"))) as { canEditSujetAnonymatMode: boolean }).canEditSujetAnonymatMode).toBe(false);
    state.sujet = sujetOf("DEBAT");
    expect(((await (load as Fn)(ev("ADMINISTRATEUR"))) as { canEditSujetAnonymatMode: boolean }).canEditSujetAnonymatMode).toBe(false);
  });
  it("non-membre : aucune donnée de débat n'est exposée aux droits d'action", async () => {
    const data = (await (load as Fn)(ev(null))) as { isActive: boolean; isAdmin: boolean; addKinds: string[] };
    expect([data.isActive, data.isAdmin, data.addKinds]).toEqual([false, false, []]);
  });
  it("message de publication et mise en évidence validés (liste blanche)", async () => {
    const ok = (await (load as Fn)(ev("MEMBRE", "ACTIF", "?publie=pour&nouvelle=abc-1"))) as { publishedMessage: string; highlightId: string };
    expect(ok.publishedMessage).toBe("Votre raison est publiée.");
    expect(ok.highlightId).toBe("abc-1");
    const bad = (await (load as Fn)(ev("MEMBRE", "ACTIF", "?publie=x&nouvelle=%3Cb%3E"))) as { publishedMessage: null; highlightId: null };
    expect([bad.publishedMessage, bad.highlightId]).toEqual([null, null]);
  });
});

describe("actions historiques et page de repli", () => {
  it("?/raisonPour : même logique, clés de retour historiques", async () => {
    const out = await (sujetPage.actions.raisonPour as unknown as Fn)(ev("MEMBRE", "ACTIF", "", { text: "Une raison" }));
    expect(out).toEqual({ raisonCreated: "pour" });
    expect(state.created[0]).toMatchObject({ orientation: "POUR", text: "Une raison" });
    const bad = await (sujetPage.actions.raisonPour as unknown as Fn)(ev("MEMBRE", "ACTIF", "", { text: "  " }));
    expect(bad.status).toBe(400);
    expect(bad.data.error).toBe("Il manque votre raison. Écrivez une phrase.");
  });
  it("la page de repli redirige vers l'onglet qui montre la contribution, saisie conservée en cas d'erreur", async () => {
    await expect((ajouter.actions.poserQuestion as unknown as Fn)(ev("MEMBRE", "ACTIF", "", { title: "Qui ?" }))).rejects.toMatchObject({ status: 303, location: "/sujets/s1?onglet=questions&publie=question&nouvelle=q-1" });
    const bad = await (ajouter.actions.raisonPour as unknown as Fn)(ev("MEMBRE", "ACTIF", "", { text: "x".repeat(201), detail: "garde" }));
    expect(bad.status).toBe(400);
    expect(bad.data).toMatchObject({ field: "text", kind: "pour", values: { detail: "garde" } });
    expect(bad.data.error.split(" ").length).toBeLessThanOrEqual(20);
  });
  it("conflit d'état (409) : message de l'API, saisie gardée, rien ne part", async () => {
    state.apiError = { status: 409, message: "Le débat est terminé. Votre texte reste ici si vous voulez le copier." };
    const out = await (ajouter.actions.raisonContre as unknown as Fn)(ev("MEMBRE", "ACTIF", "", { text: "Ma raison" }));
    expect(out.status).toBe(409);
    expect(out.data.values.text).toBe("Ma raison");
    expect(state.created).toEqual([]);
  });
  it("page /ajouter : liste vide pour qui n'a aucun droit, 404 pour un sujet inaccessible", async () => {
    const data = (await (ajouter.load as Fn)(ev("MEMBRE", "EN_ATTENTE", "/ajouter"))) as { kinds: string[] };
    expect(data.kinds).toEqual([]);
    state.sujet = sujetOf("DEBAT");
    const typed = (await (ajouter.load as Fn)(ev("MEMBRE", "ACTIF", "/ajouter?type=tache"))) as { selected: string | null };
    expect(typed.selected).toBeNull();
    const ok = (await (ajouter.load as Fn)(ev("MEMBRE", "ACTIF", "/ajouter?onglet=choix"))) as { selected: string; anonymatMode: string };
    expect([ok.selected, ok.anonymatMode]).toEqual(["choix", "MIXTE"]);
  });
});

describe("cloturer-debat et page de raison", () => {
  it("clore le débat : administrateur seulement, au statut Débat", async () => {
    await expect((cloturer.load as Fn)(ev("MEMBRE"))).rejects.toMatchObject({ status: 403 });
    await expect((cloturer.load as Fn)(ev(null))).rejects.toMatchObject({ status: 403 });
    expect(((await (cloturer.load as Fn)(ev("ADMINISTRATEUR"))) as { sujetId: string }).sujetId).toBe("s1");
    state.sujet = sujetOf("VOTE_FINAL");
    await expect((cloturer.load as Fn)(ev("ADMINISTRATEUR"))).rejects.toMatchObject({ status: 303 });
  });
  it("l'action de confirmation clôt puis ouvre le compte rendu ; l'ancienne action reste appelable", async () => {
    await expect((cloturer.actions.default as unknown as Fn)(ev("ADMINISTRATEUR"))).rejects.toMatchObject({ status: 303, location: "/sujets/s1/compte-rendu?publie=cloture" });
    expect(await (sujetPage.actions.clotureDebat as unknown as Fn)(ev("ADMINISTRATEUR"))).toEqual({ debatCloture: true });
    expect(state.closed).toBe(2);
  });
  it("raison : trouvée par son identifiant, droits d'écriture seulement en débat, 404 neutre sinon", async () => {
    const data = (await (raison.load as Fn)(ev("MEMBRE", "ACTIF", "", {}, { argumentId: "a1" }))) as { canWrite: boolean; canReport: boolean };
    expect([data.canWrite, data.canReport]).toEqual([true, true]);
    await expect((raison.load as Fn)(ev("MEMBRE", "ACTIF", "", {}, { argumentId: "inconnue" }))).rejects.toMatchObject({ status: 404 });
    state.sujet = sujetOf("VOTE_FINAL");
    expect(((await (raison.load as Fn)(ev("MEMBRE", "ACTIF", "", {}, { argumentId: "a1" }))) as { canWrite: boolean }).canWrite).toBe(false);
    expect(Object.keys(raison.actions).sort()).toEqual(["modifierArgument", "preciserArgument", "reagir", "repondreArgument", "retirerArgument", "signalerArgument"]);
  });
  it("les 24 formulaires du sujet restent appelables à leurs adresses historiques", () => {
    const names = ["validate", "refuse", "openVoteInteret", "openDebat", "voteInteret", "avis", "raisonPour", "raisonContre", "signalerArgument", "changerAnonymatSujet", "reagir", "repondreArgument", "modifierArgument", "retirerArgument", "preciserArgument", "poserQuestion", "signalerProbleme", "poserChoix", "validerPointAccord", "clotureDebat", "repondreResponsable"];
    for (const name of names) expect(typeof (sujetPage.actions as Record<string, unknown>)[name], name).toBe("function");
  });
});
