import { beforeEach, describe, expect, it } from "vitest";
import { LINKS_MAX_ACTIVE_PER_TARGET } from "../src/domain/externalAccessLifecycle";
import { hashToken } from "../src/lib/publicToken";
import { buildExternalHarness, days, hours, KEYS, T0, type ExternalHarness } from "./support/externalHarness";

let h: ExternalHarness;
beforeEach(async () => {
  h = await buildExternalHarness();
});

async function link(targetType: "ANNONCE" | "EVENEMENT", targetId: string, who = h.ids.admin, expiresAt?: Date | null) {
  const r = await h.externalService.createLink({ requestingUserId: who, targetType, targetId, expiresAt, now: T0 });
  if (!r.ok) throw new Error(`${r.error} ${r.message}`);
  return r.value;
}

async function suspend(userId: string) {
  await h.moderationRepo.createSanction({ groupId: h.groupId, userId, niveau: "SUSPENSION", motif: "t", dureeJours: 7, sujetId: null, expireAt: days(7) } as never);
}

describe("creation d'un lien public", () => {
  it("renvoie le jeton UNE fois (43 caracteres), jamais stocke en clair, et inscrit la creation au journal sans jeton", async () => {
    const a = await h.announcement();
    const { token, url, link: summary } = await link("ANNONCE", a.id);
    expect(token).toHaveLength(43);
    expect(url).toBe(`http://localhost:3000/p/${token}`);
    expect(summary.statut).toBe("ACTIF");
    const stored = h.externalRepo.links[0];
    expect(stored?.tokenHash).toBe(hashToken(token, KEYS.current));
    expect(JSON.stringify(h.externalRepo.links)).not.toContain(token);
    const entries = await h.moderationRepo.listJournalForGroup(h.groupId);
    const created = entries.find((e) => e.type === "LIEN_PUBLIC_CREE");
    expect(created).toBeDefined();
    expect(JSON.stringify(entries)).not.toContain(token);
  });

  it("la liste des liens ne renvoie ni jeton ni empreinte", async () => {
    const a = await h.announcement();
    const { token } = await link("ANNONCE", a.id);
    const listed = await h.externalService.listLinks({ requestingUserId: h.ids.admin, targetType: "ANNONCE", targetId: a.id, now: T0 });
    expect(listed.ok).toBe(true);
    const text = JSON.stringify(listed);
    expect(text).not.toContain(token);
    expect(text).not.toContain("tokenHash");
    expect(text).not.toContain(hashToken(token, KEYS.current));
  });

  it("administrateur et moderateur actifs seulement ; un membre simple est refuse ; les autres ne voient pas l'element", async () => {
    const a = await h.announcement();
    expect(await h.externalService.createLink({ requestingUserId: h.ids.mod, targetType: "ANNONCE", targetId: a.id, now: T0 })).toMatchObject({ ok: true });
    expect(await h.externalService.createLink({ requestingUserId: h.ids.member, targetType: "ANNONCE", targetId: a.id, now: T0 })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    for (const who of [h.ids.outsider, h.ids.pending]) {
      expect(await h.externalService.createLink({ requestingUserId: who, targetType: "ANNONCE", targetId: a.id, now: T0 })).toMatchObject({ ok: false, error: "NOT_FOUND" });
    }
    await suspend(h.ids.mod);
    expect(await h.externalService.createLink({ requestingUserId: h.ids.mod, targetType: "ANNONCE", targetId: a.id, now: T0 })).toMatchObject({ ok: false, error: "NOT_FOUND" });
    expect(await h.externalService.listLinks({ requestingUserId: h.ids.member, targetType: "ANNONCE", targetId: a.id, now: T0 })).toMatchObject({ ok: false, error: "FORBIDDEN" });
  });

  it("aucune fuite entre groupes : un administrateur d'un autre groupe ne voit pas l'element", async () => {
    const a = await h.announcement();
    const other = await h.groupRepo.createGroup({ name: "Ailleurs" });
    const boss = await h.authRepo.createUser({ email: "boss@example.test", name: "boss" });
    await h.groupRepo.createMembership({ userId: boss.id, groupId: other.id, role: "ADMINISTRATEUR", status: "ACTIF" });
    expect(await h.externalService.createLink({ requestingUserId: boss.id, targetType: "ANNONCE", targetId: a.id, now: T0 })).toMatchObject({ ok: false, error: "NOT_FOUND" });
    const { link: l } = await link("ANNONCE", a.id);
    expect(await h.externalService.disableLink({ requestingUserId: boss.id, linkId: l.id, now: T0 })).toMatchObject({ ok: false, error: "NOT_FOUND" });
  });

  it("refuse une annonce programmee, retiree ou archivee, un element inconnu, une expiration passee ou trop lointaine", async () => {
    const scheduled = await h.announcement({ publishAt: days(2) });
    const archived = await h.announcement({ publishAt: days(-5), endsAt: days(-1) });
    const retired = await h.announcement();
    await h.announcementRepo.retireIfActive(retired.id, h.ids.admin, T0);
    for (const id of [scheduled.id, archived.id, retired.id]) {
      expect(await h.externalService.createLink({ requestingUserId: h.ids.admin, targetType: "ANNONCE", targetId: id, now: T0 })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    }
    expect(await h.externalService.createLink({ requestingUserId: h.ids.admin, targetType: "ANNONCE", targetId: "inconnu", now: T0 })).toMatchObject({ ok: false, error: "NOT_FOUND" });
    const a = await h.announcement();
    for (const bad of [T0, days(-1), days(400)]) {
      expect(await h.externalService.createLink({ requestingUserId: h.ids.admin, targetType: "ANNONCE", targetId: a.id, expiresAt: bad, now: T0 })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    }
  });

  it(`plafonne a ${LINKS_MAX_ACTIVE_PER_TARGET} liens actifs par element`, async () => {
    const a = await h.announcement();
    for (let i = 0; i < LINKS_MAX_ACTIVE_PER_TARGET; i++) await link("ANNONCE", a.id);
    expect(await h.externalService.createLink({ requestingUserId: h.ids.admin, targetType: "ANNONCE", targetId: a.id, now: T0 })).toMatchObject({ ok: false, error: "TOO_MANY_LINKS" });
  });
});

describe("lecture par lien public : contenu minimal, aucune interaction", () => {
  it("annonce : titre, texte, niveau, groupe ; aucun nom de membre, aucun compteur", async () => {
    const a = await h.announcement({ titre: "<b>Coupure</b> d'eau", texte: "Mardi 9 h <script>alert(1)</script>" });
    const { token } = await link("ANNONCE", a.id);
    const r = await h.externalService.readPublicLink({ token, now: hours(1) });
    expect(r).toMatchObject({ ok: true, value: { kind: "ANNONCE", groupName: "Village", titre: "<b>Coupure</b> d'eau", niveau: "IMPORTANT" } });
    const json = JSON.stringify(r);
    for (const forbidden of ["admin", "member", "userId", "createdBy", "lectures", "confirm"]) expect(json.toLowerCase()).not.toContain(forbidden);
  });

  it("evenement : date, heure, lieu, statut (A venir, Annule, Termine) ; aucune reponse ni participant", async () => {
    const e = await h.event();
    await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", personnes: 2, now: T0 });
    const { token } = await link("EVENEMENT", e.id);
    const upcoming = await h.externalService.readPublicLink({ token, now: hours(1) });
    expect(upcoming).toMatchObject({ ok: true, value: { kind: "EVENEMENT", titre: "Repas des anciens", lieu: "Salle des fêtes", statut: "A_VENIR" } });
    const json = JSON.stringify(upcoming);
    for (const forbidden of ["member", "participant", "personnes", "reponse", "places"]) expect(json.toLowerCase()).not.toContain(forbidden);
    expect(await h.externalService.readPublicLink({ token, now: days(21) })).toMatchObject({ ok: true, value: { statut: "TERMINE" } });
    await h.service.cancel({ eventId: e.id, requestingUserId: h.ids.admin, motif: "Pluie", now: hours(2) });
    expect(await h.externalService.readPublicLink({ token, now: hours(3) })).toMatchObject({ ok: true, value: { statut: "ANNULE" } });
  });

  it("jeton inconnu, mal forme, desactive, expire (borne incluse), element retire, archive, programme ou propose : MEME reponse neutre", async () => {
    const live = await h.announcement();
    const other = await h.announcement();
    const retired = await h.announcement();
    const early = await h.announcement({ endsAt: days(1) });
    const ev = await h.event();
    const proposed = await h.service.propose({ groupId: h.groupId, requestingUserId: h.ids.member, titre: "Idée", categorie: "FETE", startsAt: days(30), lieu: "Ici", now: T0 });
    if (!proposed.ok) throw new Error("proposition refusee");
    const disabledLink = await link("ANNONCE", live.id);
    await h.externalService.disableLink({ requestingUserId: h.ids.admin, linkId: disabledLink.link.id, now: T0 });
    const expiring = await link("ANNONCE", other.id, h.ids.admin, hours(5));
    const retiredLink = await link("ANNONCE", retired.id);
    await h.announcementRepo.retireIfActive(retired.id, h.ids.admin, T0);
    const earlyLink = await link("ANNONCE", early.id);
    const proposalLink = await h.externalRepo.createLinkWithinQuota({ groupId: h.groupId, targetType: "EVENEMENT", targetId: proposed.value.id, tokenHash: hashToken("x".repeat(43), KEYS.current), createdByUserId: h.ids.admin, expiresAt: null, now: T0 }, 10);
    expect("exceeded" in proposalLink).toBe(false);
    const evLink = await link("EVENEMENT", ev.id);

    const baseline = await h.externalService.readPublicLink({ token: "A".repeat(43), now: hours(1) });
    expect(baseline).toMatchObject({ ok: false, error: "UNAVAILABLE" });
    const cases: Array<[string, string, Date]> = [
      ["mal forme court", "abc", hours(1)],
      ["mal forme long", "z".repeat(5000), hours(1)],
      ["caracteres speciaux", "../../etc/passwd", hours(1)],
      ["desactive", disabledLink.token, hours(1)],
      ["expire exactement a l'echeance", expiring.token, hours(5)],
      ["expire depuis", expiring.token, hours(6)],
      ["annonce retiree", retiredLink.token, hours(1)],
      ["annonce archivee", earlyLink.token, days(2)],
      ["proposition d'evenement", "x".repeat(43), hours(1)],
    ];
    for (const [label, token, now] of cases) {
      expect(await h.externalService.readPublicLink({ token, now }), label).toEqual(baseline);
    }
    // Les liens valides restent lisibles (le test compare bien des cas differents).
    expect((await h.externalService.readPublicLink({ token: expiring.token, now: hours(4) })).ok).toBe(true);
    expect((await h.externalService.readPublicLink({ token: evLink.token, now: hours(1) })).ok).toBe(true);
  });

  it("un jeton d'un autre element ne donne jamais acces a celui-ci (chaque jeton ne lit que son element)", async () => {
    const a = await h.announcement({ titre: "Annonce A" });
    const b = await h.announcement({ titre: "Annonce B" });
    const la = await link("ANNONCE", a.id);
    const lb = await link("ANNONCE", b.id);
    expect(await h.externalService.readPublicLink({ token: la.token, now: hours(1) })).toMatchObject({ value: { titre: "Annonce A" } });
    expect(await h.externalService.readPublicLink({ token: lb.token, now: hours(1) })).toMatchObject({ value: { titre: "Annonce B" } });
  });
});

describe("desactivation, expiration et journal", () => {
  it("desactive une fois (journal), puis le lien repond comme un jeton inconnu ; la seconde desactivation est refusee", async () => {
    const a = await h.announcement();
    const { link: l, token } = await link("ANNONCE", a.id);
    expect((await h.externalService.readPublicLink({ token, now: hours(1) })).ok).toBe(true);
    expect(await h.externalService.disableLink({ requestingUserId: h.ids.member, linkId: l.id, now: hours(1) })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await h.externalService.disableLink({ requestingUserId: h.ids.mod, linkId: l.id, now: hours(1) })).toMatchObject({ ok: true, value: { statut: "DESACTIVE" } });
    expect(await h.externalService.disableLink({ requestingUserId: h.ids.mod, linkId: l.id, now: hours(1) })).toMatchObject({ ok: false, error: "ALREADY_DISABLED" });
    expect(await h.externalService.readPublicLink({ token, now: hours(2) })).toMatchObject({ ok: false, error: "UNAVAILABLE" });
    const entries = await h.moderationRepo.listJournalForGroup(h.groupId);
    expect(entries.filter((e) => e.type === "LIEN_PUBLIC_DESACTIVE")).toHaveLength(1);
  });

  it("l'expiration est inscrite au journal UNE seule fois par le balayage, meme rejoue", async () => {
    const a = await h.announcement();
    await link("ANNONCE", a.id, h.ids.admin, hours(5));
    expect(await h.externalService.sweep({ now: hours(4) })).toMatchObject({ linksLogged: 0 });
    expect(await h.externalService.sweep({ now: hours(5) })).toMatchObject({ linksLogged: 1 });
    expect(await h.externalService.sweep({ now: hours(6) })).toMatchObject({ linksLogged: 0 });
    const entries = await h.moderationRepo.listJournalForGroup(h.groupId);
    expect(entries.filter((e) => e.type === "LIEN_PUBLIC_EXPIRE")).toHaveLength(1);
  });
});

describe("demande d'adhesion depuis un lien public", () => {
  it("cree une demande « en attente » (idempotente) ; un lien invalide ne cree rien", async () => {
    const a = await h.announcement();
    const { token } = await link("ANNONCE", a.id);
    const newcomer = await h.authRepo.createUser({ email: "nouveau@example.test", name: "nouveau" });
    const r = await h.externalService.joinFromPublicLink({ token, userId: newcomer.id, now: hours(1) });
    expect(r).toMatchObject({ ok: true, value: { groupName: "Village", statut: "EN_ATTENTE" } });
    expect(h.groupRepo.memberships.filter((m) => m.userId === newcomer.id)).toHaveLength(1);
    expect(await h.externalService.joinFromPublicLink({ token, userId: newcomer.id, now: hours(2) })).toMatchObject({ ok: true, value: { statut: "EN_ATTENTE" } });
    expect(h.groupRepo.memberships.filter((m) => m.userId === newcomer.id)).toHaveLength(1);
    const other = await h.authRepo.createUser({ email: "autre@example.test", name: "autre" });
    expect(await h.externalService.joinFromPublicLink({ token: "B".repeat(43), userId: other.id, now: hours(1) })).toMatchObject({ ok: false, error: "UNAVAILABLE" });
    expect(h.groupRepo.memberships.some((m) => m.userId === other.id)).toBe(false);
  });

  it("un lien desactive ou expire ne permet plus de demander l'adhesion", async () => {
    const a = await h.announcement();
    const { token, link: l } = await link("ANNONCE", a.id);
    await h.externalService.disableLink({ requestingUserId: h.ids.admin, linkId: l.id, now: hours(1) });
    const u = await h.authRepo.createUser({ email: "u@example.test", name: "u" });
    expect(await h.externalService.joinFromPublicLink({ token, userId: u.id, now: hours(2) })).toMatchObject({ ok: false, error: "UNAVAILABLE" });
  });
});
