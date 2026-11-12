import { describe, expect, it } from "vitest";
import { SeatLockBusyError } from "../src/lib/keyedQueue";
import { buildAppHarness } from "./support/appHarness";

/**
 * Tranche 10 : routes HTTP des evenements (statuts, contrat, permissions negatives, erreurs typees, .ics) sur l'application
 * complete cablee avec des depots en memoire et de vrais cookies de session signes. Les routes lisent la vraie horloge :
 * les dates des tests sont relatives a `Date.now()`.
 */
const DAY = 86_400_000;
const inDays = (n: number, hours = 12) => {
  const d = new Date(Date.now() + n * DAY);
  d.setUTCHours(hours, 0, 0, 0);
  return d.toISOString();
};

async function setup() {
  const harness = buildAppHarness();
  const { groupRepo, projectRepo, authRepo } = harness.repos;
  const group = await groupRepo.createGroup({ name: "Village du Lac" });
  const other = await groupRepo.createGroup({ name: "Autre village" });
  const users: Record<string, string> = {};
  for (const [key, role, g, status] of [
    ["admin", "ADMINISTRATEUR", group.id, "ACTIF"],
    ["mod", "MODERATEUR", group.id, "ACTIF"],
    ["member", "MEMBRE", group.id, "ACTIF"],
    ["member2", "MEMBRE", group.id, "ACTIF"],
    ["pending", "MEMBRE", group.id, "EN_ATTENTE"],
    ["stranger", "ADMINISTRATEUR", other.id, "ACTIF"],
  ] as const) {
    const u = await authRepo.createUser({ email: `${key}@example.test`, name: key });
    users[key] = u.id;
    await groupRepo.createMembership({ userId: u.id, groupId: g, role, status });
  }
  const project = await projectRepo.createProject({ groupId: group.id, name: "Lac", createdByUserId: users.admin! });

  async function call(method: string, path: string, who: string | null, body?: unknown) {
    const headers: Record<string, string> = {};
    if (who) headers.cookie = await harness.cookieFor(users[who]!);
    if (body !== undefined) headers["content-type"] = "application/json";
    return harness.app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  }
  return { ...harness, call, group, other, project, users };
}

interface Payload {
  id: string;
  error: string;
  message: string;
  titre: string;
  statut: string;
  statutAffiche: string;
  categorie: string;
  startsAt: string;
  itineraireUrl: string | null;
  placesRestantes: number | null;
  complet: boolean;
  visibiliteParticipants: string;
  maReponse: { reponse: string; personnes: number; positionAttente: number | null } | null;
  totaux: { vient: number; peutEtre: number; enAttente: number };
  canEdit: boolean;
  canCancel: boolean;
  canDecide: boolean;
  canRespond: boolean;
  motifRefus: string | null;
  motifAnnulation: string | null;
  organizerUserId: string;
  evenement: Payload | null;
  items: Payload[];
  total: number;
  limit: number;
  vient: Array<{ nom: string }> | null;
  peutEtre: Array<{ nom: string }> | null;
  enAttente: unknown[] | null;
}
const json = (res: Response) => res.json() as Promise<Payload>;

const valid = () => ({ titre: "Repas des anciens", categorie: "FETE", startsAt: inDays(20), endsAt: inDays(20, 15), lieu: "Salle des fetes, 3 rue du Lac" });

describe("POST /groups/{id}/evenements", () => {
  it("401 sans session", async () => {
    const { call, group } = await setup();
    expect((await call("POST", `/groups/${group.id}/evenements`, null, valid())).status).toBe(401);
  });

  it("201 pour un administrateur : representation complete, lien Itineraire, statut a venir", async () => {
    const { call, group, users } = await setup();
    const res = await call("POST", `/groups/${group.id}/evenements`, "admin", valid());
    expect(res.status).toBe(201);
    const body = await json(res);
    expect(body).toMatchObject({
      titre: "Repas des anciens",
      statut: "PUBLIE",
      statutAffiche: "A_VENIR",
      categorie: "FETE",
      visibiliteParticipants: "LISTE",
      organizerUserId: users.admin,
      canEdit: true,
      canCancel: true,
      canRespond: true,
      placesRestantes: null,
      complet: false,
    });
    expect(body.itineraireUrl).toBe("https://www.openstreetmap.org/search?query=Salle%20des%20fetes%2C%203%20rue%20du%20Lac");
    expect(body).not.toHaveProperty("noticeRevision");
    expect(body).not.toHaveProperty("rappelAt");
  });

  it("403 : membre simple, membre en attente, administrateur d'un autre groupe", async () => {
    const { call, group } = await setup();
    for (const who of ["member", "pending", "stranger"]) {
      const res = await call("POST", `/groups/${group.id}/evenements`, who, valid());
      expect(res.status, who).toBe(403);
      expect((await json(res)).error).toBe("FORBIDDEN");
    }
  });

  it("400 typee sur les entrees invalides (jamais 500) : NUL, surrogate isole, dates, places, categorie, mauvais JSON", async () => {
    const { call, group } = await setup();
    const bad: Array<Record<string, unknown>> = [
      { titre: "a\u0000b" },
      { titre: "a\ud800" },
      { titre: "" },
      { titre: "a\nb" },
      { titre: "x".repeat(121) },
      { lieu: "x".repeat(201) },
      { lieu: "a\u0000" },
      { description: "a\u0000" },
      { startsAt: "demain" },
      { startsAt: inDays(-2) },
      { endsAt: inDays(19) },
      { placesMax: 0 },
      { placesMax: 1.5 },
      { categorie: "BAL" },
      { visibiliteParticipants: "TOUS" },
      { listeAttenteActive: true },
      { projectId: "a\u0000" },
    ];
    for (const over of bad) {
      const res = await call("POST", `/groups/${group.id}/evenements`, "admin", { ...valid(), ...over });
      expect(res.status, JSON.stringify(over)).toBe(400);
    }
    const nul = await call("POST", `/groups/%00/evenements`, "admin", valid());
    expect(nul.status).toBe(400);
  });

  it("404 : projet d'un autre groupe ; 403 PROJECT_CLOSED : projet clos ; 201 rattache a un projet ouvert", async () => {
    const { call, group, project, other, repos, users } = await setup();
    const foreign = await repos.projectRepo.createProject({ groupId: other.id, name: "Etranger", createdByUserId: users.stranger! });
    expect((await call("POST", `/groups/${group.id}/evenements`, "admin", { ...valid(), projectId: foreign.id })).status).toBe(404);
    const ok = await call("POST", `/groups/${group.id}/evenements`, "admin", { ...valid(), projectId: project.id });
    expect(ok.status).toBe(201);
    await repos.projectRepo.closeProjectIfOpen(project.id, users.admin!, new Date());
    const closed = await call("POST", `/groups/${group.id}/evenements`, "admin", { ...valid(), projectId: project.id });
    expect(closed.status).toBe(403);
  });

  it("429 au-dela de 20 evenements par heure", async () => {
    const { call, group } = await setup();
    for (let i = 0; i < 20; i++) expect((await call("POST", `/groups/${group.id}/evenements`, "admin", valid())).status).toBe(201);
    const res = await call("POST", `/groups/${group.id}/evenements`, "admin", valid());
    expect(res.status).toBe(429);
    expect((await json(res)).error).toBe("TOO_MANY_EVENTS");
  });
});

describe("propositions", () => {
  it("un membre propose (201, en attente), un administrateur ne propose pas (403), un membre en attente non", async () => {
    const { call, group } = await setup();
    const res = await call("POST", `/groups/${group.id}/evenements/propositions`, "member", valid());
    expect(res.status).toBe(201);
    expect(await json(res)).toMatchObject({ statut: "PROPOSE", statutAffiche: "EN_ATTENTE_VALIDATION", canRespond: false, canEdit: true });
    expect((await call("POST", `/groups/${group.id}/evenements/propositions`, "admin", valid())).status).toBe(403);
    expect((await call("POST", `/groups/${group.id}/evenements/propositions`, "pending", valid())).status).toBe(403);
  });

  it("visible de l'auteur et des gestionnaires seulement ; valider -> publie, l'auteur devient organisateur", async () => {
    const { call, group, users } = await setup();
    const created = await json(await call("POST", `/groups/${group.id}/evenements/propositions`, "member", valid()));
    expect((await call("GET", `/agenda/evenements/${created.id}`, "member")).status).toBe(200);
    expect((await call("GET", `/agenda/evenements/${created.id}`, "mod")).status).toBe(200);
    expect((await call("GET", `/agenda/evenements/${created.id}`, "member2")).status).toBe(404);
    expect((await call("POST", `/agenda/evenements/${created.id}/valider`, "member")).status).toBe(403);
    const validated = await call("POST", `/agenda/evenements/${created.id}/valider`, "mod");
    expect(validated.status).toBe(200);
    expect(await json(validated)).toMatchObject({ statut: "PUBLIE", organizerUserId: users.member });
    expect((await call("GET", `/agenda/evenements/${created.id}`, "member2")).status).toBe(200);
    expect((await call("POST", `/agenda/evenements/${created.id}/valider`, "mod")).status).toBe(409);
  });

  it("refuser : motif obligatoire (400), puis 200 avec le motif visible de l'auteur", async () => {
    const { call, group } = await setup();
    const created = await json(await call("POST", `/groups/${group.id}/evenements/propositions`, "member", valid()));
    expect((await call("POST", `/agenda/evenements/${created.id}/refuser`, "admin", {})).status).toBe(400);
    expect((await call("POST", `/agenda/evenements/${created.id}/refuser`, "admin", { motif: "   " })).status).toBe(400);
    const refused = await call("POST", `/agenda/evenements/${created.id}/refuser`, "admin", { motif: "Date deja prise" });
    expect(refused.status).toBe(200);
    expect(await json(refused)).toMatchObject({ statut: "REFUSE", motifRefus: "Date deja prise" });
    expect((await json(await call("GET", `/agenda/evenements/${created.id}`, "member"))).motifRefus).toBe("Date deja prise");
    expect((await call("GET", `/agenda/evenements/${created.id}`, "member2")).status).toBe(404);
  });
});

describe("GET /groups/{id}/evenements et prochain-evenement", () => {
  it("agenda : a venir, filtres, propositions ; membre en attente et autre groupe -> 403", async () => {
    const { call, group, project } = await setup();
    await call("POST", `/groups/${group.id}/evenements`, "admin", { ...valid(), titre: "B", startsAt: inDays(30), endsAt: null, categorie: "REUNION" });
    await call("POST", `/groups/${group.id}/evenements`, "admin", { ...valid(), titre: "A", startsAt: inDays(10), endsAt: null, projectId: project.id });
    await call("POST", `/groups/${group.id}/evenements/propositions`, "member", { ...valid(), titre: "P" });
    const titles = async (q: string, who = "member2") => {
      const res = await call("GET", `/groups/${group.id}/evenements${q}`, who);
      expect(res.status).toBe(200);
      return (await json(res)).items.map((i) => i.titre);
    };
    expect(await titles("")).toEqual(["A", "B"]);
    expect(await titles(`?projectId=${project.id}`)).toEqual(["A"]);
    expect(await titles("?categorie=REUNION")).toEqual(["B"]);
    expect(await titles("?section=PROPOSITIONS")).toEqual([]);
    expect(await titles("?section=PROPOSITIONS", "member")).toEqual(["P"]);
    expect(await titles("?section=PROPOSITIONS", "admin")).toEqual(["P"]);
    expect((await call("GET", `/groups/${group.id}/evenements`, "pending")).status).toBe(403);
    expect((await call("GET", `/groups/${group.id}/evenements`, "stranger")).status).toBe(403);
  });

  it("vue mensuelle : mois obligatoire et valide (400), bornes du mois a Paris", async () => {
    const { call, group } = await setup();
    expect((await call("GET", `/groups/${group.id}/evenements?section=MOIS`, "member")).status).toBe(400);
    expect((await call("GET", `/groups/${group.id}/evenements?section=MOIS&mois=2026-13`, "member")).status).toBe(400);
    expect((await call("GET", `/groups/${group.id}/evenements?section=MOIS&mois=nope`, "member")).status).toBe(400);
    const ok = await call("GET", `/groups/${group.id}/evenements?section=MOIS&mois=2030-05`, "member");
    expect(ok.status).toBe(200);
    expect((await json(ok)).limit).toBe(100);
  });

  it("pagination bornee et parametres invalides -> 400", async () => {
    const { call, group } = await setup();
    expect((await call("GET", `/groups/${group.id}/evenements?limit=0`, "member")).status).toBe(400);
    expect((await call("GET", `/groups/${group.id}/evenements?limit=201`, "member")).status).toBe(400);
    expect((await call("GET", `/groups/${group.id}/evenements?offset=-1`, "member")).status).toBe(400);
    expect((await call("GET", `/groups/${group.id}/evenements?categorie=X`, "member")).status).toBe(400);
    expect((await call("GET", `/groups/${group.id}/evenements?q=%00&projectId=%00`, "member")).status).toBe(400);
    expect((await json(await call("GET", `/groups/${group.id}/evenements?limit=50`, "member"))).limit).toBe(50);
  });

  it("prochain evenement : le plus proche, null s'il n'y en a pas", async () => {
    const { call, group } = await setup();
    expect(await json(await call("GET", `/groups/${group.id}/prochain-evenement`, "member"))).toEqual({ evenement: null });
    await call("POST", `/groups/${group.id}/evenements`, "admin", { ...valid(), titre: "Plus tard", startsAt: inDays(40), endsAt: null });
    await call("POST", `/groups/${group.id}/evenements`, "admin", { ...valid(), titre: "Bientot", startsAt: inDays(5), endsAt: null });
    expect((await json(await call("GET", `/groups/${group.id}/prochain-evenement`, "member"))).evenement?.titre).toBe("Bientot");
    expect((await call("GET", `/groups/${group.id}/prochain-evenement`, "stranger")).status).toBe(403);
    expect((await call("GET", `/groups/${group.id}/prochain-evenement`, null)).status).toBe(401);
  });
});

describe("modification, annulation, lecture", () => {
  async function created(who = "admin") {
    const s = await setup();
    const res = await s.call("POST", `/groups/${s.group.id}/evenements`, who, valid());
    return { ...s, event: await json(res) };
  }

  it("GET : 404 inconnu, 403 autre groupe, 401 sans session", async () => {
    const { call, event } = await created();
    expect((await call("GET", `/agenda/evenements/${event.id}`, "member")).status).toBe(200);
    expect((await call("GET", `/agenda/evenements/${event.id}`, "stranger")).status).toBe(403);
    expect((await call("GET", `/agenda/evenements/${event.id}`, "pending")).status).toBe(403);
    expect((await call("GET", `/agenda/evenements/inconnu`, "member")).status).toBe(404);
    expect((await call("GET", `/agenda/evenements/${event.id}`, null)).status).toBe(401);
    expect((await call("GET", `/agenda/evenements/%00`, "member")).status).toBe(400);
  });

  it("PATCH : 403 membre simple, 200 admin ; 400 sur une fin avant le debut", async () => {
    const { call, event } = await created();
    expect((await call("PATCH", `/agenda/evenements/${event.id}`, "member", { titre: "x" })).status).toBe(403);
    const ok = await call("PATCH", `/agenda/evenements/${event.id}`, "mod", { titre: "Nouveau titre", placesMax: 30 });
    expect(ok.status).toBe(200);
    expect(await json(ok)).toMatchObject({ titre: "Nouveau titre", placesRestantes: 30 });
    expect((await call("PATCH", `/agenda/evenements/${event.id}`, "admin", { endsAt: inDays(1) })).status).toBe(400);
    expect((await call("PATCH", `/agenda/evenements/${event.id}`, "admin", { titre: "a\u0000" })).status).toBe(400);
  });

  it("annuler : 200 Annule avec le motif, 409 ensuite ; membre simple 403 ; plus de reponse (409)", async () => {
    const { call, event } = await created();
    expect((await call("POST", `/agenda/evenements/${event.id}/annuler`, "member", {})).status).toBe(403);
    const res = await call("POST", `/agenda/evenements/${event.id}/annuler`, "admin", { motif: "Orage" });
    expect(res.status).toBe(200);
    expect(await json(res)).toMatchObject({ statut: "ANNULE", statutAffiche: "ANNULE", motifAnnulation: "Orage", canRespond: false });
    expect((await call("POST", `/agenda/evenements/${event.id}/annuler`, "admin", {})).status).toBe(409);
    const answer = await call("PUT", `/agenda/evenements/${event.id}/reponse`, "member", { reponse: "VIENT" });
    expect(answer.status).toBe(409);
    expect((await json(answer)).error).toBe("NOT_PUBLISHED");
    expect((await json(await call("GET", `/agenda/evenements/${event.id}`, "member2"))).statutAffiche).toBe("ANNULE");
  });
});

describe("PUT /evenements/{id}/reponse", () => {
  it("repond, modifie, valide les entrees (400), refuse les non-membres (403)", async () => {
    const s = await setup();
    const event = await json(await s.call("POST", `/groups/${s.group.id}/evenements`, "admin", valid()));
    const put = (who: string, body: unknown) => s.call("PUT", `/agenda/evenements/${event.id}/reponse`, who, body);
    const first = await put("member", { reponse: "VIENT", personnes: 2 });
    expect(first.status).toBe(200);
    expect(await json(first)).toMatchObject({ maReponse: { reponse: "VIENT", personnes: 2 }, totaux: { vient: 2 } });
    expect(await json(await put("member", { reponse: "PEUT_ETRE" }))).toMatchObject({ maReponse: { reponse: "PEUT_ETRE", personnes: 1 }, totaux: { vient: 0, peutEtre: 1 } });
    for (const bad of [{ reponse: "VIENT", personnes: 0 }, { reponse: "VIENT", personnes: 21 }, { reponse: "VIENT", personnes: 1.5 }, { reponse: "EN_ATTENTE" }, {}]) {
      expect((await put("member", bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await put("pending", { reponse: "VIENT" })).status).toBe(403);
    expect((await put("stranger", { reponse: "VIENT" })).status).toBe(403);
  });

  it("complet : 409 EVENT_FULL ; avec liste d'attente : maReponse EN_ATTENTE rang 1", async () => {
    const s = await setup();
    const full = await json(await s.call("POST", `/groups/${s.group.id}/evenements`, "admin", { ...valid(), placesMax: 1 }));
    await s.call("PUT", `/agenda/evenements/${full.id}/reponse`, "member", { reponse: "VIENT" });
    const refused = await s.call("PUT", `/agenda/evenements/${full.id}/reponse`, "member2", { reponse: "VIENT" });
    expect(refused.status).toBe(409);
    expect((await json(refused)).error).toBe("EVENT_FULL");
    const withQueue = await json(await s.call("POST", `/groups/${s.group.id}/evenements`, "admin", { ...valid(), placesMax: 1, listeAttenteActive: true }));
    await s.call("PUT", `/agenda/evenements/${withQueue.id}/reponse`, "member", { reponse: "VIENT" });
    const queued = await s.call("PUT", `/agenda/evenements/${withQueue.id}/reponse`, "member2", { reponse: "VIENT" });
    expect(queued.status).toBe(200);
    expect(await json(queued)).toMatchObject({ complet: true, maReponse: { reponse: "EN_ATTENTE", positionAttente: 1 } });
  });
});

describe("GET /evenements/{id}/participants : visibilite", () => {
  it("NOMBRE : aucun nom pour un simple membre (corps entier verifie), noms pour l'administrateur", async () => {
    const s = await setup();
    const event = await json(await s.call("POST", `/groups/${s.group.id}/evenements`, "admin", { ...valid(), categorie: "REUNION" }));
    expect(event.visibiliteParticipants).toBe("NOMBRE");
    await s.call("PUT", `/agenda/evenements/${event.id}/reponse`, "member", { reponse: "VIENT", personnes: 2 });
    await s.call("PUT", `/agenda/evenements/${event.id}/reponse`, "mod", { reponse: "PEUT_ETRE" });
    const asMember = await s.call("GET", `/agenda/evenements/${event.id}/participants`, "member2");
    const text = await asMember.text();
    expect(asMember.status).toBe(200);
    expect(JSON.parse(text)).toMatchObject({ visibilite: "NOMBRE", vient: null, peutEtre: null, totaux: { vient: 2, peutEtre: 1 } });
    for (const secret of ["member", s.users.member!, s.users.mod!]) expect(text).not.toContain(secret);
    // les autres reponses (detail, liste) ne contiennent pas non plus de noms de participants
    const detailText = await (await s.call("GET", `/agenda/evenements/${event.id}`, "member2")).text();
    expect(detailText).not.toContain(s.users.member!);
    const asAdmin = await json(await s.call("GET", `/agenda/evenements/${event.id}/participants`, "admin"));
    expect(asAdmin.vient?.map((p) => p.nom)).toEqual(["member"]);
    expect(asAdmin.enAttente).toEqual([]);
  });

  it("LISTE : les membres voient les noms des inscrits et des peut-etre", async () => {
    const s = await setup();
    const event = await json(await s.call("POST", `/groups/${s.group.id}/evenements`, "admin", valid()));
    await s.call("PUT", `/agenda/evenements/${event.id}/reponse`, "member", { reponse: "VIENT" });
    const res = await json(await s.call("GET", `/agenda/evenements/${event.id}/participants`, "member2"));
    expect(res.vient?.map((p) => p.nom)).toEqual(["member"]);
    expect(res.enAttente).toBeNull();
    expect((await s.call("GET", `/agenda/evenements/${event.id}/participants`, "stranger")).status).toBe(403);
  });
});

describe("GET /evenements/{id}/calendrier.ics", () => {
  it("renvoie un fichier text/calendar valide, en piece jointe, sans injection de propriete", async () => {
    const s = await setup();
    const evil = "Fete\r\nATTENDEE:mailto:pirate@example.test";
    // le titre ne peut pas contenir de saut de ligne (400) ; l'injection par la description est neutralisee
    expect((await s.call("POST", `/groups/${s.group.id}/evenements`, "admin", { ...valid(), titre: evil })).status).toBe(400);
    const event = await json(await s.call("POST", `/groups/${s.group.id}/evenements`, "admin", { ...valid(), description: `Ligne 1\r\nATTENDEE:mailto:pirate@example.test\nLigne 3, avec; ponctuation` }));
    const res = await s.call("GET", `/agenda/evenements/${event.id}/calendrier.ics`, "member");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/calendar");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="repas-des-anciens.ics"');
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    const text = await res.text();
    expect(text.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(text).toContain(`UID:${event.id}@laccord`);
    expect(text).not.toMatch(/^ATTENDEE:/m);
    // Les lignes de plus de 75 octets sont pliées : on déplie comme un client de calendrier.
    const unfolded = text.replace(/\r\n /g, "");
    expect(unfolded).toContain("Ligne 1\\nATTENDEE:mailto:pirate@example.test\\nLigne 3\\, avec\\; ponctuation");
  });

  it("403 non-membre/autre groupe, 404 inconnu, 401 sans session, 409 pour une proposition", async () => {
    const s = await setup();
    const event = await json(await s.call("POST", `/groups/${s.group.id}/evenements`, "admin", valid()));
    expect((await s.call("GET", `/agenda/evenements/${event.id}/calendrier.ics`, "stranger")).status).toBe(403);
    expect((await s.call("GET", `/agenda/evenements/${event.id}/calendrier.ics`, "pending")).status).toBe(403);
    expect((await s.call("GET", `/agenda/evenements/inconnu/calendrier.ics`, "member")).status).toBe(404);
    expect((await s.call("GET", `/agenda/evenements/${event.id}/calendrier.ics`, null)).status).toBe(401);
    const proposal = await json(await s.call("POST", `/groups/${s.group.id}/evenements/propositions`, "member", valid()));
    expect((await s.call("GET", `/agenda/evenements/${proposal.id}/calendrier.ics`, "member")).status).toBe(409);
    expect((await s.call("GET", `/agenda/evenements/${proposal.id}/calendrier.ics`, "member2")).status).toBe(404);
  });
});

describe("collision de routes avec le flux temps reel", () => {
  it("GET /evenements/flux reste le flux SSE des notifications (jamais un evenement d'agenda), et l'agenda vit sous /agenda/evenements", async () => {
    const { call } = await setup();
    const sse = await call("GET", "/evenements/flux", "member");
    expect(sse.status).toBe(200);
    expect(sse.headers.get("content-type")).toContain("text/event-stream");
    await sse.body?.cancel();
    // un identifiant « flux » dans l'agenda est simplement un evenement inconnu
    expect((await call("GET", "/agenda/evenements/flux", "member")).status).toBe(404);
  });
});

describe("iteration 2 : retrait de proposition et de reponses, plafond de personnes", () => {
  it("DELETE /agenda/evenements/{id} : l'auteur retire sa proposition (200), un autre membre 404, la proposition disparait", async () => {
    const { call, group } = await setup();
    const created = await json(await call("POST", `/groups/${group.id}/evenements/propositions`, "member", valid()));
    expect(created.statut).toBe("PROPOSE");
    expect(created).toMatchObject({ canWithdraw: true });
    expect((await call("DELETE", `/agenda/evenements/${created.id}`, "member2")).status).toBe(404);
    expect((await call("DELETE", `/agenda/evenements/${created.id}`, null)).status).toBe(401);
    expect((await call("DELETE", `/agenda/evenements/${created.id}`, "member")).status).toBe(200);
    expect((await call("GET", `/agenda/evenements/${created.id}`, "admin")).status).toBe(404);
  });

  it("DELETE .../reponses/{userId} : 403 pour un membre, 200 pour l'organisateur, 404 sans reponse ; la reponse disparait", async () => {
    const { call, group, users } = await setup();
    const e = await json(await call("POST", `/groups/${group.id}/evenements`, "admin", valid()));
    await call("PUT", `/agenda/evenements/${e.id}/reponse`, "member", { reponse: "VIENT", personnes: 2 });
    expect((await call("DELETE", `/agenda/evenements/${e.id}/reponses/${users.member}`, "member2")).status).toBe(403);
    expect((await call("DELETE", `/agenda/evenements/${e.id}/reponses/${users.member2}`, "admin")).status).toBe(404);
    expect((await call("DELETE", `/agenda/evenements/${e.id}/reponses/${users.member}`, "admin")).status).toBe(200);
    expect((await json(await call("GET", `/agenda/evenements/${e.id}`, "member"))).maReponse).toBeNull();
  });

  it("plafond de personnes : 6 personnes refusees par defaut (400), personnesMax expose dans la representation", async () => {
    const { call, group } = await setup();
    const e = await json(await call("POST", `/groups/${group.id}/evenements`, "admin", valid()));
    expect(e).toMatchObject({ personnesMax: 5 });
    const res = await call("PUT", `/agenda/evenements/${e.id}/reponse`, "member", { reponse: "VIENT", personnes: 6 });
    expect(res.status).toBe(400);
    expect((await json(res)).error).toBe("INVALID_INPUT");
  });
});

describe("DB-M2 : file saturee -> 503 + Retry-After", () => {
  it("une rafale refusee par la file renvoie 503 BUSY avec Retry-After, pas 500", async () => {
    const { call, group, repos } = await setup();
    const e = await json(await call("POST", `/groups/${group.id}/evenements`, "admin", valid()));
    repos.eventRepo.withSeatLock = async () => {
      throw new SeatLockBusyError();
    };
    const res = await call("PUT", `/agenda/evenements/${e.id}/reponse`, "member", { reponse: "VIENT" });
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("2");
    expect((await json(res)).error).toBe("BUSY");
  });
});

describe("SEC-M2 : reponse de modification", () => {
  it("PATCH renvoie avisNonEnvoye (faux tant que le plafond d'avis n'est pas atteint)", async () => {
    const { call, group } = await setup();
    const e = await json(await call("POST", `/groups/${group.id}/evenements`, "admin", valid()));
    const res = await call("PATCH", `/agenda/evenements/${e.id}`, "admin", { lieu: "Salle B" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ lieu: "Salle B", avisNonEnvoye: false });
  });
});

describe("SEC-m3 : limite de debit par utilisateur sur les routes d'ecriture", () => {
  it("le 31e PUT de reponse en une minute est refuse (429 + Retry-After), un autre membre n'est pas touche, les lectures non plus", async () => {
    const { call, group } = await setup();
    const e = await json(await call("POST", `/groups/${group.id}/evenements`, "admin", valid()));
    const statuses: number[] = [];
    for (let i = 0; i < 31; i += 1) statuses.push((await call("PUT", `/agenda/evenements/${e.id}/reponse`, "member", { reponse: i % 2 ? "VIENT" : "PEUT_ETRE" })).status);
    expect(statuses.slice(0, 30).every((s) => s === 200)).toBe(true);
    expect(statuses[30]).toBe(429);
    const blocked = await call("PUT", `/agenda/evenements/${e.id}/reponse`, "member", { reponse: "VIENT" });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await json(blocked)).error).toBe("RATE_LIMITED");
    expect((await call("PUT", `/agenda/evenements/${e.id}/reponse`, "member2", { reponse: "VIENT" })).status).toBe(200);
    expect((await call("GET", `/agenda/evenements/${e.id}`, "member")).status).toBe(200);
  });

  it("la 31e modification en une minute est refusee (429)", async () => {
    const { call, group } = await setup();
    const e = await json(await call("POST", `/groups/${group.id}/evenements`, "admin", valid()));
    let last = 0;
    for (let i = 0; i < 31; i += 1) last = (await call("PATCH", `/agenda/evenements/${e.id}`, "admin", { description: `v${i}` })).status;
    expect(last).toBe(429);
  });
});

describe("routes de creation : la relecture ne transforme pas un succes en erreur", () => {
  it("si la relecture du detail echoue apres l'ecriture, l'evenement existe et la reponse est un 201 (pas un 500)", async () => {
    const { call, group, repos } = await setup();
    repos.eventRepo.totalsFor = async () => {
      throw new Error("lecture indisponible");
    };
    const res = await call("POST", `/groups/${group.id}/evenements`, "admin", valid());
    expect(res.status).toBe(201);
    const body = await json(res);
    expect(body).toMatchObject({ titre: "Repas des anciens", statut: "PUBLIE" });
    expect(repos.eventRepo.events).toHaveLength(1);
  });

  it("idem pour une proposition", async () => {
    const { call, group, repos } = await setup();
    repos.eventRepo.totalsFor = async () => {
      throw new Error("lecture indisponible");
    };
    const res = await call("POST", `/groups/${group.id}/evenements/propositions`, "member", valid());
    expect(res.status).toBe(201);
    expect(await json(res)).toMatchObject({ statut: "PROPOSE" });
  });
});
