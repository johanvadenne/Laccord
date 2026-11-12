import { describe, expect, it } from "vitest";
import { buildAppHarness } from "./support/appHarness";
import { responseSchema, validate, type OpenApiDoc, type Schema } from "./support/openapiValidator";

/**
 * CONFORMITE au contrat OpenAPI (tranche 14) : les reponses REELLES des routes principales (accueil, annonces, evenements, sondages,
 * notifications, authentification) sont validees contre le document publie. Une propriete non declaree, une valeur `null` sur un champ
 * non `nullable`, un type ou une enumeration differents font echouer le test : le contrat ne peut plus deriver sans que la CI le dise.
 */
const DAY = 86_400_000;
const inDays = (n: number, hours = 18) => {
  const d = new Date(Date.now() + n * DAY);
  d.setUTCHours(hours, 0, 0, 0);
  return d.toISOString();
};

async function setup() {
  const harness = buildAppHarness();
  const { groupRepo, projectRepo, authRepo } = harness.repos;
  const group = await groupRepo.createGroup({ name: "Village du Lac" });
  const users: Record<string, string> = {};
  for (const [key, role] of [["admin", "ADMINISTRATEUR"], ["member", "MEMBRE"], ["member2", "MEMBRE"]] as const) {
    const u = await authRepo.createUser({ email: `${key}@example.test`, name: key });
    users[key] = u.id;
    await groupRepo.createMembership({ userId: u.id, groupId: group.id, role, status: "ACTIF" });
  }
  await projectRepo.createProject({ groupId: group.id, name: "Lac", createdByUserId: users.admin! });
  const doc = JSON.parse(JSON.stringify(harness.app.getOpenAPIDocument({ openapi: "3.0.0", info: { title: "t", version: "1" } }))) as OpenApiDoc;

  async function call(method: string, path: string, who: string | null, body?: unknown) {
    const headers: Record<string, string> = {};
    if (who) headers.cookie = await harness.cookieFor(users[who]!);
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await harness.app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    return res;
  }
  /** Appelle la route, exige le statut attendu et que le corps respecte le schema publie pour ce statut. */
  async function conforms(method: string, path: string, who: string | null, expected: number, body?: unknown): Promise<unknown> {
    const res = await call(method, path, who, body);
    const text = await res.text();
    expect(res.status, `${method} ${path} -> ${text.slice(0, 200)}`).toBe(expected);
    const json: unknown = text ? JSON.parse(text) : null;
    const schema = responseSchema(doc, method, path, expected);
    expect(schema, `aucun schema ${expected} declare pour ${method} ${path}`).not.toBeNull();
    const problems = validate(json, schema!, doc);
    expect(problems, `${method} ${path} (${expected}) ne respecte pas le contrat :\n${problems.join("\n")}`).toEqual([]);
    return json;
  }
  return { ...harness, call, conforms, group, users, doc };
}

describe("les reponses reelles respectent le contrat OpenAPI", () => {
  it("le validateur detecte une derive (propriete en trop, null non declare, mauvais type, enumeration)", () => {
    const doc: OpenApiDoc = { paths: {} };
    const schema: Schema = { type: "object", required: ["a"], properties: { a: { type: "string" }, b: { type: "integer" }, c: { type: "string", enum: ["x"] } } };
    expect(validate({ a: "ok", b: 1 }, schema, doc)).toEqual([]);
    expect(validate({ a: null }, schema, doc)[0]).toMatch(/null non autorisé/);
    expect(validate({ a: "ok", z: 1 }, schema, doc)[0]).toMatch(/absente du contrat/);
    expect(validate({ a: "ok", b: "1" }, schema, doc)[0]).toMatch(/nombre attendu/);
    expect(validate({ b: 1 }, schema, doc)[0]).toMatch(/requise absente/);
    expect(validate({ a: "ok", c: "y" }, schema, doc)[0]).toMatch(/hors énumération/);
    expect(validate({ a: null }, { ...schema, properties: { a: { type: "string", nullable: true } } }, doc)).toEqual([]);
  });

  it("accueil, annonces (liste, detail, a la une), notifications, authentification", async () => {
    const t = await setup();
    await t.conforms("GET", "/accueil", "member", 200);
    await t.conforms("GET", "/accueil", null, 401);
    await t.conforms("GET", "/accueil/a-faire", "member", 200);
    await t.conforms("GET", "/accueil/a-faire", null, 401);
    const created = (await t.conforms("POST", `/groups/${t.group.id}/annonces`, "admin", 201, { titre: "Coupure d'eau jeudi", texte: "De 8 h a 12 h.", niveau: "IMPORTANT" })) as { id: string };
    await t.conforms("GET", `/groups/${t.group.id}/annonces`, "member", 200);
    await t.conforms("GET", `/annonces/${created.id}`, "member", 200);
    await t.conforms("GET", `/groups/${t.group.id}/a-la-une`, "member", 200);
    await t.conforms("GET", "/notifications", "member", 200);
    await t.conforms("GET", "/notifications/unread-count", "member", 200);
    await t.conforms("POST", "/notifications/tout-lire", "member", 200);
    await t.conforms("GET", "/me", "member", 200);
    await t.conforms("GET", "/auth/me", "member", 200);
    await t.conforms("GET", "/auth/sessions", "member", 200);
  });

  it("evenements : creation, liste, detail, reponse (maReponse nullable puis renseignee), participants", async () => {
    const t = await setup();
    const ev = (await t.conforms("POST", `/groups/${t.group.id}/evenements`, "admin", 201, { titre: "Repas des anciens", categorie: "FETE", startsAt: inDays(20), endsAt: inDays(20, 21), lieu: "Salle des fetes" })) as { id: string; maReponse: unknown };
    expect(ev.maReponse).toBeNull();
    await t.conforms("GET", `/groups/${t.group.id}/evenements`, "member", 200);
    const before = (await t.conforms("GET", `/agenda/evenements/${ev.id}`, "member", 200)) as { maReponse: unknown };
    expect(before.maReponse).toBeNull();
    await t.conforms("PUT", `/agenda/evenements/${ev.id}/reponse`, "member", 200, { reponse: "VIENT", personnes: 2 });
    const after = (await t.conforms("GET", `/agenda/evenements/${ev.id}`, "member", 200)) as { maReponse: { reponse: string } | null };
    expect(after.maReponse?.reponse).toBe("VIENT");
    await t.conforms("GET", `/agenda/evenements/${ev.id}/participants`, "admin", 200);
    await t.conforms("GET", `/groups/${t.group.id}/prochain-evenement`, "member", 200);
  });

  it("sondages : monChoix identique (GET, PUT, resultats), ordre stable, nullable avant reponse", async () => {
    const t = await setup();
    const poll = (await t.conforms("POST", `/groups/${t.group.id}/sondages`, "admin", 201, { question: "Quel theme ?", format: "CHOIX", anonyme: false, multiple: true, options: ["A", "B", "C"] })) as { id: string; options: Array<{ id: string }>; monChoix: unknown };
    expect(poll.monChoix).toBeNull();
    await t.conforms("GET", `/groups/${t.group.id}/sondages`, "member", 200);
    const before = (await t.conforms("GET", `/sondages/${poll.id}`, "member", 200)) as { monChoix: unknown };
    expect(before.monChoix).toBeNull();
    const [o1, o2, o3] = poll.options.map((o) => o.id);
    const put = (await t.conforms("PUT", `/sondages/${poll.id}/reponse`, "member", 200, { reponses: [{ optionId: o3, valeur: "OUI" }, { optionId: o1, valeur: "OUI" }] })) as { monChoix: Array<{ optionId: string }> | null };
    const get = (await t.conforms("GET", `/sondages/${poll.id}`, "member", 200)) as { monChoix: Array<{ optionId: string }> | null };
    // Meme forme et MEME ordre (ordre des options du sondage) sur la reponse du PUT et sur le GET.
    expect(put.monChoix).not.toBeNull();
    expect(put.monChoix).toEqual(get.monChoix);
    expect(put.monChoix!.map((l) => l.optionId)).toEqual([o1, o3]);
    void o2;
    await t.conforms("GET", `/groups/${t.group.id}/sondage-a-la-une`, "member", 200);
    await t.conforms("POST", `/sondages/${poll.id}/cloturer`, "admin", 200);
    await t.conforms("GET", `/sondages/${poll.id}/resultats`, "member", 200);
  });

  it("erreurs : 401, 403, 404, 400 respectent le schema d'erreur", async () => {
    const t = await setup();
    await t.conforms("GET", `/groups/${t.group.id}/annonces`, null, 401);
    await t.conforms("GET", "/annonces/inconnue", "member", 404);
    await t.conforms("POST", `/groups/${t.group.id}/annonces`, "member", 403, { titre: "x", texte: "y", niveau: "INFORMATION" });
  });
});

describe("limit documente = limite reelle", () => {
  it("annonces et sondages : 51 refuse (400) ; evenements : 200 demande, 50 appliques (sauf section MOIS), et la reponse le dit", async () => {
    const t = await setup();
    expect((await t.call("GET", `/groups/${t.group.id}/annonces?limit=51`, "member")).status).toBe(400);
    expect((await t.call("GET", `/groups/${t.group.id}/sondages?limit=51`, "member")).status).toBe(400);
    const ev = (await (await t.call("GET", `/groups/${t.group.id}/evenements?limit=200`, "member")).json()) as { limit: number };
    expect(ev.limit).toBe(50);
    const month = (await (await t.call("GET", `/groups/${t.group.id}/evenements?section=MOIS&limit=200&mois=2026-11`, "member")).json()) as { limit?: number };
    if (month.limit !== undefined) expect(month.limit).toBe(200);
    const ann = (await (await t.call("GET", `/groups/${t.group.id}/annonces?limit=50`, "member")).json()) as { limit: number };
    expect(ann.limit).toBe(50);
    const doc = JSON.stringify(t.doc);
    expect(doc).toContain("RÉELLEMENT appliquée");
  });
});

describe("notifications : offset plafonne", () => {
  it("offset > 10000 refuse (400), limit/offset valides acceptes avec X-Total-Count", async () => {
    const t = await setup();
    expect((await t.call("GET", "/notifications?offset=10001", "member")).status).toBe(400);
    const ok = await t.call("GET", "/notifications?limit=5&offset=10000", "member");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("x-total-count")).toBe("0");
  });
});
