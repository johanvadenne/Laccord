import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tranche 11 : actions web des sondages. Les identifiants sont valides au DEBUT de chaque action (aucun appel API pour un
 * identifiant invalide), les entrees sont verifiees avant l'API, les erreurs de l'API deviennent des messages lisibles.
 */
const calls: Array<{ name: string; args: unknown[] }> = [];
let apiError: Error | null = null;
let respondResult: Record<string, unknown> = { anonyme: true };

function record(name: string, result: unknown) {
  return async (_event: unknown, ...args: unknown[]) => {
    calls.push({ name, args });
    if (apiError) throw apiError;
    return result;
  };
}

vi.mock("$lib/server/api", () => ({
  api: {
    createPoll: record("createPoll", { id: "po-1" }),
    getPollSettings: record("getPollSettings", { dureeParDefautJours: 3, seuilDebatPct: 60, seuilAnonymeMin: 5 }),
    updatePollSettings: record("updatePollSettings", { dureeParDefautJours: 7, seuilDebatPct: 70 }),
    respondToPoll: async (_event: unknown, ...args: unknown[]) => {
      calls.push({ name: "respondToPoll", args });
      if (apiError) throw apiError;
      return respondResult;
    },
    closePoll: record("closePoll", {}),
    createPollDebate: record("createPollDebate", { sujetId: "su-1", projectId: "pr-1", created: true }),
    createPollEvent: record("createPollEvent", { eventId: "ev-1", created: true }),
  },
}));

import { ApiError } from "../src/lib/server/apiClient";
import { actions as createActions } from "../src/routes/groupes/[id]/sondages/nouveau/+page.server";
import { actions as detailActions } from "../src/routes/groupes/[id]/sondages/[pollId]/+page.server";
import { actions as settingsActions } from "../src/routes/groupes/[id]/parametres/+page.server";

function eventWith(fields: Array<[string, string]>, params: Record<string, string> = { id: "g1", pollId: "po-1" }) {
  const body = new FormData();
  for (const [k, v] of fields) body.append(k, v);
  return { request: new Request("http://localhost/x", { method: "POST", body }), params, cookies: {}, locals: {} } as never;
}

interface Failed {
  status: number;
  data: { error?: string; scope?: string; values?: unknown; message?: string };
}
const failed = (r: unknown) => r as Failed;

beforeEach(() => {
  calls.length = 0;
  apiError = null;
  respondResult = { anonyme: true };
});

async function redirectOf(result: unknown): Promise<{ status: number; location: string }> {
  try {
    await result;
  } catch (thrown) {
    const r = thrown as { status?: number; location?: string };
    if (typeof r.status === "number" && typeof r.location === "string") return { status: r.status, location: r.location };
    throw thrown;
  }
  throw new Error("redirection attendue");
}

const choix: Array<[string, string]> = [["question", "Quel thème ?"], ["format", "CHOIX"], ["option", "A"], ["option", "B"], ["option", ""], ["anonymat", "ANONYME"], ["visibilite", "FIN"]];

describe("creation d'un sondage", () => {
  it("identifiant de groupe invalide : 400 sans appel", async () => {
    const r = await createActions.enregistrer!(eventWith(choix, { id: "../x" }));
    expect(failed(r).status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("validation locale avant l'API : question vide, une seule reponse, doublons, anonyme + apres reponse", async () => {
    const cases: Array<Array<[string, string]>> = [
      [["question", " "], ["format", "CHOIX"], ["option", "A"], ["option", "B"]],
      [["question", "Q"], ["format", "CHOIX"], ["option", "A"]],
      [["question", "Q"], ["format", "CHOIX"], ["option", "A"], ["option", "a"]],
      [["question", "Q"], ["format", "CHOIX"], ["option", "A"], ["option", "B"], ["anonymat", "ANONYME"], ["visibilite", "APRES"]],
      [["question", "Q"], ["format", "DATES"], ["dateDebut", "2027-03-28T02:30"], ["dateFin", ""], ["dateDebut", "2027-03-29T18:00"], ["dateFin", ""]],
    ];
    for (const fields of cases) {
      const r = await createActions.enregistrer!(eventWith(fields));
      expect(failed(r).status).toBe(400);
      expect(failed(r).data.error).toBeTruthy();
      expect(failed(r).data.values).toBeTruthy();
    }
    expect(calls).toHaveLength(0);
  });

  it("rattachement invalide : 400 sans appel", async () => {
    const r = await createActions.enregistrer!(eventWith([...choix, ["projectId", "../../etc"]]));
    expect(failed(r).status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("creation : corps conforme, puis redirection vers le sondage (identifiant encode)", async () => {
    const r = await redirectOf(createActions.enregistrer!(eventWith(choix)));
    expect(r).toEqual({ status: 303, location: "/groupes/g1?onglet=agenda&vue=sondages&publie=sondage&nouvelle=po-1" });
    expect(calls[0]).toMatchObject({
      name: "createPoll",
      args: ["g1", { question: "Quel thème ?", format: "CHOIX", options: ["A", "B"], anonyme: true, resultatsApresReponse: false, multiple: false, projectId: null }],
    });
  });

  it("erreurs de l'API : message adapte (403, projet clos, 429), la saisie est conservee", async () => {
    apiError = new ApiError(403, { error: "FORBIDDEN", message: "Seul un administrateur..." });
    let r = await createActions.enregistrer!(eventWith(choix));
    expect(failed(r)).toMatchObject({ status: 403, data: { error: "Vous ne pouvez pas créer de sondage dans ce groupe." } });
    expect(failed(r).data.values).toBeTruthy();
    apiError = new ApiError(403, { error: "PROJECT_CLOSED", message: "Ce projet est clos" });
    r = await createActions.enregistrer!(eventWith(choix));
    expect(failed(r).data.error).toBe("Ce projet est clos : on ne peut plus lui rattacher de sondage.");
    apiError = new ApiError(429, { error: "TOO_MANY_POLLS", message: "Trop" });
    r = await createActions.enregistrer!(eventWith(choix));
    expect(failed(r)).toMatchObject({ status: 429 });
    apiError = new ApiError(400, { error: "INVALID_INPUT", message: "Entrée refusée par l'API." });
    r = await createActions.enregistrer!(eventWith(choix));
    expect(failed(r)).toMatchObject({ status: 400, data: { error: "Entrée refusée par l'API." } });
  });

  it("une panne autre qu'une erreur d'API est propagee", async () => {
    apiError = new Error("boom");
    await expect(createActions.enregistrer!(eventWith(choix))).rejects.toThrow("boom");
  });
});

describe("reponse", () => {
  it("identifiants de chemin invalides : 400 sans appel", async () => {
    for (const params of [{ id: "../x", pollId: "po-1" }, { id: "g1", pollId: "a/b" }, { id: "g1", pollId: "" }]) {
      const r = await detailActions.repondre!(eventWith([["choix", "o1"]], params));
      expect(failed(r).status).toBe(400);
    }
    expect(calls).toHaveLength(0);
  });

  it("question a choix : envoie les options cochees", async () => {
    const r = await detailActions.repondre!(eventWith([["choix", "o1"], ["choix", "o2"]]));
    expect(r).toMatchObject({ scope: "reponse", message: expect.stringContaining("Réponse enregistrée") });
    expect(calls[0]).toMatchObject({ name: "respondToPoll", args: ["po-1", [{ optionId: "o1" }, { optionId: "o2" }]] });
  });

  it("sondage de dates : une valeur par ligne", async () => {
    await detailActions.repondre!(eventWith([["valeur_d1", "OUI"], ["valeur_d2", "SI_BESOIN"], ["valeur_d3", "NON"]]));
    expect(calls[0]).toMatchObject({ args: ["po-1", [{ optionId: "d1", valeur: "OUI" }, { optionId: "d2", valeur: "SI_BESOIN" }, { optionId: "d3", valeur: "NON" }]] });
  });

  it("sondage de dates incomplet : message precis (quelles dates), aucun appel a l'API", async () => {
    const r = await detailActions.repondre!(eventWith([["date", "d1"], ["date", "d2"], ["date", "d3"], ["valeur_d1", "OUI"]]));
    expect(failed(r)).toMatchObject({ status: 400, data: { scope: "reponse", error: expect.stringContaining("date 2 et date 3") } });
    expect(calls).toHaveLength(0);
    const one = await detailActions.repondre!(eventWith([["date", "d1"], ["date", "d2"], ["valeur_d1", "OUI"]]));
    expect(failed(one).data.error).toContain("date 2");
    expect(failed(one).data.error).not.toContain(" et ");
    // Complet : part a l'API.
    await detailActions.repondre!(eventWith([["date", "d1"], ["date", "d2"], ["valeur_d1", "OUI"], ["valeur_d2", "NON"]]));
    expect(calls).toHaveLength(1);
  });

  it("message d'anonymat dit apres la reponse", async () => {
    respondResult = { anonyme: true };
    expect(await detailActions.repondre!(eventWith([["choix", "o1"]]))).toMatchObject({ message: expect.stringContaining("anonyme") });
    respondResult = { anonyme: false };
    const r = await detailActions.repondre!(eventWith([["choix", "o1"]]));
    expect((r as { message: string }).message).not.toContain("anonyme");
  });

  it("entrees refusees avant l'API : aucune reponse, valeur inconnue, identifiant d'option hostile", async () => {
    for (const fields of [[], [["valeur_d1", "PEUT-ETRE"]], [["choix", "../x"]], [["valeur_../x", "OUI"]]] as Array<Array<[string, string]>>) {
      const r = await detailActions.repondre!(eventWith(fields));
      expect(failed(r).status).toBe(400);
      expect(failed(r).data.scope).toBe("reponse");
    }
    expect(calls).toHaveLength(0);
  });

  it("erreurs de l'API : sondage termine, reponse introuvable, 429", async () => {
    apiError = new ApiError(409, { error: "POLL_CLOSED", message: "x" });
    expect(failed(await detailActions.repondre!(eventWith([["choix", "o1"]])))).toMatchObject({ status: 409, data: { error: "Ce sondage est terminé : on ne peut plus répondre." } });
    apiError = new ApiError(404, { error: "OPTION_NOT_FOUND", message: "Cette réponse ne fait pas partie du sondage." });
    expect(failed(await detailActions.repondre!(eventWith([["choix", "o1"]])))).toMatchObject({ status: 404 });
    apiError = new ApiError(429, { error: "RATE_LIMITED", message: "x" });
    expect(failed(await detailActions.repondre!(eventWith([["choix", "o1"]])))).toMatchObject({ status: 429 });
  });
});

describe("cloture et passerelles", () => {
  it("cloturer : identifiants valides au debut, puis appel", async () => {
    expect(failed(await detailActions.cloturer!(eventWith([], { id: "../x", pollId: "po-1" }))).status).toBe(400);
    expect(calls).toHaveLength(0);
    expect(await detailActions.cloturer!(eventWith([]))).toMatchObject({ scope: "gestion", message: expect.stringContaining("clôturé") });
    expect(calls[0]).toMatchObject({ name: "closePoll", args: ["po-1"] });
  });

  it("cloturer : une erreur 409 reste lisible", async () => {
    apiError = new ApiError(409, { error: "ALREADY_CLOSED", message: "Ce sondage est déjà terminé." });
    expect(failed(await detailActions.cloturer!(eventWith([])))).toMatchObject({ status: 409, data: { scope: "gestion", error: "Ce sondage est déjà terminé." } });
  });

  it("sujet de debat : projet obligatoire et valide, puis creation", async () => {
    expect(failed(await detailActions.creerDebat!(eventWith([]))).status).toBe(400);
    expect(failed(await detailActions.creerDebat!(eventWith([["projectId", "../x"]]))).status).toBe(400);
    expect(calls).toHaveLength(0);
    const ok = await detailActions.creerDebat!(eventWith([["projectId", "pr-1"]]));
    expect(ok).toMatchObject({ scope: "passerelle", sujetId: "su-1", message: expect.stringContaining("sujet de débat est créé") });
    expect(calls[0]).toMatchObject({ name: "createPollDebate", args: ["po-1", "pr-1"] });
  });

  it("evenement : date facultative mais valide, puis creation", async () => {
    expect(failed(await detailActions.creerEvenement!(eventWith([["optionId", "../x"]]))).status).toBe(400);
    expect(calls).toHaveLength(0);
    const ok = await detailActions.creerEvenement!(eventWith([["optionId", "d2"]]));
    expect(ok).toMatchObject({ scope: "passerelle", eventId: "ev-1" });
    expect(calls[0]).toMatchObject({ name: "createPollEvent", args: ["po-1", { optionId: "d2" }] });
    await detailActions.creerEvenement!(eventWith([]));
    expect(calls[1]).toMatchObject({ args: ["po-1", { optionId: undefined }] });
  });

  it("passerelles : projet clos et refus de droits restent lisibles", async () => {
    apiError = new ApiError(403, { error: "PROJECT_CLOSED", message: "x" });
    expect(failed(await detailActions.creerDebat!(eventWith([["projectId", "pr-1"]]))).data.error).toBe("Ce projet est clos : on ne peut plus y rattacher de sujet ni d'événement.");
    apiError = new ApiError(409, { error: "NO_DISAGREEMENT", message: "Une réponse dépasse 60 % : le sondage ne montre pas de désaccord." });
    expect(failed(await detailActions.creerDebat!(eventWith([["projectId", "pr-1"]])))).toMatchObject({ status: 409 });
  });
});

describe("parametres des sondages du groupe", () => {
  it("valide la duree (1 a 90), le seuil (50 a 99) et le minimum de repondants anonymes (3 a 50) avant l'API", async () => {
    for (const fields of [
      [["dureeParDefautJours", "3"], ["seuilDebatPct", "60"], ["seuilAnonymeMin", "2"]],
      [["dureeParDefautJours", "3"], ["seuilDebatPct", "60"], ["seuilAnonymeMin", "51"]],
      [["dureeParDefautJours", "3"], ["seuilDebatPct", "60"], ["seuilAnonymeMin", "4,5"]],
      [["dureeParDefautJours", "0"], ["seuilDebatPct", "60"]],
      [["dureeParDefautJours", "91"], ["seuilDebatPct", "60"]],
      [["dureeParDefautJours", "3"], ["seuilDebatPct", "49"]],
      [["dureeParDefautJours", "3"], ["seuilDebatPct", "100"]],
      [["dureeParDefautJours", "3,5"], ["seuilDebatPct", "60"]],
    ] as Array<Array<[string, string]>>) {
      expect(failed(await settingsActions.updateSondages!(eventWith(fields, { id: "g1" }))).status).toBe(400);
    }
    expect(failed(await settingsActions.updateSondages!(eventWith([["dureeParDefautJours", "3"], ["seuilDebatPct", "60"], ["seuilAnonymeMin", "5"]], { id: "../x" }))).status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("enregistre", async () => {
    expect(await settingsActions.updateSondages!(eventWith([["dureeParDefautJours", "7"], ["seuilDebatPct", "70"], ["seuilAnonymeMin", "6"]], { id: "g1" }))).toEqual({ sondagesUpdated: true });
    expect(calls[0]).toMatchObject({ name: "updatePollSettings", args: ["g1", { dureeParDefautJours: 7, seuilDebatPct: 70, seuilAnonymeMin: 6 }] });
  });
});
