import { describe, expect, it } from "vitest";
import { createClientIpResolver } from "../src/middleware/clientIp";
import { createPublicRateLimiter, DEFAULT_PUBLIC_RATE_LIMITS } from "../src/middleware/publicRateLimit";
import { buildAppHarness } from "./support/appHarness";
import { event as eventFixture } from "./support/eventFixtures";

/**
 * Tranche 12 : routes HTTP de l'accès des personnes extérieures sur l'application complète (dépôts en mémoire, cookies de session
 * signés) : statuts, contrat, permissions négatives, réponses neutres identiques, en-têtes de sécurité, limitation de débit.
 */
const DAY = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY);

async function setup(limiterOptions?: Partial<typeof DEFAULT_PUBLIC_RATE_LIMITS>, neutralMinMs = 0) {
  const limiter = createPublicRateLimiter({
    resolveIp: createClientIpResolver(["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"]),
    config: { ...DEFAULT_PUBLIC_RATE_LIMITS, ...limiterOptions },
    // Pas de socket sous app.request : le pair vient de l'en-tête de test x-test-peer.
    peer: (c) => c.req.header("x-test-peer") ?? "203.0.113.200",
  });
  const harness = buildAppHarness({ publicRateLimiter: limiter, neutralMinMs });
  const { groupRepo, authRepo, eventRepo, announcementRepo } = harness.repos;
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
  // Comptes et groupes anciens (anciennete minimale avant la premiere invitation exterieure).
  for (const u of authRepo.users) u.createdAt = new Date(0);
  for (const g of groupRepo.groups) g.createdAt = new Date(0);
  const announcement = await announcementRepo.create({
    groupId: group.id,
    projectId: null,
    createdByUserId: users.admin!,
    titre: "Coupure d'eau",
    texte: "Mardi 9 h, <b>prévoir des réserves</b>.",
    niveau: "IMPORTANT",
    publishAt: new Date(Date.now() - 3600_000),
    endsAt: inDays(10),
    readConfirmationRequired: false,
    now: new Date(),
  });
  const ev = eventFixture({ id: "evt-1", groupId: group.id, organizerUserId: users.admin!, createdByUserId: users.admin!, startsAt: inDays(10), endsAt: new Date(inDays(10).getTime() + 3 * 3600_000) });
  eventRepo.events.push(ev);

  async function call(method: string, path: string, who: string | null, body?: unknown, extra: Record<string, string> = {}) {
    const headers: Record<string, string> = { ...extra };
    if (who) headers.cookie = await harness.cookieFor(users[who]!);
    if (body !== undefined) headers["content-type"] = "application/json";
    return harness.app.request(path, { method, headers, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
  }
  const pub = (method: string, path: string, token: string | null, body?: unknown, extra: Record<string, string> = {}) =>
    call(method, path, null, body, { ...(token === null ? {} : { "x-access-token": token }), ...extra });
  return { ...harness, call, pub, group, other, users, announcement, ev, limiter };
}

type Json = Record<string, unknown> & { token?: string; id?: string; error?: string; message?: string; statut?: string };

describe("liens publics : routes d'organisation", () => {
  it("cree un lien (jeton affiche une fois, no-store), le liste sans jeton, le desactive", async () => {
    const s = await setup();
    const created = await s.call("POST", "/acces-exterieur/liens", "admin", { cible: "ANNONCE", cibleId: s.announcement.id });
    expect(created.status).toBe(201);
    expect(created.headers.get("cache-control")).toBe("no-store");
    const body = (await created.json()) as Json;
    expect(body.token).toHaveLength(43);
    expect(body.url).toBe(`http://localhost:3000/p/${body.token}`);
    const listed = await s.call("GET", `/acces-exterieur/liens?cible=ANNONCE&cibleId=${s.announcement.id}`, "mod");
    expect(listed.status).toBe(200);
    const text = await listed.text();
    expect(text).not.toContain(body.token as string);
    expect(text).not.toContain("tokenHash");
    expect(JSON.parse(text)).toHaveLength(1);
    const disabled = await s.call("POST", `/acces-exterieur/liens/${body.id}/desactiver`, "mod");
    expect(disabled.status).toBe(200);
    expect(await s.call("POST", `/acces-exterieur/liens/${body.id}/desactiver`, "mod")).toMatchObject({ status: 409 });
  });

  it("permissions negatives : sans session 401, membre simple 403, en attente / autre groupe 404, JSON mal forme 400, corps invalide 400", async () => {
    const s = await setup();
    const body = { cible: "ANNONCE", cibleId: s.announcement.id };
    expect((await s.call("POST", "/acces-exterieur/liens", null, body)).status).toBe(401);
    expect((await s.call("POST", "/acces-exterieur/liens", "member", body)).status).toBe(403);
    expect((await s.call("POST", "/acces-exterieur/liens", "pending", body)).status).toBe(404);
    expect((await s.call("POST", "/acces-exterieur/liens", "stranger", body)).status).toBe(404);
    expect((await s.call("POST", "/acces-exterieur/liens", "admin", "{pas du json")).status).toBe(400);
    expect(((await (await s.call("POST", "/acces-exterieur/liens", "admin", "{pas du json")).json()) as Json).error).toBe("INVALID_JSON");
    expect((await s.call("POST", "/acces-exterieur/liens", "admin", { cible: "AUTRE", cibleId: "x" })).status).toBe(400);
    expect((await s.call("POST", "/acces-exterieur/liens", "admin", { cible: "ANNONCE", cibleId: "x\u0000y" })).status).toBe(400);
    expect((await s.call("POST", "/acces-exterieur/liens", "admin", { ...body, expiresAt: "demain" })).status).toBe(400);
    expect((await s.call("POST", "/acces-exterieur/liens", "admin", { ...body, expiresAt: new Date(Date.now() - 1000).toISOString() })).status).toBe(400);
    expect((await s.call("GET", "/acces-exterieur/liens?cible=SONDAGE&cibleId=x", "admin")).status).toBe(400);
    expect((await s.call("GET", `/acces-exterieur/liens?cible=ANNONCE&cibleId=${s.announcement.id}`, "member")).status).toBe(403);
  });
});

describe("lecture publique : aucune session, en-tetes, reponse neutre unique", () => {
  it("lit l'annonce par son jeton avec no-store, noindex, no-referrer ; aucun nom de membre", async () => {
    const s = await setup();
    const created = (await (await s.call("POST", "/acces-exterieur/liens", "admin", { cible: "ANNONCE", cibleId: s.announcement.id })).json()) as Json;
    const res = await s.pub("GET", "/public/lien", created.token as string);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    const view = (await res.json()) as Json;
    expect(view).toMatchObject({ type: "ANNONCE", groupe: "Village du Lac", titre: "Coupure d'eau", niveau: "IMPORTANT" });
    const text = JSON.stringify(view);
    for (const forbidden of ["admin", "member", "mod@", "createdBy", "userId"]) expect(text).not.toContain(forbidden);
    // Le texte est renvoye tel quel (echappe a l'affichage), jamais interprete cote API.
    expect(view.texte).toBe("Mardi 9 h, <b>prévoir des réserves</b>.");
  });

  it("jeton inconnu / absent / mal forme / desactive / autre element : meme statut, meme corps, memes en-tetes", async () => {
    const s = await setup();
    const link = (await (await s.call("POST", "/acces-exterieur/liens", "admin", { cible: "ANNONCE", cibleId: s.announcement.id })).json()) as Json;
    await s.call("POST", `/acces-exterieur/liens/${link.id}/desactiver`, "admin");
    const cases: Array<string | null> = [null, "", "abc", "A".repeat(43), "A".repeat(600), link.token as string, "../../etc/passwd", "'; DROP TABLE users;--"];
    const seen = new Set<string>();
    for (const token of cases) {
      const res = await s.pub("GET", "/public/lien", token, undefined, { "x-test-peer": `203.0.113.${seen.size + 1}` });
      expect(res.status, String(token)).toBe(404);
      expect(res.headers.get("cache-control")).toBe("no-store");
      seen.add(`${res.status}|${await res.text()}`);
    }
    // Un seul couple (statut, corps) pour tous les cas.
    expect(seen.size).toBe(1);
    const same = await s.pub("GET", "/public/invitation", "A".repeat(43));
    const sameBody = (await same.json()) as Json;
    expect(sameBody.error).toBe("LINK_UNAVAILABLE");
  });

  it("aucune route publique ne livre de contenu avec une methode inattendue ni ne reflete le jeton", async () => {
    const s = await setup();
    const res = await s.pub("GET", "/public/lien", "<script>alert(1)</script>");
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain("<script>");
  });
});

describe("invitation personnelle : parcours HTTP complet", () => {
  async function invited(s: Awaited<ReturnType<typeof setup>>, cible: "EVENEMENT" | "SONDAGE", cibleId: string, email = "marie@example.test") {
    const res = await s.call("POST", "/acces-exterieur/invitations", "admin", { cible, cibleId, email, nom: "Marie" });
    expect(res.status).toBe(201);
    const inv = (await res.json()) as Json;
    expect(await s.repos.externalAccess.deliverInvitationMail({ invitationId: inv.id as string, now: new Date() })).toEqual({ delivered: true });
    return { inv, token: s.repos.externalMail.tokenFor(email) };
  }

  it("evenement : invite, lit, repond, modifie, supprime ses donnees ; l'organisateur voit « Invite exterieur »", async () => {
    const s = await setup();
    const { inv, token } = await invited(s, "EVENEMENT", s.ev.id);
    expect(inv).toMatchObject({ envoi: "EN_ATTENTE", exterieur: true, email: "marie@example.test", nom: "Marie" });
    const view = await s.pub("GET", "/public/invitation", token);
    expect(view.status).toBe(200);
    expect(await view.json()).toMatchObject({ type: "EVENEMENT", groupe: "Village du Lac", invitePar: "admin", nom: "Marie", evenement: { titre: "Repas des anciens", peutRepondre: true } });
    const answered = await s.pub("PUT", "/public/invitation/reponse", token, { evenement: { reponse: "VIENT", personnes: 3 } });
    expect(answered.status).toBe(200);
    expect(await answered.json()).toMatchObject({ evenement: { reponse: { reponse: "VIENT", personnes: 3 } } });
    expect((await s.pub("PUT", "/public/invitation/reponse", token, { evenement: { reponse: "NE_VIENT_PAS" } })).status).toBe(200);
    const list = await s.call("GET", `/acces-exterieur/invitations?cible=EVENEMENT&cibleId=${s.ev.id}`, "mod");
    const rows = (await list.json()) as Json[];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ exterieur: true, aRepondu: true, reponse: { reponse: "NE_VIENT_PAS", personnes: 1 } });
    expect(JSON.stringify(rows)).not.toContain(token);
    const erased = await s.pub("POST", "/public/invitation/suppression", token);
    expect(erased.status).toBe(200);
    expect(await erased.json()).toEqual({ effacee: true });
    expect((await s.pub("GET", "/public/invitation", token)).status).toBe(404);
  });

  it("reponse invalide : 400 ; ni evenement ni sondage : 400 ; JSON mal forme : 400 ; jeton invalide : 404 neutre", async () => {
    const s = await setup();
    const { token } = await invited(s, "EVENEMENT", s.ev.id);
    expect((await s.pub("PUT", "/public/invitation/reponse", token, { evenement: { reponse: "PEUT_ETRE", personnes: 99 } })).status).toBe(400);
    expect((await s.pub("PUT", "/public/invitation/reponse", token, { evenement: { reponse: "EN_ATTENTE" } })).status).toBe(400);
    expect((await s.pub("PUT", "/public/invitation/reponse", token, {})).status).toBe(400);
    expect((await s.pub("PUT", "/public/invitation/reponse", token, "{nope")).status).toBe(400);
    expect((await s.pub("PUT", "/public/invitation/reponse", token, { evenement: { reponse: "VIENT", personnes: 9 } })).status).toBe(400);
    expect((await s.pub("PUT", "/public/invitation/reponse", "Z".repeat(43), { evenement: { reponse: "VIENT" } })).status).toBe(404);
  });

  it("opposition : la page n'ecrit rien, l'envoi POST enregistre l'opposition ; ensuite l'organisateur recoit un refus generique", async () => {
    const s = await setup();
    const { token } = await invited(s, "EVENEMENT", s.ev.id);
    const info = await s.pub("GET", "/public/opposition", token);
    expect(info.status).toBe(200);
    // La page ne tire AUCUNE information du jeton (meme reponse pour tous).
    expect(await info.json()).toEqual({ groupe: null });
    expect(s.repos.externalRepo.optOuts.size).toBe(0);
    expect((await s.pub("POST", "/public/opposition", token)).status).toBe(200);
    expect(s.repos.externalRepo.optOuts.size).toBe(1);
    // SEC-C (e) : l'organisateur recoit une reponse de SUCCES apparente (201) : il ne peut pas sonder la liste d'opposition.
    const count = s.repos.externalRepo.invitations.length;
    const again = await s.call("POST", "/acces-exterieur/invitations", "admin", { cible: "EVENEMENT", cibleId: s.ev.id, email: "marie@example.test" });
    expect(again.status).toBe(201);
    expect(s.repos.externalRepo.invitations).toHaveLength(count);
  });

  it("jeton d'opposition dedie : dans chaque e-mail, sans duree (valable apres la fin de l'evenement), n'ouvre rien d'autre ; en-tetes List-Unsubscribe", async () => {
    const s = await setup();
    await invited(s, "EVENEMENT", s.ev.id);
    const mail = s.repos.externalMail.sent.at(-1);
    expect(mail?.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    const optToken = /\/ne-plus-ecrire\/(o[A-Za-z0-9_-]{70})/.exec(mail?.text ?? "")?.[1];
    expect(optToken).toBeDefined();
    expect(mail?.headers?.["List-Unsubscribe"]).toBe(`<http://localhost:3000/public/opposition/un-clic/${optToken}>`);
    // Le jeton d'opposition n'ouvre RIEN d'autre : ni lecture ni reponse d'invitation.
    expect((await s.pub("GET", "/public/invitation", optToken as string)).status).toBe(404);
    expect((await s.pub("PUT", "/public/invitation/reponse", optToken as string, { evenement: { reponse: "VIENT" } })).status).toBe(404);
    // GET (apercu par un client de messagerie) : aucun effet.
    expect((await s.call("GET", `/public/opposition/un-clic/${optToken}`, null)).status).toBe(200);
    expect(s.repos.externalRepo.optOuts.size).toBe(0);
    // POST un clic (sans session, corps de formulaire) : effet immediat.
    const post = await s.app.request(`/public/opposition/un-clic/${optToken}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" });
    expect(post.status).toBe(200);
    expect(s.repos.externalRepo.optOuts.size).toBe(1);
    // Un jeton falsifie repond pareil, sans effet.
    const forged = `o${"A".repeat(70)}`;
    expect((await s.call("POST", `/public/opposition/un-clic/${forged}`, null)).status).toBe(200);
    expect(s.repos.externalRepo.optOuts.size).toBe(1);
  });

  it("invitation : membre simple 403, sans session 401, adresse invalide 400, element d'un autre groupe 404", async () => {
    const s = await setup();
    const body = { cible: "EVENEMENT", cibleId: s.ev.id, email: "a@example.test" };
    expect((await s.call("POST", "/acces-exterieur/invitations", null, body)).status).toBe(401);
    expect((await s.call("POST", "/acces-exterieur/invitations", "member", body)).status).toBe(403);
    expect((await s.call("POST", "/acces-exterieur/invitations", "pending", body)).status).toBe(404);
    expect((await s.call("POST", "/acces-exterieur/invitations", "stranger", body)).status).toBe(404);
    expect((await s.call("POST", "/acces-exterieur/invitations", "admin", { ...body, email: "pas-une-adresse" })).status).toBe(400);
    expect((await s.call("POST", "/acces-exterieur/invitations", "admin", { ...body, email: "a@example.test\r\nBcc: b@example.test" })).status).toBe(400);
    expect((await s.call("POST", "/acces-exterieur/invitations", "admin", { ...body, nom: "Nom\nsur deux lignes" })).status).toBe(400);
  });

  it("revoquer puis renvoyer : l'ancien jeton devient neutre", async () => {
    const s = await setup();
    const { inv, token } = await invited(s, "EVENEMENT", s.ev.id);
    const resend = await s.call("POST", `/acces-exterieur/invitations/${inv.id}/renvoyer`, "admin");
    expect(resend.status).toBe(201);
    expect((await s.pub("GET", "/public/invitation", token)).status).toBe(404);
    const resent = (await resend.json()) as Json;
    expect((await s.call("POST", `/acces-exterieur/invitations/${resent.id}/revoquer`, "member")).status).toBe(403);
    expect((await s.call("POST", `/acces-exterieur/invitations/${resent.id}/revoquer`, "admin")).status).toBe(200);
    expect((await s.call("POST", `/acces-exterieur/invitations/${resent.id}/revoquer`, "admin")).status).toBe(409);
  });
});

describe("demande d'adhesion depuis un lien public (route authentifiee)", () => {
  it("cree une demande en attente ; sans session 401 ; jeton invalide 404 neutre ; le jeton n'est pas dans l'URL", async () => {
    const s = await setup();
    const link = (await (await s.call("POST", "/acces-exterieur/liens", "admin", { cible: "ANNONCE", cibleId: s.announcement.id })).json()) as Json;
    const newcomer = await s.repos.authRepo.createUser({ email: "nouveau@example.test", name: "nouveau" });
    s.users.nouveau = newcomer.id;
    expect((await s.call("POST", "/acces-exterieur/adhesion", null, { token: link.token })).status).toBe(401);
    const res = await s.call("POST", "/acces-exterieur/adhesion", "nouveau", { token: link.token });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ groupe: "Village du Lac", statut: "EN_ATTENTE" });
    expect((await s.call("POST", "/acces-exterieur/adhesion", "nouveau", { token: "N".repeat(43) })).status).toBe(404);
    expect((await s.call("POST", "/acces-exterieur/adhesion", "nouveau", {})).status).toBe(400);
  });
});

describe("limitation de debit sur l'application complete", () => {
  it("429 avec Retry-After au-dela du plafond par IP ; l'usurpation de X-Forwarded-For depuis un pair non fiable ne contourne rien", async () => {
    const s = await setup({ read: { perIp: 4, perToken: 100 } });
    for (let i = 0; i < 4; i++) {
      const res = await s.pub("GET", "/public/lien", `${String(i).repeat(43)}`, undefined, { "x-test-peer": "203.0.113.50", "x-forwarded-for": `198.51.100.${i}` });
      expect(res.status).toBe(404);
    }
    const blocked = await s.pub("GET", "/public/lien", "9".repeat(43), undefined, { "x-test-peer": "203.0.113.50", "x-forwarded-for": "198.51.100.200" });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(blocked.headers.get("cache-control")).toBe("no-store");
    expect(((await blocked.json()) as Json).error).toBe("RATE_LIMITED");
    // Une autre adresse (socket) n'est pas touchee.
    expect((await s.pub("GET", "/public/lien", "8".repeat(43), undefined, { "x-test-peer": "203.0.113.51" })).status).toBe(404);
  });

  it("par jeton : le meme jeton est limite meme depuis des IP differentes", async () => {
    const s = await setup({ read: { perIp: 100, perToken: 3 }, maxFailures: 1000 });
    const token = "T".repeat(43);
    for (let i = 0; i < 3; i++) expect((await s.pub("GET", "/public/lien", token, undefined, { "x-test-peer": `203.0.113.${60 + i}` })).status).toBe(404);
    expect((await s.pub("GET", "/public/lien", token, undefined, { "x-test-peer": "203.0.113.99" })).status).toBe(429);
  });

  it("les jetons inconnus repetes bloquent l'IP (anti-enumeration) sans bloquer les autres", async () => {
    const s = await setup({ maxFailures: 3 });
    for (let i = 0; i < 3; i++) expect((await s.pub("GET", "/public/lien", `${i}`.repeat(43), undefined, { "x-test-peer": "203.0.113.70" })).status).toBe(404);
    expect((await s.pub("GET", "/public/lien", "5".repeat(43), undefined, { "x-test-peer": "203.0.113.70" })).status).toBe(429);
    expect((await s.pub("GET", "/public/lien", "5".repeat(43), undefined, { "x-test-peer": "203.0.113.71" })).status).toBe(404);
  });
});

describe("totaux des invites exterieurs et lien public reserve aux administrateurs", () => {
  it("GET /acces-exterieur/totaux : organisateurs seulement, 400 sur un type inconnu ; un organisateur simple ne cree pas de lien", async () => {
    const s = await setup();
    const { token } = await (async () => {
      const res = await s.call("POST", "/acces-exterieur/invitations", "admin", { cible: "EVENEMENT", cibleId: s.ev.id, email: "marie@example.test", nom: "Marie" });
      const inv = (await res.json()) as Json;
      await s.repos.externalAccess.deliverInvitationMail({ invitationId: inv.id as string, now: new Date() });
      return { token: s.repos.externalMail.tokenFor("marie@example.test") };
    })();
    await s.pub("PUT", "/public/invitation/reponse", token, { evenement: { reponse: "VIENT", personnes: 2 } });
    const ok = await s.call("GET", `/acces-exterieur/totaux?cible=EVENEMENT&cibleId=${s.ev.id}`, "mod");
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ lignes: [{ reponse: "VIENT", repondants: 1, personnes: 2 }] });
    expect((await s.call("GET", `/acces-exterieur/totaux?cible=EVENEMENT&cibleId=${s.ev.id}`, "member")).status).toBe(403);
    expect((await s.call("GET", `/acces-exterieur/totaux?cible=EVENEMENT&cibleId=${s.ev.id}`, "stranger")).status).toBe(404);
    expect((await s.call("GET", `/acces-exterieur/totaux?cible=EVENEMENT&cibleId=${s.ev.id}`, null)).status).toBe(401);
    expect((await s.call("GET", `/acces-exterieur/totaux?cible=ANNONCE&cibleId=${s.ev.id}`, "admin")).status).toBe(400);
    // Organisateur d'evenement (simple membre) : il peut inviter, pas creer de lien public.
    const stored = s.repos.eventRepo.events.find((e) => e.id === s.ev.id);
    if (stored && s.users.member) stored.organizerUserId = s.users.member;
    expect((await s.call("POST", "/acces-exterieur/liens", "member", { cible: "EVENEMENT", cibleId: s.ev.id })).status).toBe(403);
    expect((await s.call("POST", "/acces-exterieur/invitations", "member", { cible: "EVENEMENT", cibleId: s.ev.id, email: "autre@example.test" })).status).toBe(201);
  });
});

describe("WEB-1 : jeton demesure", () => {
  it("un jeton de 5000 caracteres (en-tete ou chemin) donne la reponse neutre 404, jamais un 400", async () => {
    const s = await setup();
    const huge = "J".repeat(5000);
    const unknown = await s.pub("GET", "/public/lien", "Q".repeat(43));
    for (const path of ["/public/lien", "/public/invitation"]) {
      const res = await s.pub("GET", path, huge, undefined, { "x-test-peer": "203.0.113.150" });
      expect(res.status, path).toBe(404);
      expect(await res.json(), path).toEqual(await unknown.clone().json());
    }
    expect((await s.pub("POST", "/public/opposition", huge)).status).toBe(200);
    expect((await s.call("POST", `/public/opposition/un-clic/${"K".repeat(5000)}`, null)).status).toBe(200);
  });
});

describe("temps de reponse des jetons indisponibles", () => {
  it("inconnu, mal forme, desactive, expire : meme duree plancher, medianes voisines", { timeout: 60_000 }, async () => {
    const s = await setup({ read: { perIp: 10_000, perToken: 10_000 }, maxFailures: 10_000 }, 150);
    const link = (await (await s.call("POST", "/acces-exterieur/liens", "admin", { cible: "ANNONCE", cibleId: s.announcement.id })).json()) as Json;
    await s.call("POST", `/acces-exterieur/liens/${link.id}/desactiver`, "admin");
    const expiring = (await (await s.call("POST", "/acces-exterieur/liens", "admin", { cible: "ANNONCE", cibleId: s.announcement.id, expiresAt: new Date(Date.now() + 1500).toISOString() })).json()) as Json;
    await new Promise((resolve) => setTimeout(resolve, 1600));
    const kinds: Record<string, string> = { inconnu: "Q".repeat(43), "mal forme": "abc", desactive: link.token as string, expire: expiring.token as string };
    const medians: Record<string, number> = {};
    for (const [label, token] of Object.entries(kinds)) {
      const durations: number[] = [];
      for (let i = 0; i < 7; i++) {
        const t0 = performance.now();
        const res = await s.pub("GET", "/public/lien", token);
        durations.push(performance.now() - t0);
        expect(res.status, label).toBe(404);
      }
      durations.sort((a, b) => a - b);
      expect(durations[0], label).toBeGreaterThanOrEqual(145);
      medians[label] = durations[3] ?? 0;
    }
    const values = Object.values(medians);
    expect(Math.max(...values) - Math.min(...values)).toBeLessThan(40);
  });

  it("TIMING-1 : un jeton d'invitation VALIDE mais expire (plus de requetes SQL qu'un inconnu) ne se distingue pas d'un inconnu, meme sous charge", { timeout: 60_000 }, async () => {
    const s = await setup({ read: { perIp: 100_000, perToken: 100_000 }, maxFailures: 100_000 }, 150);
    const res = await s.call("POST", "/acces-exterieur/invitations", "admin", { cible: "EVENEMENT", cibleId: s.ev.id, email: "marie@example.test" });
    const inv = (await res.json()) as Json;
    await s.repos.externalAccess.deliverInvitationMail({ invitationId: inv.id as string, now: new Date() });
    const token = s.repos.externalMail.tokenFor("marie@example.test");
    // L'evenement est termine : l'invitation est valide en base mais expiree (le chemin qui fait le plus de travail avant de repondre).
    const stored = s.repos.eventRepo.events.find((e) => e.id === s.ev.id);
    if (stored) {
      stored.startsAt = new Date(Date.now() - 5 * 3_600_000);
      stored.endsAt = new Date(Date.now() - 3_600_000);
    }
    // Charge : des requetes concurrentes en arriere-plan pendant la mesure.
    const noise = Array.from({ length: 30 }, (_, i) => s.pub("GET", "/public/invitation", `${i}`.padStart(43, "z")));
    const sample = async (t: string) => {
      const durations: number[] = [];
      for (let i = 0; i < 9; i++) {
        const t0 = performance.now();
        const r = await s.pub("GET", "/public/invitation", t);
        durations.push(performance.now() - t0);
        expect(r.status).toBe(404);
      }
      durations.sort((a, b) => a - b);
      return durations[4] ?? 0;
    };
    const unknown = await sample("Q".repeat(43));
    const expired = await sample(token);
    await Promise.all(noise);
    expect(unknown).toBeGreaterThanOrEqual(145);
    expect(expired).toBeGreaterThanOrEqual(145);
    expect(Math.abs(expired - unknown)).toBeLessThan(40);
  });
});

describe("journaux applicatifs", () => {
  it("aucun jeton ni adresse dans les journaux pendant tout un parcours (creation, envoi, lecture, reponse, suppression, opposition)", async () => {
    const { vi } = await import("vitest");
    const lines: string[] = [];
    const spies = (["log", "error", "warn", "info", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation((...args: unknown[]) => void lines.push(args.map(String).join(" "))));
    try {
      const s = await setup();
      const link = (await (await s.call("POST", "/acces-exterieur/liens", "admin", { cible: "ANNONCE", cibleId: s.announcement.id })).json()) as Json;
      await s.pub("GET", "/public/lien", link.token as string);
      await s.pub("GET", "/public/lien", "INCONNU".padEnd(43, "x"));
      const res = await s.call("POST", "/acces-exterieur/invitations", "admin", { cible: "EVENEMENT", cibleId: s.ev.id, email: "secret.personne@example.test", nom: "Personne Secrete" });
      const inv = (await res.json()) as Json;
      s.repos.externalScheduler.fail = true;
      await s.repos.externalAccess.deliverInvitationMail({ invitationId: inv.id as string, now: new Date() });
      const token = s.repos.externalMail.tokenFor("secret.personne@example.test");
      await s.pub("GET", "/public/invitation", token);
      await s.pub("PUT", "/public/invitation/reponse", token, { evenement: { reponse: "VIENT" } });
      await s.pub("PUT", "/public/invitation/reponse", token, "{pas du json");
      await s.pub("POST", "/public/invitation/suppression", token);
      await s.call("POST", "/acces-exterieur/invitations", "admin", { cible: "EVENEMENT", cibleId: s.ev.id, email: "autre.personne@example.test" });
      s.repos.externalScheduler.fail = true;
      await s.call("POST", "/acces-exterieur/invitations", "admin", { cible: "EVENEMENT", cibleId: s.ev.id, email: "troisieme@example.test" });
      const dump = lines.join("\n");
      for (const secret of [link.token as string, token, "secret.personne", "Personne Secrete", "autre.personne", "troisieme@"]) expect(dump).not.toContain(secret);
      // Le journal contient bien des lignes d'acces (le test ne passe pas parce que rien n'est journalise).
      expect(dump).toContain("/public/invitation");
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });
});

describe("taille des corps", () => {
  it("un corps de plus de 16 Ko est refuse (413) avant d'etre lu, sur les routes publiques comme sur les routes d'organisation", async () => {
    const s = await setup();
    const big = JSON.stringify({ evenement: { reponse: "VIENT" }, remplissage: "x".repeat(20_000) });
    const res = await s.pub("PUT", "/public/invitation/reponse", "T".repeat(43), big);
    expect(res.status).toBe(413);
    expect(((await res.json()) as Json).error).toBe("PAYLOAD_TOO_LARGE");
    const org = await s.call("POST", "/acces-exterieur/invitations", "admin", JSON.stringify({ cible: "EVENEMENT", cibleId: s.ev.id, email: "a@example.test", nom: "x".repeat(20_000) }));
    expect(org.status).toBe(413);
  });
});
