import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  INVITATIONS_MAX_ACTIVE_PER_ELEMENT,
  INVITATIONS_MAX_PER_GROUP_PER_DAY,
  INVITATIONS_MAX_PER_INVITER_PER_HOUR,
  INVITATIONS_MAX_PER_RECIPIENT_PER_DAY,
  MAIL_MAX_ATTEMPTS,
} from "../src/domain/externalAccessLifecycle";
import { hashToken } from "../src/lib/publicToken";
import { buildExternalHarness, days, hours, KEYS, T0, type ExternalHarness } from "./support/externalHarness";

let h: ExternalHarness;
beforeEach(async () => {
  h = await buildExternalHarness();
});

const EMAIL = "marie@example.test";

async function invite(targetType: "EVENEMENT" | "SONDAGE", targetId: string, email = EMAIL, who = h.ids.admin, now = T0, displayName?: string) {
  return h.externalService.invite({ requestingUserId: who, targetType, targetId, email, displayName, now });
}

async function inviteOk(targetType: "EVENEMENT" | "SONDAGE", targetId: string, email = EMAIL, who = h.ids.admin, now = T0) {
  const r = await invite(targetType, targetId, email, who, now);
  if (!r.ok) throw new Error(`${r.error} ${r.message}`);
  return r.value;
}

/** Envoie l'e-mail (comme le travailleur) et renvoie le jeton lu dans le message. */
async function deliver(invitationId: string, email = EMAIL, now = T0) {
  const result = await h.externalService.deliverInvitationMail({ invitationId, now });
  expect(result.delivered).toBe(true);
  return h.mailSender.tokenFor(email);
}

describe("invitation : creation et droits", () => {
  it("cree l'invitation, planifie l'envoi et l'effacement, journalise sans adresse ni jeton", async () => {
    const e = await h.event();
    const inv = await inviteOk("EVENEMENT", e.id);
    expect(inv).toMatchObject({ statut: "ACTIVE", mail: "EN_ATTENTE", email: EMAIL, aRepondu: false });
    expect(h.scheduler.mails).toEqual([inv.id]);
    expect(h.scheduler.erasures[0]?.invitationId).toBe(inv.id);
    // Fin de l'evenement + 30 jours.
    expect(h.scheduler.erasures[0]?.at.getTime()).toBe(new Date(days(20).getTime() + 3 * 3_600_000 + 30 * 86_400_000).getTime());
    const journal = JSON.stringify(await h.moderationRepo.listJournalForGroup(h.groupId));
    expect(journal).toContain("INVITATION_EXTERIEURE_ENVOYEE");
    expect(journal).not.toContain("marie");
    expect(journal).not.toContain("example.test");
  });

  it("le jeton n'est jamais stocke en clair : empreinte, adresse et jeton chiffres", async () => {
    const e = await h.event();
    const inv = await inviteOk("EVENEMENT", e.id);
    const token = h.tokens[0] as string;
    const row = h.externalRepo.invitations[0];
    expect(row?.tokenHash).toBe(hashToken(token, KEYS.current));
    const dump = JSON.stringify(h.externalRepo.invitations);
    expect(dump).not.toContain(token);
    expect(dump).not.toContain("marie");
    expect(row?.tokenEnc).not.toBeNull();
    // Apres l'envoi, meme le jeton chiffre disparait.
    await deliver(inv.id);
    expect(h.externalRepo.invitations[0]?.tokenEnc).toBeNull();
  });

  it("administrateur, moderateur et ORGANISATEUR d'un evenement invitent ; un membre simple jamais ; sondage : administrateur ou moderateur", async () => {
    const orga = await h.event();
    // L'organisateur d'un evenement propose par un membre puis valide reste ce membre.
    const stored = h.eventRepo.events.find((x) => x.id === orga.id);
    if (stored) stored.organizerUserId = h.ids.member;
    expect(await invite("EVENEMENT", orga.id, "a@example.test", h.ids.member)).toMatchObject({ ok: true });
    expect(await invite("EVENEMENT", orga.id, "b@example.test", h.ids.mod)).toMatchObject({ ok: true });
    const other = await h.event();
    expect(await invite("EVENEMENT", other.id, "c@example.test", h.ids.member)).toMatchObject({ ok: false, error: "FORBIDDEN" });
    const p = await h.poll();
    expect(await invite("SONDAGE", p.poll.id, "d@example.test", h.ids.member)).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await invite("SONDAGE", p.poll.id, "d@example.test", h.ids.mod)).toMatchObject({ ok: true });
    for (const who of [h.ids.outsider, h.ids.pending]) {
      expect(await invite("EVENEMENT", other.id, "e@example.test", who)).toMatchObject({ ok: false, error: "NOT_FOUND" });
    }
  });

  it("un administrateur suspendu est refuse", async () => {
    const e = await h.event();
    await h.moderationRepo.createSanction({ groupId: h.groupId, userId: h.ids.mod, niveau: "SUSPENSION", motif: "t", dureeJours: 7, sujetId: null, expireAt: days(7) } as never);
    expect(await invite("EVENEMENT", e.id, EMAIL, h.ids.mod)).toMatchObject({ ok: false, error: "NOT_FOUND" });
  });

  it("refuse une adresse invalide, un nom dangereux, un evenement termine, un sondage termine, un projet clos", async () => {
    const e = await h.event();
    for (const bad of ["", "pas-une-adresse", "a@example.test\nBcc: x@y.test", "x".repeat(300) + "@example.test"]) {
      expect(await invite("EVENEMENT", e.id, bad), bad).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    }
    expect(await invite("EVENEMENT", e.id, EMAIL, h.ids.admin, T0, "Nom‮Inverse")).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    expect(await invite("EVENEMENT", e.id, EMAIL, h.ids.admin, days(25))).toMatchObject({ ok: false, error: "ELEMENT_ENDED" });
    const p = await h.poll();
    expect(await invite("SONDAGE", p.poll.id, EMAIL, h.ids.admin, days(5))).toMatchObject({ ok: false, error: "ELEMENT_ENDED" });
    const project = await h.projectRepo.createProject({ groupId: h.groupId, name: "P", createdByUserId: h.ids.admin });
    const inProject = await h.poll({ projectId: project.id });
    await h.projectRepo.closeProjectIfOpen(project.id, h.ids.admin, T0);
    expect(await invite("SONDAGE", inProject.poll.id, EMAIL)).toMatchObject({ ok: false, error: "PROJECT_CLOSED" });
  });

  it("n'invite pas pour une annonce, ni pour un evenement sans inscription", async () => {
    const a = await h.announcement();
    expect(await h.externalService.invite({ requestingUserId: h.ids.admin, targetType: "EVENEMENT", targetId: a.id, email: EMAIL, now: T0 })).toMatchObject({ ok: false, error: "NOT_FOUND" });
    const closed = await h.event({ inscriptionActive: false });
    expect(await invite("EVENEMENT", closed.id)).toMatchObject({ ok: false, error: "ELEMENT_ENDED" });
  });
});

describe("une invitation par adresse et par element (la nouvelle remplace l'ancienne)", () => {
  it("l'ancien jeton repond comme un jeton inconnu, le nouveau fonctionne, la reponse deja donnee est conservee", async () => {
    const e = await h.event();
    const first = await inviteOk("EVENEMENT", e.id);
    const oldToken = await deliver(first.id);
    expect(await h.externalService.respond({ token: oldToken, now: hours(1), event: { reponse: "VIENT", personnes: 2 } })).toMatchObject({ ok: true });
    const second = await inviteOk("EVENEMENT", e.id, "  MARIE@Example.test ", h.ids.mod, hours(2));
    expect(second.id).not.toBe(first.id);
    const unknown = await h.externalService.readInvitation({ token: "C".repeat(43), now: hours(3) });
    expect(await h.externalService.readInvitation({ token: oldToken, now: hours(3) })).toEqual(unknown);
    const newToken = await deliver(second.id, EMAIL, hours(2));
    expect(newToken).not.toBe(oldToken);
    expect(await h.externalService.readInvitation({ token: newToken, now: hours(3) })).toMatchObject({ ok: true, value: { event: { reponse: { reponse: "VIENT", personnes: 2 } } } });
    const list = await h.externalService.listInvitations({ requestingUserId: h.ids.admin, targetType: "EVENEMENT", targetId: e.id, now: hours(3) });
    expect(list.ok && list.value).toHaveLength(1);
    // L'ancienne invitation ne garde ni adresse ni jeton.
    expect(h.externalRepo.invitations.find((i) => i.id === first.id)).toMatchObject({ emailEnc: null, tokenEnc: null });
  });

  it("deux adresses distinctes coexistent ; la meme adresse sur un autre element aussi", async () => {
    const e1 = await h.event();
    const e2 = await h.event({ titre: "Autre" });
    await inviteOk("EVENEMENT", e1.id);
    await inviteOk("EVENEMENT", e1.id, "paul@example.test");
    await inviteOk("EVENEMENT", e2.id);
    expect(h.externalRepo.invitations.filter((i) => i.supersededAt === null)).toHaveLength(3);
  });

  it("invitations simultanees a la meme adresse : une seule reste active", async () => {
    const e = await h.event();
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => invite("EVENEMENT", e.id, EMAIL, h.ids.admin, hours(i))));
    expect(results.every((r) => r.ok || r.error === "REFUSED")).toBe(true);
    expect(h.externalRepo.invitations.filter((i) => i.supersededAt === null && i.revokedAt === null)).toHaveLength(1);
  });

  it("revoquer rend le jeton inutilisable et efface l'adresse ; renvoyer remplace par un nouveau jeton", async () => {
    const e = await h.event();
    const inv = await inviteOk("EVENEMENT", e.id);
    const token = await deliver(inv.id);
    expect(await h.externalService.revokeInvitation({ requestingUserId: h.ids.member, invitationId: inv.id, now: hours(1) })).toMatchObject({ ok: false, error: "FORBIDDEN" });
    expect(await h.externalService.resendInvitation({ requestingUserId: h.ids.admin, invitationId: inv.id, now: hours(1) })).toMatchObject({ ok: true });
    expect(await h.externalService.readInvitation({ token, now: hours(2) })).toMatchObject({ ok: false, error: "UNAVAILABLE" });
    const live = h.externalRepo.invitations.find((i) => i.supersededAt === null);
    expect(live).toBeDefined();
    expect(await h.externalService.revokeInvitation({ requestingUserId: h.ids.admin, invitationId: live?.id ?? "", now: hours(2) })).toMatchObject({ ok: true, value: { statut: "REVOQUEE", email: null } });
    expect(await h.externalService.revokeInvitation({ requestingUserId: h.ids.admin, invitationId: live?.id ?? "", now: hours(3) })).toMatchObject({ ok: false, error: "ALREADY_REVOKED" });
    expect(await h.externalService.resendInvitation({ requestingUserId: h.ids.admin, invitationId: live?.id ?? "", now: hours(3) })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    const journal = await h.moderationRepo.listJournalForGroup(h.groupId);
    expect(journal.some((j) => j.type === "INVITATION_EXTERIEURE_REVOQUEE")).toBe(true);
  });
});

describe("plafonds et opposition", () => {
  it(`${INVITATIONS_MAX_ACTIVE_PER_ELEMENT} invitations actives par element au plus`, async () => {
    const e = await h.event();
    for (let i = 0; i < INVITATIONS_MAX_ACTIVE_PER_ELEMENT; i++) {
      // Reparti sur plusieurs invitants et jours : seul le plafond par element doit jouer ici.
      const day = Math.floor(i / 15);
      const who = [h.ids.admin, h.ids.mod][i % 2] as string;
      await h.externalRepo.createInvitation(
        {
          groupId: h.groupId,
          targetType: "EVENEMENT",
          targetId: e.id,
          emailHash: `aaaaaaaa.${String(i).padStart(64, "0")}`,
          emailHashAlternatives: [`aaaaaaaa.${String(i).padStart(64, "0")}`],
          emailEnc: "x",
          emailCanonHash: `cccccccc.${String(i).padStart(64, "0")}`,
          emailDomainHash: `dddddddd.${String(i).padStart(64, "0")}`,
          displayName: null,
          tokenHash: `bbbbbbbb.${String(i).padStart(64, "0")}`,
          tokenEnc: "y",
          invitedByUserId: who,
          expiresAt: days(20),
          now: days(-day),
        },
        { elementMax: 1000, inviterMax: 1000, inviterSince: days(-30), inviterDayMax: 1000, inviterDaySince: days(-30), groupMax: 1000, groupSince: days(-30), recipientMax: 1000, recipientSince: days(-30), domainMax: 1000, domainSince: days(-30) },
      );
    }
    expect(await invite("EVENEMENT", e.id, "plein@example.test")).toMatchObject({ ok: false, error: "TOO_MANY_INVITATIONS" });
    // Remplacer une invitation existante reste possible.
    expect(h.externalRepo.invitations.filter((i) => i.supersededAt === null)).toHaveLength(INVITATIONS_MAX_ACTIVE_PER_ELEMENT);
  });

  it(`plafond par invitant et par heure (${INVITATIONS_MAX_PER_INVITER_PER_HOUR}), glissant`, async () => {
    const events = await Promise.all(Array.from({ length: 3 }, (_, i) => h.event({ titre: `E${i}` })));
    for (let i = 0; i < INVITATIONS_MAX_PER_INVITER_PER_HOUR; i++) await inviteOk("EVENEMENT", (events[i % 3] as { id: string }).id, `p${i}@example.test`);
    expect(await invite("EVENEMENT", (events[0] as { id: string }).id, "trop@example.test")).toMatchObject({ ok: false, error: "TOO_MANY_INVITATIONS" });
    // Un autre invitant n'est pas bloque ; une heure plus tard non plus.
    expect(await invite("EVENEMENT", (events[0] as { id: string }).id, "autre@example.test", h.ids.mod)).toMatchObject({ ok: true });
    expect(await invite("EVENEMENT", (events[0] as { id: string }).id, "plus-tard@example.test", h.ids.admin, hours(1.01))).toMatchObject({ ok: true });
  });

  it(`plafond par groupe et par jour (${INVITATIONS_MAX_PER_GROUP_PER_DAY})`, async () => {
    const events = await Promise.all(Array.from({ length: 3 }, (_, i) => h.event({ titre: `E${i}` })));
    // 100 invitations deja envoyees dans la journee par d'autres invitants (repartis sur trois evenements : plafond d'element non atteint).
    for (let i = 0; i < INVITATIONS_MAX_PER_GROUP_PER_DAY; i++) {
      const hash = `aaaaaaaa.${String(i).padStart(64, '0')}`;
      const r = await h.externalRepo.createInvitation(
        { groupId: h.groupId, targetType: 'EVENEMENT', targetId: (events[i % 3] as { id: string }).id, emailHash: hash, emailHashAlternatives: [hash], emailEnc: 'x', emailCanonHash: `cccccccc.${String(i).padStart(64, '0')}`, emailDomainHash: `dddddddd.${String(i).padStart(64, '0')}`, displayName: null, tokenHash: `bbbbbbbb.${String(i).padStart(64, '0')}`, tokenEnc: 'y', invitedByUserId: `invitant-${i}`, expiresAt: days(20), now: hours(-1) },
        { elementMax: 1000, inviterMax: 1000, inviterSince: days(-1), inviterDayMax: 1000, inviterDaySince: days(-1), groupMax: 1000, groupSince: days(-1), recipientMax: 1000, recipientSince: days(-1), domainMax: 1000, domainSince: days(-1) },
      );
      expect('exceeded' in r).toBe(false);
    }
    const refused = await invite('EVENEMENT', (events[0] as { id: string }).id, 'dernier@example.test');
    expect(refused).toMatchObject({ ok: false, error: 'TOO_MANY_INVITATIONS' });
    expect(refused.ok ? '' : refused.message).toContain('groupe');
    // Le lendemain, la fenetre glissante a avance : l'envoi repasse.
    expect(await invite('EVENEMENT', (events[0] as { id: string }).id, 'dernier@example.test', h.ids.admin, hours(25))).toMatchObject({ ok: true });
  });

  it(`${INVITATIONS_MAX_PER_RECIPIENT_PER_DAY} invitations par jour et par adresse, message identique a celui de l'opposition`, async () => {
    const events = await Promise.all(Array.from({ length: INVITATIONS_MAX_PER_RECIPIENT_PER_DAY + 1 }, (_, i) => h.event({ titre: `E${i}` })));
    for (let i = 0; i < INVITATIONS_MAX_PER_RECIPIENT_PER_DAY; i++) await inviteOk("EVENEMENT", (events[i] as { id: string }).id);
    const before = h.externalRepo.invitations.length;
    const capped = await invite("EVENEMENT", (events[INVITATIONS_MAX_PER_RECIPIENT_PER_DAY] as { id: string }).id);
    // SEC-C (e) : le plafond par adresse ressemble a un SUCCES (l'organisateur ne peut pas sonder les invitations des autres groupes),
    // mais rien n'est cree ni envoye.
    expect(capped).toMatchObject({ ok: true, value: { statut: "ACTIVE", mail: "EN_ATTENTE" } });
    expect(h.externalRepo.invitations).toHaveLength(before);
    expect(h.scheduler.mails).toHaveLength(before);
    // Opposition : la MEME apparence (forme identique, rien de cree).
    const e2 = await h.event({ titre: "Autre" });
    const token = h.tokens[0] as string;
    await h.externalService.optOut({ token, now: hours(1) });
    const count = h.externalRepo.invitations.length;
    const optedOut = await invite("EVENEMENT", e2.id, EMAIL, h.ids.admin, hours(30));
    expect(optedOut).toMatchObject({ ok: true });
    expect(h.externalRepo.invitations).toHaveLength(count);
    const shape = (r: typeof capped) => (r.ok ? Object.keys(r.value).sort() : []);
    expect(shape(optedOut)).toEqual(shape(capped));
    expect(optedOut.ok && optedOut.value.mail).toBe(capped.ok && capped.value.mail);
    expect(optedOut.ok && optedOut.value.statut).toBe(capped.ok && capped.value.statut);
  });

  it("opposition : effet immediat sur toutes les invitations vers l'adresse, aucun e-mail ne part, la page ne revele rien d'autre", async () => {
    const e1 = await h.event();
    const e2 = await h.event({ titre: "Autre" });
    const a = await inviteOk("EVENEMENT", e1.id);
    const b = await inviteOk("EVENEMENT", e2.id);
    const token = await deliver(a.id);
    expect(await h.externalService.optOut({ token, now: hours(1) })).toEqual({ done: true });
    expect(await h.externalService.deliverInvitationMail({ invitationId: b.id, now: hours(1) })).toEqual({ delivered: false });
    expect(h.mailSender.sent).toHaveLength(1);
    // Rejouer l'opposition ne casse rien : meme reponse (jamais d'oracle).
    expect(await h.externalService.optOut({ token, now: hours(2) })).toEqual({ done: true });
    expect(JSON.stringify(h.externalRepo.invitations)).not.toContain("marie");
  });

  it("l'opposition ne stocke que l'empreinte cleee de l'adresse", async () => {
    const e = await h.event();
    const a = await inviteOk("EVENEMENT", e.id);
    const token = await deliver(a.id);
    await h.externalService.optOut({ token, now: hours(1) });
    expect([...h.externalRepo.optOuts]).toHaveLength(1);
    expect([...h.externalRepo.optOuts][0]).toMatch(/^[0-9a-f]{8}\.[0-9a-f]{64}$/);
  });
});

describe("envoi de l'e-mail : idempotent, droits relus, echec sans annulation", () => {
  it("un seul e-mail meme si la tache est rejouee ; il dit qui invite, a quoi servent les donnees et comment les supprimer", async () => {
    const e = await h.event();
    const inv = await inviteOk("EVENEMENT", e.id);
    expect(await h.externalService.deliverInvitationMail({ invitationId: inv.id, now: T0 })).toEqual({ delivered: true });
    expect(await h.externalService.deliverInvitationMail({ invitationId: inv.id, now: T0 })).toEqual({ delivered: false });
    expect(await h.externalService.sweep({ now: hours(1) })).toMatchObject({ mails: 0 });
    expect(h.mailSender.sent).toHaveLength(1);
    const mail = h.mailSender.sent[0];
    expect(mail?.to).toBe(EMAIL);
    expect(mail?.subject).toContain("Repas des anciens");
    expect(mail?.text).toContain("admin");
    expect(mail?.text).toContain("Village");
    expect(mail?.text).toContain("À quoi servent vos données");
    expect(mail?.text).toContain("Supprimer mes données");
    expect(mail?.text).toContain("/ne-plus-ecrire/");
    expect(mail?.html).toContain("<a href=");
    expect(h.externalRepo.invitations[0]?.mailSentAt).not.toBeNull();
  });

  it("le titre est echappe dans le HTML et neutralise dans l'objet (aucune injection d'en-tete)", async () => {
    const e = await h.event({ titre: "Fête <img src=x onerror=alert(1)>" });
    const inv = await inviteOk("EVENEMENT", e.id);
    await deliver(inv.id);
    const mail = h.mailSender.sent[0];
    expect(mail?.html).not.toContain("<img");
    expect(mail?.html).toContain("&lt;img");
    expect(mail?.subject).not.toMatch(/[\r\n]/);
  });

  it("l'invitant qui n'est plus habilite : l'invitation est revoquee et RIEN ne part", async () => {
    const e = await h.event();
    const inv = await inviteOk("EVENEMENT", e.id, EMAIL, h.ids.mod);
    const membership = h.groupRepo.memberships.find((m) => m.userId === h.ids.mod);
    if (!membership) throw new Error("membre introuvable");
    membership.role = "MEMBRE";
    expect(await h.externalService.deliverInvitationMail({ invitationId: inv.id, now: hours(1) })).toEqual({ delivered: false });
    expect(h.mailSender.sent).toHaveLength(0);
    expect(h.externalRepo.invitations[0]).toMatchObject({ revokedAt: expect.any(Date), emailEnc: null, tokenEnc: null });
  });

  it("un echec d'envoi n'annule pas l'invitation : reprise, puis etat « a renvoyer » apres les tentatives, jeton chiffre efface", async () => {
    const e = await h.event();
    const inv = await inviteOk("EVENEMENT", e.id);
    h.mailSender.failTimes = 2;
    await expect(h.externalService.deliverInvitationMail({ invitationId: inv.id, now: hours(0.1) })).rejects.toThrow("MAIL_SEND_FAILED");
    expect(h.externalRepo.invitations[0]).toMatchObject({ mailAttempts: 1, mailClaimedAt: null, revokedAt: null });
    await expect(h.externalService.deliverInvitationMail({ invitationId: inv.id, now: hours(0.2) })).rejects.toThrow();
    expect(await h.externalService.deliverInvitationMail({ invitationId: inv.id, now: hours(0.3) })).toEqual({ delivered: true });

    const e2 = await h.event({ titre: "Autre" });
    const inv2 = await inviteOk("EVENEMENT", e2.id, "paul@example.test");
    h.mailSender.failTimes = 100;
    for (let i = 0; i < MAIL_MAX_ATTEMPTS; i++) await expect(h.externalService.deliverInvitationMail({ invitationId: inv2.id, now: hours(1 + i) })).rejects.toThrow();
    const list = await h.externalService.listInvitations({ requestingUserId: h.ids.admin, targetType: "EVENEMENT", targetId: e2.id, now: hours(10) });
    expect(list.ok && list.value[0]).toMatchObject({ mail: "A_RENVOYER", statut: "ACTIVE" });
    expect(h.externalRepo.invitations.find((i) => i.id === inv2.id)?.tokenEnc).toBeNull();
    h.mailSender.failTimes = 0;
    const resent = await h.externalService.resendInvitation({ requestingUserId: h.ids.admin, invitationId: inv2.id, now: hours(10) });
    expect(resent.ok).toBe(true);
    expect(await h.externalService.sweep({ now: hours(11) })).toMatchObject({ mails: 1 });
  });

  it("SEC-D : une erreur de transport qui contient l'adresse est remplacee par une erreur NEUTRE (code seul), jamais journalisee", async () => {
    const e = await h.event();
    const address = "rejet-secret@example.test";
    const inv = await inviteOk("EVENEMENT", e.id, address);
    h.mailSender.failWith = new Error("Can't send mail - all recipients were rejected: 550 5.1.1 <{to}>: Recipient address rejected");
    const logs: string[] = [];
    const spies = [vi.spyOn(console, "error"), vi.spyOn(console, "warn"), vi.spyOn(console, "log")].map((s) => s.mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(" "))));
    try {
      const failure = await h.externalService.deliverInvitationMail({ invitationId: inv.id, now: hours(0.1) }).then(() => null, (err: unknown) => err);
      expect(failure).toBeInstanceOf(Error);
      const error = failure as Error;
      // Ce que pg-boss stocke (message, pile, proprietes enumerables) ne contient pas l'adresse.
      const stored = JSON.stringify({ message: error.message, stack: error.stack, props: Object.entries(error) });
      expect(stored).not.toContain("rejet-secret");
      expect(error.message).toBe("MAIL_SEND_FAILED:550");
      expect(await h.externalService.sweep({ now: hours(1) })).toMatchObject({ mails: 0 });
    } finally {
      for (const s of spies) s.mockRestore();
    }
    expect(logs.join(" | ")).not.toContain("rejet-secret");
  });

  it("une revendication jamais terminee (crash) est reprise apres le delai, sans doublon", async () => {
    const e = await h.event();
    const inv = await inviteOk("EVENEMENT", e.id);
    const claimed = await h.externalRepo.claimMail(inv.id, T0, 600_000);
    expect(claimed).not.toBeNull();
    expect(await h.externalService.deliverInvitationMail({ invitationId: inv.id, now: hours(0.05) })).toEqual({ delivered: false });
    expect(await h.externalService.sweep({ now: hours(0.5) })).toMatchObject({ mails: 1 });
    expect(await h.externalService.sweep({ now: hours(1) })).toMatchObject({ mails: 0 });
    expect(h.mailSender.sent).toHaveLength(1);
  });

  it("l'echec de planification (file hors service) n'annule pas l'invitation : le balayage l'envoie", async () => {
    const e = await h.event();
    h.scheduler.fail = true;
    const inv = await inviteOk("EVENEMENT", e.id);
    expect(inv.statut).toBe("ACTIVE");
    expect(await h.externalService.sweep({ now: hours(0.1) })).toMatchObject({ mails: 1 });
  });
});
