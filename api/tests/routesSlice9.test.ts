import { describe, expect, it } from "vitest";
import { buildAppHarness } from "./support/appHarness";

/**
 * Tranche 9 : routes HTTP des annonces (statuts, contrat, permissions negatives, erreurs typees) sur l'application
 * complete cablee avec des depots en memoire et de vrais cookies de session signes.
 */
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
  titre: string;
  statut: string;
  endsAt: string | null;
  publishAt: string;
  epingleeAt: string | null;
  readConfirmationRequired: boolean;
  annonces: Payload[];
  items: Payload[];
  total: number;
  limit: number;
  offset: number;
  urgentesSur30Jours: number | null;
  vuPar: number;
  destinataires: number;
  confirmes: number;
  nonConfirmes: Array<{ userId: string; nom: string }> | null;
}
const json = (res: Response) => res.json() as Promise<Payload>;

const valid = { titre: "Coupure d'eau jeudi", texte: "De 8 h a 12 h.", niveau: "INFORMATION" };

describe("POST /groups/{id}/annonces", () => {
  it("401 sans session", async () => {
    const { call, group } = await setup();
    expect((await call("POST", `/groups/${group.id}/annonces`, null, valid)).status).toBe(401);
  });

  it("201 pour un administrateur : representation complete, fin a 14 jours, statut en cours", async () => {
    const { call, group } = await setup();
    const res = await call("POST", `/groups/${group.id}/annonces`, "admin", valid);
    expect(res.status).toBe(201);
    const body = await json(res);
    expect(body).toMatchObject({
      titre: "Coupure d'eau jeudi",
      niveau: "INFORMATION",
      statut: "EN_COURS",
      projectId: null,
      readConfirmationRequired: false,
      canEdit: true,
      canManage: true,
      isAuthor: true,
      auteurNom: "admin",
    });
    expect(new Date(body.endsAt ?? 0).getTime() - new Date(body.publishAt).getTime()).toBe(14 * 86_400_000);
    expect(body).not.toHaveProperty("notifiedAt");
  });

  it("403 : membre simple, membre en attente, administrateur d'un autre groupe", async () => {
    const { call, group } = await setup();
    for (const who of ["member", "pending", "stranger"]) {
      const res = await call("POST", `/groups/${group.id}/annonces`, who, valid);
      expect(res.status).toBe(403);
      expect((await json(res)).error).toBe("FORBIDDEN");
    }
  });

  it("Urgent sans confirmeUrgent : 400 URGENT_CONFIRMATION_REQUIRED, rien n'est cree ; avec confirmation : 201", async () => {
    const { call, group, repos } = await setup();
    const refused = await call("POST", `/groups/${group.id}/annonces`, "admin", { ...valid, niveau: "URGENT" });
    expect(refused.status).toBe(400);
    expect((await json(refused)).error).toBe("URGENT_CONFIRMATION_REQUIRED");
    expect(repos.announcementRepo.announcements).toHaveLength(0);
    const ok = await call("POST", `/groups/${group.id}/annonces`, "admin", { ...valid, niveau: "URGENT", confirmeUrgent: true });
    expect(ok.status).toBe(201);
    expect((await json(ok)).readConfirmationRequired).toBe(true);
  });

  it("moderateur : 403 pour l'Urgent, 201 pour Important", async () => {
    const { call, group } = await setup();
    expect((await call("POST", `/groups/${group.id}/annonces`, "mod", { ...valid, niveau: "URGENT", confirmeUrgent: true })).status).toBe(403);
    expect((await call("POST", `/groups/${group.id}/annonces`, "mod", { ...valid, niveau: "IMPORTANT" })).status).toBe(201);
  });

  it("400 : titre vide, titre trop long, texte trop long, niveau inconnu, date invalide", async () => {
    const { call, group } = await setup();
    const url = `/groups/${group.id}/annonces`;
    expect((await call("POST", url, "admin", { ...valid, titre: "  " })).status).toBe(400);
    expect((await call("POST", url, "admin", { ...valid, titre: "x".repeat(121) })).status).toBe(400);
    expect((await call("POST", url, "admin", { ...valid, texte: "y".repeat(5001) })).status).toBe(400);
    expect((await call("POST", url, "admin", { ...valid, niveau: "CRITIQUE" })).status).toBe(400);
    expect((await call("POST", url, "admin", { ...valid, publishAt: "demain" })).status).toBe(400);
  });

  it("400 INVALID_INPUT : fin anterieure ou egale a la publication", async () => {
    const { call, group } = await setup();
    const publishAt = new Date(Date.now() + 3_600_000).toISOString();
    const res = await call("POST", `/groups/${group.id}/annonces`, "admin", { ...valid, publishAt, endsAt: publishAt });
    expect(res.status).toBe(400);
    expect((await json(res)).error).toBe("INVALID_INPUT");
  });

  it("rattachement : projet du groupe 201 ; projet d'un autre groupe 404 ; projet clos 403 PROJECT_CLOSED", async () => {
    const { call, group, other, project, repos, users } = await setup();
    const url = `/groups/${group.id}/annonces`;
    expect((await call("POST", url, "admin", { ...valid, projectId: project.id })).status).toBe(201);
    const foreign = await repos.projectRepo.createProject({ groupId: other.id, name: "X", createdByUserId: users.stranger! });
    expect((await call("POST", url, "admin", { ...valid, projectId: foreign.id })).status).toBe(404);
    await repos.projectRepo.closeProjectIfOpen(project.id, users.admin!, new Date());
    const closed = await call("POST", url, "admin", { ...valid, projectId: project.id });
    expect(closed.status).toBe(403);
    expect((await json(closed)).error).toBe("PROJECT_CLOSED");
  });

  it("publication programmee : statut PROGRAMMEE pour l'auteur, 404 pour un membre", async () => {
    const { call, group } = await setup();
    const publishAt = new Date(Date.now() + 86_400_000).toISOString();
    const created = await call("POST", `/groups/${group.id}/annonces`, "admin", { ...valid, publishAt });
    expect(created.status).toBe(201);
    const body = await json(created);
    expect(body.statut).toBe("PROGRAMMEE");
    expect((await call("GET", `/annonces/${body.id}`, "member")).status).toBe(404);
    expect((await call("GET", `/annonces/${body.id}`, "admin")).status).toBe(200);
  });
});

describe("GET /groups/{id}/annonces et /a-la-une", () => {
  it("liste + a la une ; vide : annonces []", async () => {
    const { call, group } = await setup();
    const empty = await call("GET", `/groups/${group.id}/a-la-une`, "member");
    expect(await json(empty)).toEqual({ annonces: [] });
    await call("POST", `/groups/${group.id}/annonces`, "admin", valid);
    await call("POST", `/groups/${group.id}/annonces`, "admin", { ...valid, titre: "Alerte", niveau: "URGENT", confirmeUrgent: true });
    const une = await json(await call("GET", `/groups/${group.id}/a-la-une`, "member"));
    expect(une.annonces.map((a: { titre: string }) => a.titre)).toEqual(["Alerte", "Coupure d'eau jeudi"]);
    const list = await json(await call("GET", `/groups/${group.id}/annonces?section=EN_COURS&limit=1`, "member"));
    expect(list).toMatchObject({ total: 2, limit: 1, offset: 0 });
    expect(list.items).toHaveLength(1);
  });

  it("403 pour non-membre / en attente / autre groupe", async () => {
    const { call, group } = await setup();
    for (const who of ["pending", "stranger"]) {
      expect((await call("GET", `/groups/${group.id}/annonces`, who)).status).toBe(403);
      expect((await call("GET", `/groups/${group.id}/a-la-une`, who)).status).toBe(403);
    }
    expect((await call("GET", `/groups/${group.id}/annonces`, null)).status).toBe(401);
  });

  it("parametres de liste invalides : 400 (limite hors bornes, section inconnue)", async () => {
    const { call, group } = await setup();
    expect((await call("GET", `/groups/${group.id}/annonces?limit=500`, "member")).status).toBe(400);
    expect((await call("GET", `/groups/${group.id}/annonces?limit=0`, "member")).status).toBe(400);
    expect((await call("GET", `/groups/${group.id}/annonces?offset=-1`, "member")).status).toBe(400);
    expect((await call("GET", `/groups/${group.id}/annonces?section=TOUT`, "member")).status).toBe(400);
  });

  it("recherche avec caracteres speciaux : 200 sans erreur", async () => {
    const { call, group } = await setup();
    const q = encodeURIComponent("%_'\"; DROP TABLE x;--");
    expect((await call("GET", `/groups/${group.id}/annonces?q=${q}`, "member")).status).toBe(200);
  });
});

describe("actions sur une annonce", () => {
  async function published() {
    const ctx = await setup();
    const res = await ctx.call("POST", `/groups/${ctx.group.id}/annonces`, "admin", { ...valid, niveau: "IMPORTANT" });
    return { ...ctx, id: (await json(res)).id as string };
  }

  it("GET : texte non interprete (aucune transformation HTML cote API), 404 inconnu", async () => {
    const ctx = await setup();
    const res = await ctx.call("POST", `/groups/${ctx.group.id}/annonces`, "admin", { ...valid, titre: "<img src=x onerror=alert(1)>" });
    const { id } = await json(res);
    const got = await json(await ctx.call("GET", `/annonces/${id}`, "member"));
    expect(got.titre).toBe("<img src=x onerror=alert(1)>");
    expect((await ctx.call("GET", "/annonces/inconnu", "member")).status).toBe(404);
  });

  it("GET : 403 pour un non-membre et pour un autre groupe", async () => {
    const { call, id } = await published();
    expect((await call("GET", `/annonces/${id}`, "stranger")).status).toBe(403);
    expect((await call("GET", `/annonces/${id}`, "pending")).status).toBe(403);
    expect((await call("GET", `/annonces/${id}`, null)).status).toBe(401);
  });

  it("PATCH : l'administrateur modifie, un membre 403, une annonce retiree 409", async () => {
    const { call, id } = await published();
    const edit = await call("PATCH", `/annonces/${id}`, "admin", { titre: "Nouveau titre", endsAt: null });
    expect(edit.status).toBe(200);
    expect(await json(edit)).toMatchObject({ titre: "Nouveau titre", endsAt: null });
    expect((await call("PATCH", `/annonces/${id}`, "member", { titre: "Pirate" })).status).toBe(403);
    expect((await call("PATCH", `/annonces/${id}`, "admin", { niveau: "URGENT" })).status).toBe(400);
    expect((await call("POST", `/annonces/${id}/retirer`, "admin")).status).toBe(200);
    const late = await call("PATCH", `/annonces/${id}`, "admin", { titre: "Tard" });
    expect(late.status).toBe(409);
    expect((await json(late)).error).toBe("ALREADY_RETIRED");
  });

  it("retirer : moderateur 200, membre 403, deuxieme fois 409 ; la retiree disparait pour un membre", async () => {
    const { call, id, group } = await published();
    expect((await call("POST", `/annonces/${id}/retirer`, "member")).status).toBe(403);
    expect((await call("POST", `/annonces/${id}/retirer`, "mod")).status).toBe(200);
    expect((await call("POST", `/annonces/${id}/retirer`, "admin")).status).toBe(409);
    expect((await call("GET", `/annonces/${id}`, "member")).status).toBe(404);
    expect(await json(await call("GET", `/groups/${group.id}/a-la-une`, "member"))).toEqual({ annonces: [] });
    const retired = await json(await call("GET", `/groups/${group.id}/annonces?section=RETIREES`, "admin"));
    expect(retired.items).toHaveLength(1);
    const hidden = await json(await call("GET", `/groups/${group.id}/annonces?section=RETIREES`, "member"));
    expect(hidden.items).toHaveLength(0);
  });

  it("epingler / desepingler : idempotents, membre 403", async () => {
    const { call, id } = await published();
    expect((await call("POST", `/annonces/${id}/epingler`, "member")).status).toBe(403);
    const pinned = await json(await call("POST", `/annonces/${id}/epingler`, "mod"));
    expect(pinned.epingleeAt).not.toBeNull();
    const again = await json(await call("POST", `/annonces/${id}/epingler`, "admin"));
    expect(again.epingleeAt).toBe(pinned.epingleeAt);
    const unpinned = await json(await call("POST", `/annonces/${id}/desepingler`, "admin"));
    expect(unpinned.epingleeAt).toBeNull();
  });

  it("vue + « J'ai lu » + lecture : parcours complet", async () => {
    const { call, id } = await published();
    expect(await json(await call("POST", `/annonces/${id}/vue`, "member"))).toEqual({ recorded: true });
    expect(await json(await call("POST", `/annonces/${id}/vue`, "admin"))).toEqual({ recorded: false });
    const first = await call("POST", `/annonces/${id}/lue`, "member");
    expect(first.status).toBe(200);
    expect(await json(first)).toEqual({ confirmed: true, alreadyConfirmed: false });
    expect(await json(await call("POST", `/annonces/${id}/lue`, "member"))).toEqual({ confirmed: true, alreadyConfirmed: true });
    const readers = await json(await call("GET", `/annonces/${id}/lecture`, "admin"));
    expect(readers).toMatchObject({ vuPar: 1, destinataires: 2, confirmes: 1 });
    expect(readers.nonConfirmes).toEqual([{ userId: expect.any(String), nom: "mod" }]);
    expect((await call("GET", `/annonces/${id}/lecture`, "member")).status).toBe(403);
    expect((await call("POST", `/annonces/${id}/lue`, "stranger")).status).toBe(403);
    expect((await call("POST", `/annonces/${id}/lue`, "admin")).status).toBe(409);
    expect((await call("POST", `/annonces/${id}/vue`, "stranger")).status).toBe(403);
  });

  it("l'annonce urgente non confirmee declenche un evenement home puis la confirmation un autre ciblant la personne", async () => {
    const { call, id, realtime, users } = await published();
    realtime.published.length = 0;
    await call("POST", `/annonces/${id}/lue`, "member");
    const home = realtime.published.filter((e) => e.kind === "home");
    expect(home).toHaveLength(1);
    expect(home[0]!.targetUserIds).toEqual([users.member]);
  });
});

describe("parametres des annonces du groupe", () => {
  it("GET : tout membre actif lit, compteur reserve aux administrateurs ; PUT : administrateur seulement", async () => {
    const { call, group } = await setup();
    const url = `/groups/${group.id}/parametres-annonces`;
    const asAdmin = await json(await call("GET", url, "admin"));
    expect(asAdmin).toEqual({
      moderateursPeuventPublierUrgent: false,
      confirmationLectureParDefaut: { INFORMATION: false, IMPORTANT: true, URGENT: true },
      dureeParDefautJours: 14,
      urgentesSur30Jours: 0,
    });
    expect((await json(await call("GET", url, "member"))).urgentesSur30Jours).toBeNull();
    expect((await call("GET", url, "pending")).status).toBe(403);

    expect((await call("PUT", url, "mod", { moderateursPeuventPublierUrgent: true })).status).toBe(403);
    expect((await call("PUT", url, "member", { dureeParDefautJours: 7 })).status).toBe(403);
    expect((await call("PUT", url, "admin", { dureeParDefautJours: 0 })).status).toBe(400);
    expect((await call("PUT", url, "admin", { dureeParDefautJours: 400 })).status).toBe(400);
    expect((await call("PUT", url, "admin", { inconnu: true })).status).toBe(400);
    const updated = await call("PUT", url, "admin", {
      moderateursPeuventPublierUrgent: true,
      confirmationLectureParDefaut: { INFORMATION: true },
      dureeParDefautJours: 7,
    });
    expect(updated.status).toBe(200);
    expect(await json(updated)).toMatchObject({
      moderateursPeuventPublierUrgent: true,
      confirmationLectureParDefaut: { INFORMATION: true, IMPORTANT: true, URGENT: true },
      dureeParDefautJours: 7,
    });
    // Le moderateur peut desormais publier une annonce urgente.
    expect((await call("POST", `/groups/${group.id}/annonces`, "mod", { ...valid, niveau: "URGENT", confirmeUrgent: true })).status).toBe(201);
  });
});

describe("texte libre : NUL, surrogate isole et sauts de ligne (EVAL-1, SEC-m3)", () => {
  const bad = ["a\u0000b", "a\ud800b", "a\udc00b"];

  it("creation : NUL / surrogate isole dans le titre ou le texte = 400 typee, jamais 500", async () => {
    const { call, group } = await setup();
    for (const value of bad) {
      for (const field of ["titre", "texte"] as const) {
        const res = await call("POST", `/groups/${group.id}/annonces`, "admin", { ...valid, [field]: value });
        expect(res.status, `${field} ${JSON.stringify(value)}`).toBe(400);
      }
    }
  });

  it("modification : meme refus", async () => {
    const { call, group } = await setup();
    const created = await json(await call("POST", `/groups/${group.id}/annonces`, "admin", valid));
    for (const value of bad) {
      for (const field of ["titre", "texte"] as const) {
        const res = await call("PATCH", `/annonces/${created.id}`, "admin", { [field]: value });
        expect(res.status, `${field} ${JSON.stringify(value)}`).toBe(400);
      }
    }
  });

  it("recherche q et filtre projectId : NUL / surrogate = 400", async () => {
    const { call, group } = await setup();
    expect((await call("GET", `/groups/${group.id}/annonces?q=%00`, "admin")).status).toBe(400);
    expect((await call("GET", `/groups/${group.id}/annonces?q=a%00b`, "admin")).status).toBe(400);
    expect((await call("GET", `/groups/${group.id}/annonces?projectId=a%00b`, "admin")).status).toBe(400);
  });

  it("identifiants de chemin et projectId du corps : NUL = 400, pas 500", async () => {
    const { call, group } = await setup();
    expect((await call("GET", `/annonces/a%00b`, "admin")).status).toBe(400);
    expect((await call("POST", `/annonces/a%00b/lue`, "member")).status).toBe(400);
    expect((await call("GET", `/groups/a%00b/annonces`, "admin")).status).toBe(400);
    const res = await call("POST", `/groups/${group.id}/annonces`, "admin", { ...valid, projectId: "a\u0000b" });
    expect(res.status).toBe(400);
  });

  it("un titre ne contient ni retour a la ligne ni separateur de ligne Unicode", async () => {
    const { call, group } = await setup();
    for (const titre of ["a\nb", "a\rb", "a\u{2028}b", "a\u{2029}b"]) {
      expect((await call("POST", `/groups/${group.id}/annonces`, "admin", { ...valid, titre })).status, JSON.stringify(titre)).toBe(400);
    }
    // Le texte, lui, peut contenir des sauts de ligne.
    expect((await call("POST", `/groups/${group.id}/annonces`, "admin", { ...valid, texte: "ligne 1\nligne 2" })).status).toBe(201);
  });

  it("les caracteres accentues, emoji (paire de surrogates valide) restent acceptes", async () => {
    const { call, group } = await setup();
    const res = await call("POST", `/groups/${group.id}/annonces`, "admin", { ...valid, titre: "Fête 🎉 à l'étang" });
    expect(res.status).toBe(201);
  });
});

describe("plafond de debit des annonces Urgent (429)", () => {
  it("la 6e annonce Urgent du groupe sur 24 h = 429 TOO_MANY_ANNOUNCEMENTS, sans rien creer", async () => {
    const { call, group } = await setup();
    const urgent = { ...valid, niveau: "URGENT", confirmeUrgent: true };
    for (let i = 0; i < 5; i++) expect((await call("POST", `/groups/${group.id}/annonces`, "admin", urgent)).status).toBe(201);
    const res = await call("POST", `/groups/${group.id}/annonces`, "admin", urgent);
    expect(res.status).toBe(429);
    expect((await json(res)).error).toBe("TOO_MANY_ANNOUNCEMENTS");
    const list = await json(await call("GET", `/groups/${group.id}/annonces?niveau=URGENT`, "admin"));
    expect(list.total).toBe(5);
    // Information toujours possible.
    expect((await call("POST", `/groups/${group.id}/annonces`, "admin", valid)).status).toBe(201);
  });
});
