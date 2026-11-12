import { beforeEach, describe, expect, it, vi } from "vitest";
import { ERASE_DELAY_MS, INVITATIONS_MAX_PER_ACCOUNT_PER_DAY, JOIN_REQUESTS_MAX_PER_GROUP_PER_HOUR } from "../src/domain/externalAccessLifecycle";
import { renderInvitationEmail } from "../src/domain/externalMail";
import { buildExternalHarness, days, hours, KEYS, OPTOUT_KEY, T0, type ExternalHarness } from "./support/externalHarness";

/**
 * Tranche 12, iteration 2 : DATA-B (revoquer puis reinviter), DATA-C (totaux conserves), DATA-D (ligne poison), SEC-C (rotation de cle),
 * SEC-E (anciennete, plafond par compte, texte sortant), DROITS-1 (droits relus a la lecture), adhesion par lien public.
 */
let h: ExternalHarness;
beforeEach(async () => {
  h = await buildExternalHarness();
});

const EMAIL = "marie@example.test";

async function inviteOk(targetType: "EVENEMENT" | "SONDAGE", targetId: string, email = EMAIL, who = h.ids.admin, now = T0) {
  const r = await h.externalService.invite({ requestingUserId: who, targetType, targetId, email, now });
  if (!r.ok) throw new Error(`${r.error} ${r.message}`);
  return r.value;
}

async function deliver(invitationId: string, email = EMAIL, now = T0) {
  expect((await h.externalService.deliverInvitationMail({ invitationId, now })).delivered).toBe(true);
  return h.mailSender.tokenFor(email);
}

describe("DATA-B : revoquer puis reinviter la meme adresse", () => {
  it("la personne garde sa reference (une seule reponse comptee) et l'effacement couvre aussi l'ancienne ligne revoquee", async () => {
    const e = await h.event();
    const first = await inviteOk("EVENEMENT", e.id);
    const token1 = await deliver(first.id);
    expect(await h.externalService.respond({ token: token1, now: hours(1), event: { reponse: "VIENT", personnes: 2 } })).toMatchObject({ ok: true });
    await h.externalService.revokeInvitation({ requestingUserId: h.ids.admin, invitationId: first.id, now: hours(2) });
    const second = await inviteOk("EVENEMENT", e.id, EMAIL, h.ids.admin, hours(3));
    expect(new Set(h.externalRepo.invitations.map((i) => i.personRef)).size).toBe(1);
    // La reponse deja donnee n'est pas comptee deux fois.
    expect((await h.externalRepo.eventExternalTotals(e.id)).lignes).toEqual([{ kind: "VIENT", repondants: 1, personnes: 2 }]);
    const token2 = await deliver(second.id, EMAIL, hours(3));
    expect(await h.externalService.eraseMyData({ token: token2, now: hours(4) })).toEqual({ erased: true });
    // Les DEUX lignes (revoquee et active) sont effacees.
    expect(h.externalRepo.invitations.every((i) => i.deletedAt !== null && i.personRef === null && i.emailHash === null && i.emailCanonHash === null)).toBe(true);
  });
});

describe("DATA-C : les totaux survivent a l'effacement a J+30", () => {
  it("evenement : la reponse est supprimee mais le total (repondants, personnes) est conserve, sans lien", async () => {
    const e = await h.event();
    const inv = await inviteOk("EVENEMENT", e.id);
    const token = await deliver(inv.id);
    await h.externalService.respond({ token, now: hours(1), event: { reponse: "VIENT", personnes: 3 } });
    const other = await inviteOk("EVENEMENT", e.id, "paul@example.test");
    const token2 = await deliver(other.id, "paul@example.test");
    await h.externalService.respond({ token: token2, now: hours(1), event: { reponse: "NE_VIENT_PAS" } });
    const end = new Date(e.endsAt?.getTime() ?? 0);
    const sweepAt = new Date(end.getTime() + ERASE_DELAY_MS);
    expect(await h.externalService.sweep({ now: sweepAt })).toMatchObject({ erased: 2 });
    expect(h.externalRepo.eventResponses).toHaveLength(0);
    expect((await h.externalRepo.eventExternalTotals(e.id)).lignes).toEqual([
      { kind: "NE_VIENT_PAS", repondants: 1, personnes: 1 },
      { kind: "VIENT", repondants: 1, personnes: 3 },
    ]);
    // Aucune trace d'une personne dans les totaux.
    expect(JSON.stringify(h.externalRepo.erasedTotals)).not.toMatch(/marie|paul|personRef/);
  });

  it("evenement : une suppression A LA DEMANDE avant la fin retire la reponse des totaux (rien n'est conserve)", async () => {
    const e = await h.event();
    const inv = await inviteOk("EVENEMENT", e.id);
    const token = await deliver(inv.id);
    await h.externalService.respond({ token, now: hours(1), event: { reponse: "VIENT", personnes: 2 } });
    await h.externalService.eraseMyData({ token, now: hours(2) });
    expect((await h.externalRepo.eventExternalTotals(e.id)).lignes).toEqual([]);
  });

  it("sondage nominatif : participantCount, repondants et resultats viennent d'UNE seule source apres l'effacement", async () => {
    const p = await h.poll();
    const [a] = await h.pollRepo.listOptions(p.poll.id);
    const inv = await inviteOk("SONDAGE", p.poll.id);
    const token = await deliver(inv.id);
    await h.externalService.respond({ token, now: hours(1), poll: [{ optionId: a?.id ?? "" }] });
    await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: [{ optionId: a?.id ?? "" }], now: hours(1) });
    const sweepAt = new Date(p.poll.endsAt.getTime() + ERASE_DELAY_MS);
    await h.externalService.sweep({ now: sweepAt });
    const detail = await h.pollService.get({ pollId: p.poll.id, requestingUserId: h.ids.member, now: sweepAt });
    const results = await h.pollService.results({ pollId: p.poll.id, requestingUserId: h.ids.member, now: sweepAt });
    expect(detail.ok && detail.value.participantCount).toBe(2);
    expect(results.ok && results.value.view?.respondents).toBe(2);
    expect(await h.externalRepo.pollExternalParticipantCount(p.poll.id)).toBe(1);
    // Les reponses conservees ne portent plus aucune reference de personne (un identifiant aleatoire par ligne).
    const refs = h.externalRepo.answers.map((r) => r.personRef);
    expect(refs).toHaveLength(1);
    expect(h.externalRepo.invitations.every((i) => i.personRef === null)).toBe(true);
  });
});

describe("DATA-D : une ligne qui echoue ne bloque pas le balayage", () => {
  it("l'effacement d'une invitation en erreur n'empeche pas les suivantes", async () => {
    const e1 = await h.event({ titre: "Un" });
    const e2 = await h.event({ titre: "Deux" });
    const a = await inviteOk("EVENEMENT", e1.id, "a@example.test");
    const b = await inviteOk("EVENEMENT", e2.id, "b@example.test");
    const spy = vi.spyOn(h.externalRepo, "eraseInvitation").mockImplementationOnce(async () => {
      throw new Error("ligne poison");
    });
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sweepAt = new Date(days(20).getTime() + 3 * 3_600_000 + ERASE_DELAY_MS);
    const result = await h.externalService.sweep({ now: sweepAt });
    spy.mockRestore();
    quiet.mockRestore();
    expect(result.erased).toBe(1);
    expect(h.externalRepo.invitations.filter((i) => i.deletedAt !== null)).toHaveLength(1);
    // Au balayage suivant, la ligne qui avait echoue est reprise.
    expect((await h.externalService.sweep({ now: sweepAt })).erased).toBe(1);
    expect([a.id, b.id]).toHaveLength(2);
  });

  it("le journal d'expiration d'un lien est ecrit AVANT la marque : un journal en panne est reessaye, jamais perdu ; un lien en erreur ne bloque pas l'autre", async () => {
    const mk = async (titre: string) => {
      const ann = await h.announcement({ titre });
      const r = await h.externalService.createLink({ requestingUserId: h.ids.admin, targetType: "ANNONCE", targetId: ann.id, expiresAt: days(2), now: T0 });
      if (!r.ok) throw new Error(r.message);
      return r.value.link.id;
    };
    const l1 = await mk("A");
    const l2 = await mk("B");
    const addJournalEntry = vi.spyOn(h.moderationRepo, "addJournalEntry").mockImplementationOnce(async () => {
      throw new Error("journal en panne");
    });
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const first = await h.externalService.sweep({ now: days(3) });
    expect(first.linksLogged).toBe(1);
    expect(h.externalRepo.links.find((l) => l.id === l1)?.expiryLoggedAt).toBeNull();
    expect(h.externalRepo.links.find((l) => l.id === l2)?.expiryLoggedAt).not.toBeNull();
    const second = await h.externalService.sweep({ now: days(3) });
    expect(second.linksLogged).toBe(1);
    expect(h.externalRepo.links.find((l) => l.id === l1)?.expiryLoggedAt).not.toBeNull();
    addJournalEntry.mockRestore();
    quiet.mockRestore();
  });
});

describe("WEB-1 : un envoi non tente n'est pas compte comme un echec", () => {
  it("donnees illisibles (cle changee) : l'invitation est liberee sans consommer de tentative", async () => {
    const e = await h.event();
    const inv = await inviteOk("EVENEMENT", e.id);
    const row = h.externalRepo.invitations.find((i) => i.id === inv.id);
    if (row) row.emailEnc = null;
    expect(await h.externalService.deliverInvitationMail({ invitationId: inv.id, now: hours(1) })).toEqual({ delivered: false });
    expect(row?.mailAttempts).toBe(0);
    expect(row?.mailClaimedAt).toBeNull();
  });
});

describe("SEC-C : rotation de cle et liens publics, opposition independante de PUBLIC_TOKEN_KEY", () => {
  const NEW_KEY = "nouvelle-cle-publique-0123456789abcdef-xyz";

  it("un lien public cree avant la rotation reste valable APRES le retrait de PUBLIC_TOKEN_KEY_PREVIOUS (empreinte reecrite a la lecture)", async () => {
    const ann = await h.announcement();
    const created = await h.externalService.createLink({ requestingUserId: h.ids.admin, targetType: "ANNONCE", targetId: ann.id, now: T0 });
    if (!created.ok) throw new Error(created.message);
    const rotating = h.makeService({ keys: { current: NEW_KEY, previous: KEYS.current } });
    expect(await rotating.readPublicLink({ token: created.value.token, now: hours(1) })).toMatchObject({ ok: true });
    const after = h.makeService({ keys: { current: NEW_KEY } });
    expect(await after.readPublicLink({ token: created.value.token, now: hours(2) })).toMatchObject({ ok: true });
  });

  it("opposition puis reinvitation APRES le retrait de l'ancienne cle : l'adresse reste refusee (cle d'opposition dediee, jamais tournee)", async () => {
    const e = await h.event();
    const inv = await inviteOk("EVENEMENT", e.id);
    const token = await deliver(inv.id);
    await h.externalService.optOut({ token, now: hours(1) });
    const rotated = h.makeService({ keys: { current: NEW_KEY } });
    const count = h.externalRepo.invitations.length;
    const again = await rotated.invite({ requestingUserId: h.ids.admin, targetType: "EVENEMENT", targetId: e.id, email: EMAIL, now: hours(30) });
    expect(again).toMatchObject({ ok: true });
    expect(h.externalRepo.invitations).toHaveLength(count);
    // Un alias de la meme boite est refuse aussi (empreinte canonique).
    const alias = await rotated.invite({ requestingUserId: h.ids.admin, targetType: "EVENEMENT", targetId: e.id, email: "marie+promo@example.test", now: hours(31) });
    expect(alias).toMatchObject({ ok: true });
    expect(h.externalRepo.invitations).toHaveLength(count);
  });

  it("un alias consomme le plafond de la meme personne (a+1@, a+2@, A.B@gmail.com)", async () => {
    const events = await Promise.all([1, 2, 3, 4].map((i) => h.event({ titre: `E${i}` })));
    const aliases = ["a+1@example.test", "a+2@example.test", "A+3@example.test", "a+4@example.test"];
    const results = await Promise.all(aliases.map((email, i) => inviteOk("EVENEMENT", (events[i] as { id: string }).id, email)));
    expect(results).toHaveLength(4);
    // 3 par jour pour la meme boite : la 4e est silencieusement ignoree.
    expect(h.externalRepo.invitations).toHaveLength(3);
    await inviteOk("EVENEMENT", (events[0] as { id: string }).id, "x.y@gmail.com", h.ids.admin, hours(30));
    await inviteOk("EVENEMENT", (events[1] as { id: string }).id, "xy@googlemail.com", h.ids.admin, hours(30));
    await inviteOk("EVENEMENT", (events[2] as { id: string }).id, "X.Y+z@gmail.com", h.ids.admin, hours(30));
    await inviteOk("EVENEMENT", (events[3] as { id: string }).id, "x.y@gmail.com", h.ids.admin, hours(30));
    expect(h.externalRepo.invitations.filter((i) => i.emailCanonHash === h.externalRepo.invitations[3]?.emailCanonHash)).toHaveLength(3);
  });
});

describe("SEC-E : l'invitation n'est pas un relais de spam", () => {
  it("compte ou groupe trop recents : refus TOO_NEW ; anciens : accepte", async () => {
    const e = await h.event();
    const admin = h.authRepo.users.find((u) => u.id === h.ids.admin);
    if (admin) admin.createdAt = new Date(T0.getTime() - 3_600_000);
    expect(await h.externalService.invite({ requestingUserId: h.ids.admin, targetType: "EVENEMENT", targetId: e.id, email: EMAIL, now: T0 })).toMatchObject({ ok: false, error: "TOO_NEW" });
    if (admin) admin.createdAt = new Date(0);
    const group = h.groupRepo.groups.find((g) => g.id === h.groupId);
    if (group) group.createdAt = new Date(T0.getTime() - 3_600_000);
    expect(await h.externalService.invite({ requestingUserId: h.ids.admin, targetType: "EVENEMENT", targetId: e.id, email: EMAIL, now: T0 })).toMatchObject({ ok: false, error: "TOO_NEW" });
    if (group) group.createdAt = new Date(0);
    expect(await h.externalService.invite({ requestingUserId: h.ids.admin, targetType: "EVENEMENT", targetId: e.id, email: EMAIL, now: T0 })).toMatchObject({ ok: true });
  });

  it(`plafond par COMPTE et par jour (${INVITATIONS_MAX_PER_ACCOUNT_PER_DAY}), toutes cibles confondues`, async () => {
    const events = await Promise.all([1, 2].map((i) => h.event({ titre: `E${i}` })));
    for (let i = 0; i < INVITATIONS_MAX_PER_ACCOUNT_PER_DAY; i++) {
      // 20 par heure au plus : on etale sur deux heures.
      await inviteOk("EVENEMENT", (events[i % 2] as { id: string }).id, `p${i}@exemple${i % 7}.test`, h.ids.admin, hours(i < 20 ? 0 : 2));
    }
    const refused = await h.externalService.invite({ requestingUserId: h.ids.admin, targetType: "EVENEMENT", targetId: (events[0] as { id: string }).id, email: "dernier@example.test", now: hours(4) });
    expect(refused).toMatchObject({ ok: false, error: "TOO_MANY_INVITATIONS" });
    expect(refused.ok ? "" : refused.message).toContain("tous groupes confondus");
  });

  it("nom d'invite avec une URL ou un @ : refuse a la saisie", async () => {
    const e = await h.event();
    const r = await h.externalService.invite({ requestingUserId: h.ids.admin, targetType: "EVENEMENT", targetId: e.id, email: EMAIL, displayName: "Gagnez sur https://evil.test", now: T0 });
    expect(r).toMatchObject({ ok: false, error: "INVALID_INPUT" });
  });

  it("le texte sortant est neutralise : titre, lieu, groupe, noms (l'e-mail ne porte que NOS liens)", () => {
    const mail = renderInvitationEmail({
      targetType: "EVENEMENT",
      title: "Fete https://evil.test/promo",
      when: T0,
      lieu: "www.evil.test",
      groupName: "Groupe contact@evil.test",
      inviterName: "http://evil.test",
      recipientName: "Paul evil.test/x",
      anonymous: false,
      responseUrl: "https://app.test/i/TOKEN",
      optOutUrl: "https://app.test/ne-plus-ecrire/o-test",
      unsubscribeUrl: "https://api.test/public/opposition/un-clic/o-test",
      eraseUrl: "https://app.test/i/TOKEN/supprimer",
    });
    const withoutOurs = mail.text.replace("https://app.test/i/TOKEN", "").replace("https://app.test/ne-plus-ecrire/o-test", "").replace("https://app.test/i/TOKEN/supprimer", "");
    expect(withoutOurs).not.toMatch(/evil|@|https?:/i);
    expect(mail.subject).not.toMatch(/evil/i);
    expect(mail.html.replace(/https:\/\/app\.test\/[^"]+/g, "")).not.toMatch(/evil/i);
    expect(mail.headers["List-Unsubscribe"]).toBe("<https://api.test/public/opposition/un-clic/o-test>");
  });
});

describe("DROITS-1 : droits relus a la lecture", () => {
  it("l'invitant retrograde : ses invitations NON repondues sont revoquees a la lecture ; celle deja repondue reste modifiable", async () => {
    const e = await h.event();
    const answered = await h.externalService.invite({ requestingUserId: h.ids.mod, targetType: "EVENEMENT", targetId: e.id, email: "repondu@example.test", now: T0 });
    const pending = await h.externalService.invite({ requestingUserId: h.ids.mod, targetType: "EVENEMENT", targetId: e.id, email: "attente@example.test", now: T0 });
    if (!answered.ok || !pending.ok) throw new Error("invitations");
    const tokenA = await deliver(answered.value.id, "repondu@example.test");
    const tokenP = await deliver(pending.value.id, "attente@example.test");
    expect(await h.externalService.respond({ token: tokenA, now: hours(1), event: { reponse: "VIENT" } })).toMatchObject({ ok: true });
    const mod = h.groupRepo.memberships.find((m) => m.userId === h.ids.mod);
    if (mod) mod.role = "MEMBRE";
    expect(await h.externalService.readInvitation({ token: tokenP, now: hours(2) })).toMatchObject({ ok: false, error: "UNAVAILABLE" });
    expect(h.externalRepo.invitations.find((i) => i.id === pending.value.id)?.revokedAt).not.toBeNull();
    expect(await h.externalService.respond({ token: tokenA, now: hours(2), event: { reponse: "PEUT_ETRE" } })).toMatchObject({ ok: true });
  });

  it("l'invitant suspendu ou exclu : meme effet", async () => {
    const e = await h.event();
    const r = await h.externalService.invite({ requestingUserId: h.ids.mod, targetType: "EVENEMENT", targetId: e.id, email: EMAIL, now: T0 });
    if (!r.ok) throw new Error("invitation");
    const token = await deliver(r.value.id);
    const mod = h.groupRepo.memberships.find((m) => m.userId === h.ids.mod);
    if (mod) mod.status = "SUSPENDU";
    expect(await h.externalService.readInvitation({ token, now: hours(1) })).toMatchObject({ ok: false, error: "UNAVAILABLE" });
  });

  it("un lien public dont le createur a perdu ses droits est desactive a la lecture et repond comme un lien inconnu", async () => {
    const ann = await h.announcement();
    const created = await h.externalService.createLink({ requestingUserId: h.ids.mod, targetType: "ANNONCE", targetId: ann.id, now: T0 });
    if (!created.ok) throw new Error(created.message);
    expect(await h.externalService.readPublicLink({ token: created.value.token, now: hours(1) })).toMatchObject({ ok: true });
    const mod = h.groupRepo.memberships.find((m) => m.userId === h.ids.mod);
    if (mod) mod.role = "MEMBRE";
    expect(await h.externalService.readPublicLink({ token: created.value.token, now: hours(2) })).toMatchObject({ ok: false, error: "UNAVAILABLE" });
    expect(h.externalRepo.links.find((l) => l.id === created.value.link.id)?.disabledAt).not.toBeNull();
    expect(await h.externalService.readPublicLink({ token: created.value.token, now: hours(3) })).toMatchObject({ ok: false, error: "UNAVAILABLE" });
  });

  it("un simple ORGANISATEUR d'evenement peut inviter mais pas creer de lien public (administrateurs et moderateurs seulement)", async () => {
    const e = await h.event();
    const stored = h.eventRepo.events.find((x) => x.id === e.id);
    if (stored) stored.organizerUserId = h.ids.member;
    expect(await h.externalService.createLink({ requestingUserId: h.ids.member, targetType: "EVENEMENT", targetId: e.id, now: T0 })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await h.externalService.listLinks({ requestingUserId: h.ids.member, targetType: "EVENEMENT", targetId: e.id, now: T0 })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await h.externalService.invite({ requestingUserId: h.ids.member, targetType: "EVENEMENT", targetId: e.id, email: EMAIL, now: T0 })).toMatchObject({ ok: true });
    expect(await h.externalService.createLink({ requestingUserId: h.ids.mod, targetType: "EVENEMENT", targetId: e.id, now: T0 })).toMatchObject({ ok: true });
  });

  it(`demandes d'adhesion par lien public : au plus ${JOIN_REQUESTS_MAX_PER_GROUP_PER_HOUR} par groupe et par heure`, async () => {
    const ann = await h.announcement();
    const created = await h.externalService.createLink({ requestingUserId: h.ids.admin, targetType: "ANNONCE", targetId: ann.id, now: T0 });
    if (!created.ok) throw new Error(created.message);
    let last: Awaited<ReturnType<typeof h.externalService.joinFromPublicLink>> | null = null;
    for (let i = 0; i < JOIN_REQUESTS_MAX_PER_GROUP_PER_HOUR; i++) {
      last = await h.externalService.joinFromPublicLink({ token: created.value.token, userId: h.ids.outsider, now: hours(1) });
      expect(last).not.toMatchObject({ error: "TOO_MANY_REQUESTS" });
    }
    expect(await h.externalService.joinFromPublicLink({ token: created.value.token, userId: h.ids.outsider, now: hours(1) })).toMatchObject({ ok: false, error: "TOO_MANY_REQUESTS" });
    // L'heure suivante, la fenetre a glisse.
    expect(await h.externalService.joinFromPublicLink({ token: created.value.token, userId: h.ids.outsider, now: hours(3) })).not.toMatchObject({ error: "TOO_MANY_REQUESTS" });
    expect(last).not.toBeNull();
  });
});

describe("personnes d'une reponse exterieure : plafonnees (5)", () => {
  it("6 personnes refusees meme si l'evenement en autorise plus ; la page annonce le plafond", async () => {
    const e = await h.event({ personnesMax: 20 });
    const inv = await inviteOk("EVENEMENT", e.id);
    const token = await deliver(inv.id);
    expect(await h.externalService.respond({ token, now: hours(1), event: { reponse: "VIENT", personnes: 6 } })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    expect(await h.externalService.respond({ token, now: hours(1), event: { reponse: "VIENT", personnes: 5 } })).toMatchObject({ ok: true });
    const view = await h.externalService.readInvitation({ token, now: hours(2) });
    expect(view.ok && view.value.event?.personnesMax).toBe(5);
  });
});

describe("SEC-A / DATA-E : les resumes n'ont pas de plafond silencieux", () => {
  it("la liste des invitations donne la reponse de CHAQUE personne listee", async () => {
    const e = await h.event();
    const tokens: string[] = [];
    for (let i = 0; i < 12; i++) {
      const email = `p${i}@exemple${i}.test`;
      const inv = await inviteOk("EVENEMENT", e.id, email, h.ids.admin, hours(i * 0.01));
      tokens.push(await deliver(inv.id, email, hours(i * 0.01)));
    }
    for (const t of tokens) await h.externalService.respond({ token: t, now: hours(1), event: { reponse: "VIENT" } });
    const list = await h.externalService.listInvitations({ requestingUserId: h.ids.admin, targetType: "EVENEMENT", targetId: e.id, now: hours(2) });
    expect(list.ok && list.value.filter((i) => i.aRepondu)).toHaveLength(12);
  });

  it("OPTOUT_KEY reste distincte de PUBLIC_TOKEN_KEY dans le harnais (garde-fou de test)", () => {
    expect(OPTOUT_KEY).not.toBe(KEYS.current);
  });
});
