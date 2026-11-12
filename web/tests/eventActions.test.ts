import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tranche 10 : actions web des evenements. Les identifiants sont valides au DEBUT de chaque action (aucun appel API pour
 * un identifiant invalide), les entrees sont verifiees avant l'API, les erreurs de l'API deviennent des messages lisibles,
 * et le fichier .ics est relaye avec des en-tetes surs.
 */
const calls: Array<{ name: string; args: unknown[] }> = [];
let apiError: Error | null = null;
let icsEventGroup = "g1";
let updateResult: Record<string, unknown> = { id: "ev-1" };
let icsResponse: Response = new Response("BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n", {
  status: 200,
  headers: { "content-disposition": 'attachment; filename="repas.ics"' },
});

function record(name: string, result: unknown) {
  return async (_event: unknown, ...args: unknown[]) => {
    calls.push({ name, args });
    if (apiError) throw apiError;
    return result;
  };
}

vi.mock("$lib/server/api", () => ({
  api: {
    createEvent: record("createEvent", { id: "ev-1" }),
    proposeEvent: record("proposeEvent", { id: "ev-2" }),
    updateEvent: async (_event: unknown, ...args: unknown[]) => {
      calls.push({ name: "updateEvent", args });
      if (apiError) throw apiError;
      return updateResult;
    },
    respondToEvent: record("respondToEvent", { maReponse: { reponse: "VIENT", personnes: 2, positionAttente: null } }),
    cancelEvent: record("cancelEvent", {}),
    validateEvent: record("validateEvent", {}),
    refuseEvent: record("refuseEvent", {}),
    withdrawEvent: record("withdrawEvent", { ok: true }),
    removeEventResponse: record("removeEventResponse", { ok: true }),
    getEvent: async (_event: unknown, id: string) => {
      calls.push({ name: "getEvent", args: [id] });
      return { id, groupId: icsEventGroup };
    },
    fetchEventIcs: async (_event: unknown, id: string) => {
      calls.push({ name: "fetchEventIcs", args: [id] });
      return icsResponse;
    },
  },
}));

import { ApiError } from "../src/lib/server/apiClient";
import { actions as createActions } from "../src/routes/groupes/[id]/evenements/nouveau/+page.server";
import { actions as detailActions } from "../src/routes/groupes/[id]/evenements/[eventId]/+page.server";
import { actions as editActions } from "../src/routes/groupes/[id]/evenements/[eventId]/modifier/+page.server";
import { GET as icsGet } from "../src/routes/groupes/[id]/evenements/[eventId]/calendrier.ics/+server";

function eventWith(fields: Record<string, string>, params: Record<string, string> = { id: "g1", eventId: "ev-1" }) {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  return { request: new Request("http://localhost/x", { method: "POST", body }), params, cookies: {}, locals: {} } as never;
}

const valid = { titre: "Repas des anciens", categorie: "FETE", startsLocal: "2026-11-15T12:00", inscriptionActive: "on", visibilite: "LISTE" };

interface Failed {
  status: number;
  data: { error?: string; message?: string; scope?: string; values?: unknown };
}
const failed = (r: unknown) => r as Failed;

beforeEach(() => {
  calls.length = 0;
  apiError = null;
  icsEventGroup = "g1";
  updateResult = { id: "ev-1" };
  icsResponse = new Response("BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n", { status: 200, headers: { "content-disposition": 'attachment; filename="repas.ics"' } });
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

describe("creation et proposition", () => {
  it("identifiant de groupe invalide : 400 sans appel", async () => {
    const r = await createActions.enregistrer!(eventWith(valid, { id: "../x" }));
    expect(failed(r).status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("validation locale avant l'API : titre vide, debut manquant, fin avant debut", async () => {
    const invalid: Array<Record<string, string>> = [{ titre: " " }, { startsLocal: "" }, { endsLocal: "2026-11-15T10:00" }];
    for (const over of invalid) {
      const r = await createActions.enregistrer!(eventWith({ ...valid, ...over }));
      expect(failed(r).status).toBe(400);
      expect(failed(r).data.error).toBeTruthy();
      expect(failed(r).data.values).toBeTruthy();
    }
    expect(calls).toHaveLength(0);
  });

  it("TS-M3 : une heure qui n'existe pas (02:30 le 29 mars) est refusee avec un message clair, sans appel", async () => {
    const r = await createActions.enregistrer!(eventWith({ ...valid, startsLocal: "2026-03-29T02:30" }));
    expect(failed(r).status).toBe(400);
    expect(failed(r).data.error).toMatch(/n'existe pas/);
    expect(calls).toHaveLength(0);
  });

  it("rattachement invalide : 400 sans appel", async () => {
    const r = await createActions.enregistrer!(eventWith({ ...valid, projectId: "../../etc" }));
    expect(failed(r).status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("creation : appelle createEvent avec l'heure de Paris en UTC puis redirige vers l'evenement (identifiant encode)", async () => {
    const r = await redirectOf(createActions.enregistrer!(eventWith({ ...valid, mode: "publier", lieu: "Salle" })));
    expect(r).toEqual({ status: 303, location: "/groupes/g1?onglet=agenda&publie=evenement&nouvelle=ev-1" });
    expect(calls[0]).toMatchObject({ name: "createEvent", args: ["g1", { titre: "Repas des anciens", startsAt: "2026-11-15T11:00:00.000Z", lieu: "Salle", categorie: "FETE" }] });
  });

  it("proposition : appelle proposeEvent et redirige vers l'agenda avec le message de proposition", async () => {
    const r = await redirectOf(createActions.enregistrer!(eventWith({ ...valid, mode: "proposer" })));
    expect(r.location).toBe("/groupes/g1?onglet=agenda&publie=proposition&nouvelle=ev-2");
    expect(calls[0]!.name).toBe("proposeEvent");
  });

  it("erreurs de l'API : message adapte (creation) pour 403, projet clos, 429 ; la saisie est conservee", async () => {
    apiError = new ApiError(403, { error: "FORBIDDEN", message: "Seul un administrateur..." });
    let r = await createActions.enregistrer!(eventWith(valid));
    expect(failed(r)).toMatchObject({ status: 403, data: { error: "Vous ne pouvez pas créer d'événement dans ce groupe." } });
    expect(failed(r).data.values).toBeTruthy();
    apiError = new ApiError(403, { error: "PROJECT_CLOSED", message: "Ce projet est clos" });
    r = await createActions.enregistrer!(eventWith(valid));
    expect(failed(r).data.error).toBe("Ce projet est clos : on ne peut plus lui rattacher d'événement.");
    apiError = new ApiError(429, { error: "TOO_MANY_EVENTS", message: "Trop d'evenements" });
    r = await createActions.enregistrer!(eventWith(valid));
    expect(failed(r)).toMatchObject({ status: 429, data: { error: "Trop d'evenements" } });
  });

  it("une erreur inattendue (reseau) n'est pas avalee", async () => {
    apiError = new TypeError("fetch failed");
    await expect(createActions.enregistrer!(eventWith(valid))).rejects.toThrow("fetch failed");
  });
});

describe("modification", () => {
  it("identifiants valides au debut, puis redirection vers l'evenement", async () => {
    expect(failed(await editActions.enregistrer!(eventWith(valid, { id: "g1", eventId: "../x" }))).status).toBe(400);
    expect(calls).toHaveLength(0);
    const r = await redirectOf(editActions.enregistrer!(eventWith(valid)));
    expect(r.location).toBe("/groupes/g1/evenements/ev-1?modifie=1");
    expect(calls[0]!.name).toBe("updateEvent");
  });

  it("TS-M3 : seuls les champs reellement modifies partent a l'API (les secondes d'un debut existant ne sont pas touchees)", async () => {
    const initial = { ...valid, titre: "Repas des anciens", description: "", lieu: "", endsLocal: "", projectId: "", placesMax: "", repondreAvantLocal: "", listeAttenteActive: false, inscriptionActive: true, personnesMax: "5" };
    const init = JSON.stringify(initial);
    await redirectOf(editActions.enregistrer!(eventWith({ ...valid, titre: "Repas des voisins", initial: init })));
    const body = calls[0]!.args[1] as Record<string, unknown>;
    expect(body).toEqual({ titre: "Repas des voisins" });
  });

  it("TS-M3 : un champ de date change est envoye, l'autre non", async () => {
    const initial = { ...valid, description: "", lieu: "", endsLocal: "2026-11-15T14:00", projectId: "", placesMax: "", repondreAvantLocal: "", listeAttenteActive: false, inscriptionActive: true, personnesMax: "5" };
    await redirectOf(editActions.enregistrer!(eventWith({ ...valid, endsLocal: "2026-11-15T15:00", initial: JSON.stringify(initial) })));
    expect(calls[0]!.args[1]).toEqual({ endsAt: "2026-11-15T14:00:00.000Z" });
  });

  it("sans instantane initial (ou illisible) : tout est envoye comme avant", async () => {
    await redirectOf(editActions.enregistrer!(eventWith({ ...valid, initial: "{pas du json" })));
    expect(calls[0]!.args[1]).toMatchObject({ titre: "Repas des anciens", startsAt: "2026-11-15T11:00:00.000Z" });
  });

  it("SEC-M2 : quand l'API n'a envoye aucun nouvel avis (plafond), la redirection le signale", async () => {
    updateResult = { id: "ev-1", avisNonEnvoye: true };
    const r = await redirectOf(editActions.enregistrer!(eventWith(valid)));
    expect(r.location).toBe("/groupes/g1/evenements/ev-1?modifie=1&sansavis=1");
  });

  it("409 (annule, termine) : message de l'API, statut 409", async () => {
    apiError = new ApiError(409, { error: "NOT_EDITABLE", message: "Cet evenement est annule" });
    expect(failed(await editActions.enregistrer!(eventWith(valid))).status).toBe(409);
  });
});

describe("reponse", () => {
  it("identifiants invalides : aucun appel", async () => {
    const r = await detailActions.repondre!(eventWith({ reponse: "VIENT" }, { id: "g1", eventId: "a/b" }));
    expect(failed(r).status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("reponse inconnue ou absente : 400 ; nombre de personnes hors 1-20 ou non entier : 400", async () => {
    for (const fields of [{}, { reponse: "EN_ATTENTE" }, { reponse: "BOF" }, { reponse: "VIENT", personnes: "0" }, { reponse: "VIENT", personnes: "21" }, { reponse: "VIENT", personnes: "1.5" }, { reponse: "VIENT", personnes: "abc" }]) {
      const r = await detailActions.repondre!(eventWith(fields as Record<string, string>));
      expect(failed(r).status, JSON.stringify(fields)).toBe(400);
      expect(failed(r).data.scope).toBe("reponse");
    }
    expect(calls).toHaveLength(0);
  });

  it("message de confirmation (pour la region status) et personnes par defaut a 1", async () => {
    const r = await detailActions.repondre!(eventWith({ reponse: "VIENT", personnes: "2" }));
    expect(r).toEqual({ scope: "reponse", message: "Réponse enregistrée : Je viens (2 personnes)." });
    expect(calls[0]).toMatchObject({ name: "respondToEvent", args: ["ev-1", { reponse: "VIENT", personnes: 2 }] });
    await detailActions.repondre!(eventWith({ reponse: "PEUT_ETRE" }));
    expect(calls[1]!.args[1]).toEqual({ reponse: "PEUT_ETRE", personnes: 1 });
  });

  it("complet : l'API refuse (409) et le message est restitue", async () => {
    apiError = new ApiError(409, { error: "EVENT_FULL", message: "Cet événement est complet." });
    const r = await detailActions.repondre!(eventWith({ reponse: "VIENT" }));
    expect(failed(r)).toMatchObject({ status: 409, data: { scope: "reponse", error: "Cet événement est complet." } });
  });
});

describe("gestion : annulation, validation, refus", () => {
  it("annuler : motif facultatif, borne, sans caractere nul ; ids valides", async () => {
    expect(failed(await detailActions.annuler!(eventWith({}, { id: "g1", eventId: "x y" }))).status).toBe(400);
    expect(failed(await detailActions.annuler!(eventWith({ motif: "a\u0000" }))).status).toBe(400);
    expect(failed(await detailActions.annuler!(eventWith({ motif: "x".repeat(501) }))).status).toBe(400);
    expect(calls).toHaveLength(0);
    expect(await detailActions.annuler!(eventWith({ motif: "  Orage  " }))).toMatchObject({ scope: "gestion" });
    expect(calls[0]).toMatchObject({ name: "cancelEvent", args: ["ev-1", "Orage"] });
    await detailActions.annuler!(eventWith({ motif: "  " }));
    expect(calls[1]!.args[1]).toBeNull();
  });

  it("refuser : le motif est OBLIGATOIRE (aucun appel sans motif)", async () => {
    const r = await detailActions.refuser!(eventWith({ motif: "   " }));
    expect(failed(r)).toMatchObject({ status: 400, data: { scope: "gestion" } });
    expect(failed(r).data.error).toContain("obligatoire");
    expect(calls).toHaveLength(0);
    expect(await detailActions.refuser!(eventWith({ motif: "Date prise" }))).toMatchObject({ scope: "gestion" });
    expect(calls[0]).toMatchObject({ name: "refuseEvent", args: ["ev-1", "Date prise"] });
  });

  it("valider : appelle l'API ; 409 deja traitee restitue", async () => {
    expect(await detailActions.valider!(eventWith({}))).toMatchObject({ scope: "gestion" });
    apiError = new ApiError(409, { error: "ALREADY_DECIDED", message: "Cette proposition a deja ete traitee." });
    expect(failed(await detailActions.valider!(eventWith({}))).status).toBe(409);
  });
});

describe("retrait d'une proposition et d'une reponse", () => {
  it("retirer sa proposition : identifiants valides, appel API, redirection vers l'agenda", async () => {
    expect(failed(await detailActions.retirer!(eventWith({}, { id: "g1", eventId: "a/b" }))).status).toBe(400);
    expect(calls).toHaveLength(0);
    const r = await redirectOf(detailActions.retirer!(eventWith({})));
    expect(r.location).toBe("/groupes/g1/agenda?retiree=1");
    expect(calls[0]).toMatchObject({ name: "withdrawEvent", args: ["ev-1"] });
  });

  it("retirer une reponse : le userId est verifie, le message nomme l'action", async () => {
    expect(failed(await detailActions.retirerReponse!(eventWith({ userId: "../x" }))).status).toBe(400);
    expect(failed(await detailActions.retirerReponse!(eventWith({}))).status).toBe(400);
    expect(calls).toHaveLength(0);
    const r = await detailActions.retirerReponse!(eventWith({ userId: "u-2" }));
    expect(r).toMatchObject({ scope: "gestion", message: expect.stringContaining("retirée") });
    expect(calls[0]).toMatchObject({ name: "removeEventResponse", args: ["ev-1", "u-2"] });
  });

  it("erreurs de l'API : message et statut conserves", async () => {
    apiError = new ApiError(404, { error: "NOT_FOUND", message: "Cette personne n'a pas repondu a cet evenement." });
    expect(failed(await detailActions.retirerReponse!(eventWith({ userId: "u-2" }))).status).toBe(404);
    apiError = new ApiError(409, { error: "ALREADY_DECIDED", message: "Deja traitee." });
    expect(failed(await detailActions.retirer!(eventWith({}))).status).toBe(409);
  });
});

describe("telechargement .ics", () => {
  it("un evenement d'un AUTRE groupe ne se telecharge pas sous l'adresse de celui-ci (404, fichier non demande)", async () => {
    icsEventGroup = "g-autre";
    await expect(icsGet({ params: { id: "g1", eventId: "ev-1" }, request: new Request("http://localhost/x"), cookies: {}, locals: {} } as never)).rejects.toMatchObject({ status: 404 });
    expect(calls.map((c) => c.name)).toEqual(["getEvent"]);
  });

  const get = (params: Record<string, string>) => icsGet({ params, request: new Request("http://localhost/x"), cookies: {}, locals: {} } as never);

  it("identifiants invalides : 404 sans appel", async () => {
    await expect(get({ id: "g1", eventId: "../x" })).rejects.toMatchObject({ status: 404 });
    expect(calls).toHaveLength(0);
  });

  it("relaie le fichier avec des en-tetes surs", async () => {
    const res = await get({ id: "g1", eventId: "ev-1" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="repas.ics"');
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).toContain("BEGIN:VCALENDAR");
  });

  it("un nom de fichier suspect de l'API n'est jamais recopie dans l'en-tete", async () => {
    icsResponse = new Response("x", { status: 200, headers: { "content-disposition": 'attachment; filename="a\\"; evil=1.ics"' } });
    const res = await get({ id: "g1", eventId: "ev-1" });
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="evenement.ics"');
  });

  it("403 et 404 de l'API -> 404 ; 409 -> 409 ; autre erreur -> 502", async () => {
    for (const [api, expected] of [[403, 404], [404, 404], [409, 409], [500, 502]] as const) {
      icsResponse = new Response("{}", { status: api });
      await expect(get({ id: "g1", eventId: "ev-1" })).rejects.toMatchObject({ status: expected });
    }
  });
});
