import { describe, expect, it } from "vitest";
import { buildAppHarness } from "./support/appHarness";

/**
 * Tranche 11 : routes HTTP des sondages (statuts, contrat, permissions negatives, erreurs typees, secret) sur l'application
 * complete cablee avec des depots en memoire et de vrais cookies de session signes.
 */
const DAY = 86_400_000;
const inDays = (n: number, hours = 18) => {
  const d = new Date(Date.now() + n * DAY);
  d.setUTCHours(hours, 0, 0, 0);
  return d.toISOString();
};

async function setup(limits?: { respondPerMinute: number; managePerMinute: number }) {
  const harness = buildAppHarness();
  void limits;
  const { groupRepo, projectRepo, authRepo } = harness.repos;
  const group = await groupRepo.createGroup({ name: "Village du Lac" });
  const other = await groupRepo.createGroup({ name: "Autre village" });
  const users: Record<string, string> = {};
  for (const [key, role, g, status] of [
    ["admin", "ADMINISTRATEUR", group.id, "ACTIF"],
    ["mod", "MODERATEUR", group.id, "ACTIF"],
    ["member", "MEMBRE", group.id, "ACTIF"],
    ["member2", "MEMBRE", group.id, "ACTIF"],
    ["member3", "MEMBRE", group.id, "ACTIF"],
    ["pending", "MEMBRE", group.id, "EN_ATTENTE"],
    ["stranger", "ADMINISTRATEUR", other.id, "ACTIF"],
  ] as const) {
    const u = await authRepo.createUser({ email: `${key}@example.test`, name: key });
    users[key] = u.id;
    await groupRepo.createMembership({ userId: u.id, groupId: g, role, status });
  }
  const project = await projectRepo.createProject({ groupId: group.id, name: "Lac", createdByUserId: users.admin! });

  async function call(method: string, path: string, who: string | null, body?: unknown, rawBody?: string) {
    const headers: Record<string, string> = {};
    if (who) headers.cookie = await harness.cookieFor(users[who]!);
    if (body !== undefined || rawBody !== undefined) headers["content-type"] = "application/json";
    return harness.app.request(path, { method, headers, body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)) });
  }
  return { ...harness, call, group, other, project, users };
}

interface Payload {
  id: string;
  error: string;
  message: string;
  question: string;
  statut: string;
  anonyme: boolean;
  resultatsApresReponse: boolean;
  multiple: boolean;
  aRepondu: boolean;
  participantCount: number;
  options: Array<{ id: string; label: string | null; startsAt: string | null }>;
  monChoix: Array<{ optionId: string; valeur: string }> | null;
  resultatsVisibles: boolean;
  resultatsMasquesRaison: string | null;
  canRespond: boolean;
  canClose: boolean;
  canCreateDebate: boolean;
  desaccord: boolean | null;
  visible: boolean;
  raison: string | null;
  resultats: { repondants: number; options: Array<{ nombre: number; pourcentage: number; meilleure: boolean }>; meilleuresOptions: string[] } | null;
  items: Payload[];
  total: number;
  limit: number;
  sondage: Payload | null;
  participants: Array<{ nom: string }>;
  sujetId: string;
  eventId: string;
  created: boolean;
  dureeParDefautJours: number;
  seuilDebatPct: number;
}
const json = (res: Response) => res.json() as Promise<Payload>;

const choix = (over: Record<string, unknown> = {}) => ({ question: "Quel theme pour la fete ?", format: "CHOIX", options: ["Annees 80", "Medieval", "Western"], ...over });
const dates = (over: Record<string, unknown> = {}) => ({ question: "Quand organiser la reunion ?", format: "DATES", dates: [{ startsAt: inDays(10) }, { startsAt: inDays(12) }, { startsAt: inDays(14) }], ...over });

describe("POST /groups/{id}/sondages", () => {
  it("cree un sondage a choix : anonyme par defaut, mention indicative, 201", async () => {
    const t = await setup();
    const res = await t.call("POST", `/groups/${t.group.id}/sondages`, "admin", choix());
    expect(res.status).toBe(201);
    const body = await json(res);
    expect(body).toMatchObject({ statut: "EN_COURS", anonyme: true, resultatsApresReponse: false, multiple: false, aRepondu: false, participantCount: null, seuilAnonymeMin: 5, canRespond: true, canClose: true });
    expect(body.options.map((o) => o.label)).toEqual(["Annees 80", "Medieval", "Western"]);
  });

  it("sondage de dates : nominatif par defaut, resultats apres reponse", async () => {
    const t = await setup();
    const body = await json(await t.call("POST", `/groups/${t.group.id}/sondages`, "mod", dates()));
    expect(body).toMatchObject({ anonyme: false, resultatsApresReponse: true });
  });

  it("401 sans session ; 403 membre, en attente, autre groupe", async () => {
    const t = await setup();
    const url = `/groups/${t.group.id}/sondages`;
    expect((await t.call("POST", url, null, choix())).status).toBe(401);
    for (const who of ["member", "pending", "stranger"]) expect((await t.call("POST", url, who, choix())).status).toBe(403);
    expect(t.repos.pollRepo.polls).toHaveLength(0);
  });

  it("400 typees : JSON mal forme, format inconnu, options en double, anonyme + resultats apres reponse, NUL, dates passees", async () => {
    const t = await setup();
    const url = `/groups/${t.group.id}/sondages`;
    const malformed = await t.call("POST", url, "admin", undefined, "{pas du json");
    expect(malformed.status).toBe(400);
    expect((await json(malformed)).error).toBe("INVALID_JSON");
    for (const bad of [
      choix({ format: "AUTRE" }),
      choix({ options: ["A", "a"] }),
      choix({ options: ["A"] }),
      choix({ anonyme: true, resultatsApresReponse: true }),
      choix({ question: "a\u0000b" }),
      choix({ question: "x".repeat(201) }),
      choix({ options: ["A", "b\u0007"] }),
      choix({ dureeJours: 0 }),
      dates({ dates: [{ startsAt: inDays(-3) }, { startsAt: inDays(3) }] }),
      dates({ multiple: true }),
    ]) {
      const res = await t.call("POST", url, "admin", bad);
      expect(res.status).toBe(400);
      expect(["INVALID_INPUT"]).toContain((await json(res)).error);
    }
    expect(t.repos.pollRepo.polls).toHaveLength(0);
  });

  it("projet : rattache, introuvable (autre groupe), clos refuse (403 PROJECT_CLOSED)", async () => {
    const t = await setup();
    const url = `/groups/${t.group.id}/sondages`;
    expect((await json(await t.call("POST", url, "admin", choix({ projectId: t.project.id })))).options).toHaveLength(3);
    expect((await t.call("POST", url, "admin", choix({ projectId: "inconnu" }))).status).toBe(404);
    await t.repos.projectRepo.closeProjectIfOpen(t.project.id, t.users.admin!, new Date());
    const closed = await t.call("POST", url, "admin", choix({ projectId: t.project.id }));
    expect(closed.status).toBe(403);
    expect((await json(closed)).error).toBe("PROJECT_CLOSED");
  });

  it("429 au-dela de 20 par heure", async () => {
    const t = await setup();
    const url = `/groups/${t.group.id}/sondages`;
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++) statuses.push((await t.call("POST", url, "admin", choix())).status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(20);
    expect(statuses[20]).toBe(429);
  });

  it("limite de debit par utilisateur sur les routes d'ecriture : 429 avec Retry-After", async () => {
    const t = await setup();
    const url = `/groups/${t.group.id}/sondages/parametres`;
    let last: Response | null = null;
    for (let i = 0; i < 31; i++) last = await t.call("PATCH", url, "admin", { seuilDebatPct: 60 });
    expect(last?.status).toBe(429);
    expect(last?.headers.get("retry-after")).not.toBeNull();
  });
});

describe("lecture, liste et « a la une »", () => {
  it("GET /sondages/{id} : membre OK, autre groupe 403, inconnu 404, identifiant NUL 400", async () => {
    const t = await setup();
    const created = await json(await t.call("POST", `/groups/${t.group.id}/sondages`, "admin", choix()));
    expect((await t.call("GET", `/sondages/${created.id}`, "member")).status).toBe(200);
    expect((await t.call("GET", `/sondages/${created.id}`, "stranger")).status).toBe(403);
    expect((await t.call("GET", `/sondages/${created.id}`, "pending")).status).toBe(403);
    expect((await t.call("GET", `/sondages/${created.id}`, null)).status).toBe(401);
    expect((await t.call("GET", `/sondages/inconnu`, "member")).status).toBe(404);
    expect((await t.call("GET", `/sondages/a%00b`, "member")).status).toBe(400);
  });

  it("liste : section, filtre de format, pagination bornee ; refus aux non-membres", async () => {
    const t = await setup();
    await t.call("POST", `/groups/${t.group.id}/sondages`, "admin", choix());
    await t.call("POST", `/groups/${t.group.id}/sondages`, "admin", dates());
    const all = await json(await t.call("GET", `/groups/${t.group.id}/sondages`, "member"));
    expect(all.total).toBe(2);
    const onlyDates = await json(await t.call("GET", `/groups/${t.group.id}/sondages?format=DATES`, "member"));
    expect(onlyDates.items.map((i) => i.question)).toEqual(["Quand organiser la reunion ?"]);
    expect((await json(await t.call("GET", `/groups/${t.group.id}/sondages?section=TERMINES`, "member"))).total).toBe(0);
    expect((await json(await t.call("GET", `/groups/${t.group.id}/sondages?limit=50`, "member"))).limit).toBe(50);
    expect((await t.call("GET", `/groups/${t.group.id}/sondages?limit=200`, "member")).status).toBe(400);
    expect((await t.call("GET", `/groups/${t.group.id}/sondages?limit=0`, "member")).status).toBe(400);
    expect((await t.call("GET", `/groups/${t.group.id}/sondages?section=X`, "member")).status).toBe(400);
    expect((await t.call("GET", `/groups/${t.group.id}/sondages`, "stranger")).status).toBe(403);
  });

  it("a la une : le non repondu d'abord, null quand il n'y en a pas", async () => {
    const t = await setup();
    expect((await json(await t.call("GET", `/groups/${t.group.id}/sondage-a-la-une`, "member"))).sondage).toBeNull();
    const created = await json(await t.call("POST", `/groups/${t.group.id}/sondages`, "admin", choix()));
    expect((await json(await t.call("GET", `/groups/${t.group.id}/sondage-a-la-une`, "member"))).sondage?.id).toBe(created.id);
    expect((await t.call("GET", `/groups/${t.group.id}/sondage-a-la-une`, "stranger")).status).toBe(403);
  });
});

describe("PUT /sondages/{id}/reponse et resultats", () => {
  it("repond, modifie, et ne voit pas les resultats d'un sondage anonyme avant la fin (aucun total dans la reponse)", async () => {
    const t = await setup();
    const poll = await json(await t.call("POST", `/groups/${t.group.id}/sondages`, "admin", choix()));
    const put = (who: string, i: number) => t.call("PUT", `/sondages/${poll.id}/reponse`, who, { reponses: [{ optionId: poll.options[i]!.id }] });
    const first = await put("member", 0);
    expect(first.status).toBe(200);
    expect(await json(first)).toMatchObject({ aRepondu: true, participantCount: null, monChoix: [{ optionId: poll.options[0]!.id, valeur: "OUI" }] });
    expect((await put("member", 0)).status).toBe(200);
    expect((await json(await put("member", 2))).monChoix?.[0]?.optionId).toBe(poll.options[2]!.id);
    await put("member2", 1);
    const res = await t.call("GET", `/sondages/${poll.id}/resultats`, "member");
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text)).toMatchObject({ visible: false, raison: "A_LA_FIN", resultats: null });
    for (const word of ["nombre", "pourcentage", "repondants", "siBesoin"]) expect(text).not.toContain(word);
    // La reponse de member n'est jamais visible par un autre membre ni par l'administrateur.
    const adminView = await json(await t.call("GET", `/sondages/${poll.id}`, "admin"));
    expect(adminView.monChoix).toBeNull();
    expect(JSON.stringify(adminView)).not.toContain(t.users.member!);
  });

  it("erreurs typees : option inconnue 404, choix unique multiple 400, vide 400, sondage termine 409, non-membre 403, 401", async () => {
    const t = await setup();
    const poll = await json(await t.call("POST", `/groups/${t.group.id}/sondages`, "admin", choix()));
    const url = `/sondages/${poll.id}/reponse`;
    const put = (who: string | null, body: unknown) => t.call("PUT", url, who, body);
    expect((await put("member", { reponses: [{ optionId: "zzz" }] })).status).toBe(404);
    const two = await put("member", { reponses: [{ optionId: poll.options[0]!.id }, { optionId: poll.options[1]!.id }] });
    expect(two.status).toBe(400);
    expect((await json(two)).error).toBe("MULTIPLE_NOT_ALLOWED");
    expect((await put("member", { reponses: [] })).status).toBe(400);
    expect((await put("member", { reponses: [{ optionId: poll.options[0]!.id, valeur: "PEUT-ETRE" }] })).status).toBe(400);
    expect((await put("member", { pas: "bon" })).status).toBe(400);
    expect((await put("pending", { reponses: [{ optionId: poll.options[0]!.id }] })).status).toBe(403);
    expect((await put("stranger", { reponses: [{ optionId: poll.options[0]!.id }] })).status).toBe(403);
    expect((await put(null, { reponses: [{ optionId: poll.options[0]!.id }] })).status).toBe(401);
    expect((await t.call("POST", `/sondages/${poll.id}/cloturer`, "admin")).status).toBe(200);
    const late = await put("member", { reponses: [{ optionId: poll.options[0]!.id }] });
    expect(late.status).toBe(409);
    expect((await json(late)).error).toBe("POLL_CLOSED");
  });

  it("sondage de dates nominatif : resultats apres reponse, meilleure date, participants pour l'administrateur", async () => {
    const t = await setup();
    const poll = await json(await t.call("POST", `/groups/${t.group.id}/sondages`, "admin", dates()));
    const answer = (who: string, values: string[]) =>
      t.call("PUT", `/sondages/${poll.id}/reponse`, who, { reponses: poll.options.map((o, i) => ({ optionId: o.id, valeur: values[i] })) });
    // Avant de repondre : masque
    const hidden = await json(await t.call("GET", `/sondages/${poll.id}/resultats`, "member"));
    expect(hidden).toMatchObject({ visible: false, raison: "REPONDRE_D_ABORD", resultats: null });
    await answer("member", ["OUI", "NON", "NON"]);
    await answer("member2", ["OUI", "SI_BESOIN", "NON"]);
    await answer("admin", ["NON", "OUI", "OUI"]);
    const shown = await json(await t.call("GET", `/sondages/${poll.id}/resultats`, "member"));
    expect(shown.visible).toBe(true);
    expect(shown.resultats?.repondants).toBe(3);
    expect(shown.resultats?.meilleuresOptions).toEqual([poll.options[0]!.id]);
    expect(shown.resultats?.options[0]).toMatchObject({ nombre: 2, meilleure: true });
    const participants = await t.call("GET", `/sondages/${poll.id}/participants-nominatifs`, "admin");
    expect(participants.status).toBe(200);
    expect((await json(participants)).participants.map((p) => p.nom).sort()).toEqual(["admin", "member", "member2"]);
    expect((await t.call("GET", `/sondages/${poll.id}/participants-nominatifs`, "member")).status).toBe(403);
  });

  it("participants d'un sondage anonyme : 409 NOT_NOMINATIVE pour tout le monde, administrateur compris", async () => {
    const t = await setup();
    const poll = await json(await t.call("POST", `/groups/${t.group.id}/sondages`, "admin", choix()));
    const res = await t.call("GET", `/sondages/${poll.id}/participants-nominatifs`, "admin");
    expect(res.status).toBe(409);
    expect((await json(res)).error).toBe("NOT_NOMINATIVE");
  });

  it("anonyme : a la fin, les resultats n'apparaissent qu'a partir de 5 repondants", async () => {
    const t = await setup();
    const poll = await json(await t.call("POST", `/groups/${t.group.id}/sondages`, "admin", choix()));
    for (const who of ["member", "member2"]) await t.call("PUT", `/sondages/${poll.id}/reponse`, who, { reponses: [{ optionId: poll.options[0]!.id }] });
    await t.call("POST", `/sondages/${poll.id}/cloturer`, "admin");
    const small = await json(await t.call("GET", `/sondages/${poll.id}/resultats`, "member"));
    expect(small).toMatchObject({ visible: false, raison: "SEUIL", resultats: null, participantCount: 2 });
  });
});

describe("cloture, passerelles et parametres", () => {
  it("cloturer : administrateur/moderateur 200, membre 403, deux fois 409", async () => {
    const t = await setup();
    const poll = await json(await t.call("POST", `/groups/${t.group.id}/sondages`, "admin", choix()));
    const url = `/sondages/${poll.id}/cloturer`;
    expect((await t.call("POST", url, "member")).status).toBe(403);
    expect((await t.call("POST", url, "stranger")).status).toBe(403);
    expect((await t.call("POST", url, null)).status).toBe(401);
    const ok = await t.call("POST", url, "mod");
    expect(ok.status).toBe(200);
    expect((await json(ok)).statut).toBe("TERMINE");
    expect((await t.call("POST", url, "admin")).status).toBe(409);
  });

  it("passerelle debat : sujet cree dans le projet choisi, une seule fois ; 409 si consensus ou en cours", async () => {
    const t = await setup();
    const poll = await json(await t.call("POST", `/groups/${t.group.id}/sondages`, "admin", choix({ anonyme: false, resultatsApresReponse: false })));
    const answer = (who: string, i: number) => t.call("PUT", `/sondages/${poll.id}/reponse`, who, { reponses: [{ optionId: poll.options[i]!.id }] });
    await answer("member", 0);
    await answer("member2", 1);
    await answer("member3", 2);
    const url = `/sondages/${poll.id}/sujet`;
    expect((await t.call("POST", url, "admin", { projectId: t.project.id })).status).toBe(409);
    await t.call("POST", `/sondages/${poll.id}/cloturer`, "admin");
    expect((await t.call("POST", url, "member", { projectId: t.project.id })).status).toBe(403);
    expect((await t.call("POST", url, "admin", { projectId: "inconnu" })).status).toBe(404);
    const created = await t.call("POST", url, "admin", { projectId: t.project.id });
    expect(created.status).toBe(200);
    const first = await json(created);
    expect(first.created).toBe(true);
    expect(t.repos.sujetRepo.sujets).toHaveLength(1);
    expect(t.repos.sujetRepo.sujets[0]).toMatchObject({ projectId: t.project.id, title: "Quel theme pour la fete ?" });
    const again = await json(await t.call("POST", url, "admin", { projectId: t.project.id }));
    expect(again).toMatchObject({ created: false, sujetId: first.sujetId });
    const detail = await json(await t.call("GET", `/sondages/${poll.id}`, "member"));
    expect(detail.canCreateDebate).toBe(false);
    expect((await json(await t.call("GET", `/sondages/${poll.id}`, "admin"))).desaccord).toBe(true);
  });

  it("creer l'evenement depuis un sondage de dates termine ; 409 NOT_DATES pour une question a choix", async () => {
    const t = await setup();
    const poll = await json(await t.call("POST", `/groups/${t.group.id}/sondages`, "admin", dates({ projectId: t.project.id })));
    await t.call("PUT", `/sondages/${poll.id}/reponse`, "member", { reponses: poll.options.map((o, i) => ({ optionId: o.id, valeur: i === 1 ? "OUI" : "NON" })) });
    const url = `/sondages/${poll.id}/evenement`;
    expect((await t.call("POST", url, "admin", {})).status).toBe(409);
    await t.call("POST", `/sondages/${poll.id}/cloturer`, "admin");
    expect((await t.call("POST", url, "member", {})).status).toBe(403);
    const res = await t.call("POST", url, "admin", {});
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.created).toBe(true);
    const event = t.repos.eventRepo.events.find((e) => e.id === body.eventId);
    expect(event).toMatchObject({ groupId: t.group.id, projectId: t.project.id, status: "PUBLIE" });
    expect(event?.startsAt.toISOString()).toBe(poll.options[1]!.startsAt);
    const choixPoll = await json(await t.call("POST", `/groups/${t.group.id}/sondages`, "admin", choix()));
    await t.call("POST", `/sondages/${choixPoll.id}/cloturer`, "admin");
    const notDates = await t.call("POST", `/sondages/${choixPoll.id}/evenement`, "admin", {});
    expect(notDates.status).toBe(409);
    expect((await json(notDates)).error).toBe("NOT_DATES");
  });

  it("parametres : lecture membre, ecriture administrateur, bornes 400", async () => {
    const t = await setup();
    const url = `/groups/${t.group.id}/sondages/parametres`;
    expect(await json(await t.call("GET", url, "member"))).toMatchObject({ dureeParDefautJours: 3, seuilDebatPct: 60 });
    expect((await t.call("PATCH", url, "mod", { seuilDebatPct: 70 })).status).toBe(403);
    expect((await t.call("PATCH", url, "admin", { seuilDebatPct: 100 })).status).toBe(400);
    expect((await t.call("PATCH", url, "admin", { inconnu: 1 })).status).toBe(400);
    expect(await json(await t.call("PATCH", url, "admin", { seuilDebatPct: 75, dureeParDefautJours: 7, seuilAnonymeMin: 4 }))).toMatchObject({ dureeParDefautJours: 7, seuilDebatPct: 75, seuilAnonymeMin: 4 });
    expect((await t.call("PATCH", url, "admin", { seuilAnonymeMin: 2 })).status).toBe(400);
    const poll = await json(await t.call("POST", `/groups/${t.group.id}/sondages`, "admin", choix()));
    expect(new Date((await json(await t.call("GET", `/sondages/${poll.id}`, "member")) as unknown as { endsAt: string }).endsAt).getTime() - Date.now()).toBeGreaterThan(6.9 * DAY);
  });

  it("le contrat OpenAPI decrit les routes des sondages", async () => {
    const t = await setup();
    const doc = (await (await t.app.request("/openapi.json")).json()) as { paths: Record<string, unknown> };
    for (const path of [
      "/groups/{groupId}/sondages",
      "/groups/{groupId}/sondage-a-la-une",
      "/groups/{groupId}/sondages/parametres",
      "/sondages/{pollId}",
      "/sondages/{pollId}/reponse",
      "/sondages/{pollId}/resultats",
      "/sondages/{pollId}/cloturer",
      "/sondages/{pollId}/participants-nominatifs",
      "/sondages/{pollId}/sujet",
      "/sondages/{pollId}/evenement",
    ]) {
      expect(doc.paths[path]).toBeDefined();
    }
  });
});
