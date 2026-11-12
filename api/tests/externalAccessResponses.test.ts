import { beforeEach, describe, expect, it, vi } from "vitest";
import { ERASE_DELAY_MS } from "../src/domain/externalAccessLifecycle";
import { buildExternalHarness, days, hours, T0, type ExternalHarness } from "./support/externalHarness";

let h: ExternalHarness;
beforeEach(async () => {
  h = await buildExternalHarness();
});

const EMAIL = "marie@example.test";

async function invited(targetType: "EVENEMENT" | "SONDAGE", targetId: string, email = EMAIL, now = T0) {
  const r = await h.externalService.invite({ requestingUserId: h.ids.admin, targetType, targetId, email, displayName: "Marie", now });
  if (!r.ok) throw new Error(`${r.error} ${r.message}`);
  await h.externalService.deliverInvitationMail({ invitationId: r.value.id, now });
  return { invitation: r.value, token: h.mailSender.tokenFor(email) };
}

describe("page d'invitation : ce que la personne voit", () => {
  it("evenement : l'evenement, son invitant, son nom, sa reponse ; rien d'autre du groupe", async () => {
    const e = await h.event();
    const { token } = await invited("EVENEMENT", e.id);
    const r = await h.externalService.readInvitation({ token, now: hours(1) });
    expect(r).toMatchObject({
      ok: true,
      value: { kind: "EVENEMENT", groupName: "Village", inviterName: "admin", recipientName: "Marie", event: { titre: "Repas des anciens", statut: "A_VENIR", canRespond: true, personnesMax: 5, reponse: null }, poll: null },
    });
    const json = JSON.stringify(r);
    for (const forbidden of ["member@", "participants", "places", "userId"]) expect(json).not.toContain(forbidden);
  });

  it("sondage : la question et les options, jamais les resultats", async () => {
    const p = await h.poll();
    const { token } = await invited("SONDAGE", p.poll.id);
    const r = await h.externalService.readInvitation({ token, now: hours(1) });
    expect(r).toMatchObject({ ok: true, value: { kind: "SONDAGE", poll: { question: "Quel thème pour la fête ?", anonyme: false, canRespond: true, aRepondu: false } } });
    expect(r.ok && r.value.poll?.options.map((o) => o.label)).toEqual(["Années 80", "Médiéval", "Western"]);
  });

  it("la page reste lisible apres le debut de l'evenement mais on ne peut plus repondre ; apres la fin, jeton neutre", async () => {
    const e = await h.event();
    const { token } = await invited("EVENEMENT", e.id);
    const started = await h.externalService.readInvitation({ token, now: new Date(days(20).getTime() + 60_000) });
    expect(started).toMatchObject({ ok: true, value: { event: { canRespond: false, statut: "EN_COURS" } } });
    expect(await h.externalService.respond({ token, now: new Date(days(20).getTime() + 60_000), event: { reponse: "VIENT" } })).toMatchObject({ ok: false, error: "RESPONSES_CLOSED" });
    const unknown = await h.externalService.readInvitation({ token: "D".repeat(43), now: days(21) });
    expect(await h.externalService.readInvitation({ token, now: days(21) })).toEqual(unknown);
  });
});

describe("reponse a un evenement", () => {
  it("Je viens + personnes, modifiable avec le meme lien (derniere reponse gagne) jusqu'au debut", async () => {
    const e = await h.event();
    const { token, invitation } = await invited("EVENEMENT", e.id);
    expect(await h.externalService.respond({ token, now: hours(1), event: { reponse: "VIENT", personnes: 3 } })).toMatchObject({ ok: true, value: { event: { reponse: { reponse: "VIENT", personnes: 3 } } } });
    expect(await h.externalService.respond({ token, now: hours(2), event: { reponse: "PEUT_ETRE", personnes: 2 } })).toMatchObject({ ok: true, value: { event: { reponse: { reponse: "PEUT_ETRE", personnes: 2 } } } });
    expect(await h.externalService.respond({ token, now: hours(3), event: { reponse: "NE_VIENT_PAS", personnes: 4 } })).toMatchObject({ ok: true, value: { event: { reponse: { reponse: "NE_VIENT_PAS", personnes: 1 } } } });
    expect(h.externalRepo.eventResponses).toHaveLength(1);
    // Rejeu identique : idempotent.
    await h.externalService.respond({ token, now: hours(3), event: { reponse: "NE_VIENT_PAS" } });
    expect(h.externalRepo.eventResponses).toHaveLength(1);
    // L'organisateur voit la reponse et la mention « invite exterieur » (la liste ne contient que des invites).
    const list = await h.externalService.listInvitations({ requestingUserId: h.ids.admin, targetType: "EVENEMENT", targetId: e.id, now: hours(4) });
    expect(list.ok && list.value[0]).toMatchObject({ id: invitation.id, aRepondu: true, reponse: { reponse: "NE_VIENT_PAS", personnes: 1 }, displayName: "Marie" });
  });

  it("refuse une reponse inconnue, un nombre de personnes hors bornes, et ne depasse pas le plafond de l'evenement", async () => {
    const e = await h.event({ personnesMax: 3 });
    const { token } = await invited("EVENEMENT", e.id);
    for (const bad of [0, 4, -1, 2.5, 21, Number.NaN]) {
      expect(await h.externalService.respond({ token, now: hours(1), event: { reponse: "VIENT", personnes: bad } }), String(bad)).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    }
    expect(await h.externalService.respond({ token, now: hours(1), event: { reponse: "EN_ATTENTE" as never } })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    expect(await h.externalService.respond({ token, now: hours(1) })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    expect(h.externalRepo.eventResponses).toHaveLength(0);
  });

  it("une reponse d'invite n'occupe aucune place ni ne change les totaux des membres", async () => {
    const e = await h.event({ placesMax: 2, personnesMax: 2 });
    const { token } = await invited("EVENEMENT", e.id);
    await h.externalService.respond({ token, now: hours(1), event: { reponse: "VIENT", personnes: 2 } });
    const detail = await h.service.get({ eventId: e.id, requestingUserId: h.ids.member, now: hours(2) });
    expect(detail.ok && detail.value.totals).toMatchObject({ vient: 0 });
    expect(await h.service.respond({ eventId: e.id, requestingUserId: h.ids.member, reponse: "VIENT", personnes: 2, now: hours(2) })).toMatchObject({ ok: true });
  });

  it("jeton d'un autre evenement ou inconnu : neutre, rien n'est ecrit", async () => {
    const e = await h.event();
    await invited("EVENEMENT", e.id);
    expect(await h.externalService.respond({ token: "E".repeat(43), now: hours(1), event: { reponse: "VIENT" } })).toMatchObject({ ok: false, error: "UNAVAILABLE" });
    expect(await h.externalService.respond({ token: "", now: hours(1), event: { reponse: "VIENT" } })).toMatchObject({ ok: false, error: "UNAVAILABLE" });
    expect(h.externalRepo.eventResponses).toHaveLength(0);
  });

  it("projet clos : la lecture reste possible, la reponse est refusee", async () => {
    const project = await h.projectRepo.createProject({ groupId: h.groupId, name: "P", createdByUserId: h.ids.admin });
    const e = await h.event({ projectId: project.id });
    const { token } = await invited("EVENEMENT", e.id);
    await h.projectRepo.closeProjectIfOpen(project.id, h.ids.admin, hours(1));
    expect(await h.externalService.readInvitation({ token, now: hours(2) })).toMatchObject({ ok: true, value: { event: { canRespond: false } } });
    expect(await h.externalService.respond({ token, now: hours(2), event: { reponse: "VIENT" } })).toMatchObject({ ok: false, error: "PROJECT_CLOSED" });
  });
});

describe("reponse a un sondage NOMINATIF", () => {
  it("une reponse par invitation, remplacee a chaque envoi ; l'organisateur voit les choix", async () => {
    const p = await h.poll({ multiple: true });
    const options = await h.pollRepo.listOptions(p.poll.id);
    const [a, b] = options;
    const { token } = await invited("SONDAGE", p.poll.id);
    expect(await h.externalService.respond({ token, now: hours(1), poll: [{ optionId: a?.id ?? "" }] })).toMatchObject({ ok: true, value: { poll: { aRepondu: true } } });
    expect(await h.externalService.respond({ token, now: hours(2), poll: [{ optionId: a?.id ?? "" }, { optionId: b?.id ?? "" }] })).toMatchObject({ ok: true });
    expect(h.externalRepo.answers).toHaveLength(2);
    expect(h.externalRepo.participations).toHaveLength(1);
    const list = await h.externalService.listInvitations({ requestingUserId: h.ids.admin, targetType: "SONDAGE", targetId: p.poll.id, now: hours(3) });
    expect(list.ok && list.value[0]?.choix).toHaveLength(2);
  });

  it("valide la reponse comme pour un membre : option inconnue, plusieurs choix refuses, aucune ligne vide", async () => {
    const p = await h.poll();
    const [a, b] = await h.pollRepo.listOptions(p.poll.id);
    const { token } = await invited("SONDAGE", p.poll.id);
    expect(await h.externalService.respond({ token, now: hours(1), poll: [{ optionId: "inconnue" }] })).toMatchObject({ ok: false, error: "OPTION_NOT_FOUND" });
    expect(await h.externalService.respond({ token, now: hours(1), poll: [{ optionId: a?.id ?? "" }, { optionId: b?.id ?? "" }] })).toMatchObject({ ok: false, error: "MULTIPLE_NOT_ALLOWED" });
    expect(await h.externalService.respond({ token, now: hours(1), poll: [] })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    expect(h.externalRepo.answers).toHaveLength(0);
  });

  it("sondage de dates : Oui / Si besoin / Non pour chaque date", async () => {
    const p = await h.poll({ format: "DATES", options: undefined, dates: [{ startsAt: days(10) }, { startsAt: days(12) }] });
    const options = await h.pollRepo.listOptions(p.poll.id);
    const { token } = await invited("SONDAGE", p.poll.id);
    expect(await h.externalService.respond({ token, now: hours(1), poll: [{ optionId: options[0]?.id ?? "", valeur: "OUI" }] })).toMatchObject({ ok: false, error: "INVALID_INPUT" });
    expect(await h.externalService.respond({ token, now: hours(1), poll: options.map((o, i) => ({ optionId: o.id, valeur: i === 0 ? ("OUI" as const) : ("SI_BESOIN" as const) })) })).toMatchObject({ ok: true });
  });

  it("apres la cloture du sondage, le jeton repond comme un jeton inconnu et rien n'est ecrit", async () => {
    const p = await h.poll();
    const [a] = await h.pollRepo.listOptions(p.poll.id);
    const { token } = await invited("SONDAGE", p.poll.id);
    await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(1) });
    const unknown = await h.externalService.readInvitation({ token: "F".repeat(43), now: hours(2) });
    expect(await h.externalService.readInvitation({ token, now: hours(2) })).toEqual(unknown);
    expect(await h.externalService.respond({ token, now: hours(2), poll: [{ optionId: a?.id ?? "" }] })).toMatchObject({ ok: false, error: "UNAVAILABLE" });
    expect(h.externalRepo.answers).toHaveLength(0);
  });
});

describe("reponse a un sondage ANONYME : separation participation / bulletin", () => {
  it("le bulletin n'a aucune cle vers l'invitation ni la personne ; la participation reference la personne ; l'invitation ne porte aucun horodatage de reponse", async () => {
    const p = await h.poll({ anonyme: true });
    const [a, b] = await h.pollRepo.listOptions(p.poll.id);
    const { token, invitation } = await invited("SONDAGE", p.poll.id);
    expect(await h.externalService.respond({ token, now: hours(1), poll: [{ optionId: a?.id ?? "" }] })).toMatchObject({ ok: true });
    const row = h.externalRepo.invitations.find((i) => i.id === invitation.id);
    const ref = row?.personRef ?? "";
    expect(ref).not.toBe("");
    // Pendant le sondage : AUCUN bulletin ; le choix n'existe que chiffre dans la participation.
    expect(h.pollRepo.ballots).toHaveLength(0);
    expect(h.externalRepo.participations[0]?.envelope).toMatch(/^p1\./);
    // Aucune reponse nominative enregistree, aucune horodatage sur l'invitation.
    expect(h.externalRepo.answers).toHaveLength(0);
    expect(row?.lastRespondedAt).toBeNull();
    expect(h.externalRepo.participations).toMatchObject([{ pollId: p.poll.id, personRef: ref }]);
    // L'organisateur voit « a repondu » mais JAMAIS le contenu du bulletin d'une personne identifiee.
    const list = await h.externalService.listInvitations({ requestingUserId: h.ids.admin, targetType: "SONDAGE", targetId: p.poll.id, now: hours(2) });
    expect(list.ok && list.value[0]).toMatchObject({ aRepondu: true, choix: null, reponse: null });
    // Modification : l'enveloppe est remplacee (aucun bulletin, un seul participant).
    const before = h.externalRepo.participations[0]?.envelope;
    expect(await h.externalService.respond({ token, now: hours(3), poll: [{ optionId: b?.id ?? "" }] })).toMatchObject({ ok: true, value: { poll: { reponses: [{ optionId: b?.id }] } } });
    expect(h.pollRepo.ballots).toHaveLength(0);
    expect(h.externalRepo.participations).toHaveLength(1);
    expect(h.externalRepo.participations[0]?.envelope).not.toBe(before);
    // A la cloture : un bulletin sans reference a la personne ni a l'invitation, enveloppe videe.
    expect((await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(3) })).ok).toBe(true);
    expect(h.pollRepo.ballots).toHaveLength(1);
    const ballotDump = JSON.stringify(h.pollRepo.ballots);
    expect(ballotDump).not.toContain(ref);
    expect(ballotDump).not.toContain(invitation.id);
    expect(ballotDump).not.toContain("marie");
    expect(h.externalRepo.participations[0]?.envelope).toBeNull();
  });

  it("le bulletin est compte dans les totaux comme celui d'un membre, sans distinction", async () => {
    const p = await h.poll({ anonyme: true });
    const [a] = await h.pollRepo.listOptions(p.poll.id);
    const { token } = await invited("SONDAGE", p.poll.id);
    await h.externalService.respond({ token, now: hours(1), poll: [{ optionId: a?.id ?? "" }] });
    await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: [{ optionId: a?.id ?? "" }], now: hours(1) });
    expect(await h.pollRepo.countRespondents(p.poll.id, true)).toBe(0);
    await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(2) });
    expect(await h.pollRepo.countRespondents(p.poll.id, true)).toBe(2);
    const tally = await h.pollRepo.tally(p.poll.id, true);
    expect(tally).toEqual([{ optionId: a?.id, value: "OUI", count: 2 }]);
  });

});

describe("suppression des donnees", () => {
  it("a la demande : evenement (reponse supprimee), adresse, nom, jeton ; le lien repond ensuite comme inconnu", async () => {
    const e = await h.event();
    const { token, invitation } = await invited("EVENEMENT", e.id);
    await h.externalService.respond({ token, now: hours(1), event: { reponse: "VIENT", personnes: 2 } });
    expect(await h.externalService.eraseMyData({ token, now: hours(2) })).toEqual({ erased: true });
    expect(h.externalRepo.eventResponses).toHaveLength(0);
    const row = h.externalRepo.invitations.find((i) => i.id === invitation.id);
    expect(row).toMatchObject({ emailEnc: null, emailHash: null, displayName: null, personRef: null, tokenEnc: null });
    expect(row?.deletedAt).toEqual(hours(2));
    const unknown = await h.externalService.readInvitation({ token: "G".repeat(43), now: hours(3) });
    expect(await h.externalService.readInvitation({ token, now: hours(3) })).toEqual(unknown);
    // Rejouer : meme reponse (aucun oracle), sans effet.
    expect(await h.externalService.eraseMyData({ token, now: hours(4) })).toEqual({ erased: true });
    expect(JSON.stringify(h.externalRepo.invitations)).not.toContain("marie");
  });

  it("sondage nominatif EN COURS : la reponse disparait des totaux ; sondage anonyme en cours : le bulletin aussi", async () => {
    const nominal = await h.poll();
    const anon = await h.poll({ anonyme: true, question: "Autre ?" });
    const [a] = await h.pollRepo.listOptions(nominal.poll.id);
    const [c] = await h.pollRepo.listOptions(anon.poll.id);
    const n = await invited("SONDAGE", nominal.poll.id);
    const m = await invited("SONDAGE", anon.poll.id, "paul@example.test");
    await h.externalService.respond({ token: n.token, now: hours(1), poll: [{ optionId: a?.id ?? "" }] });
    await h.externalService.respond({ token: m.token, now: hours(1), poll: [{ optionId: c?.id ?? "" }] });
    expect(h.pollRepo.ballots).toHaveLength(0);
    expect(h.externalRepo.participations.filter((x) => x.pollId === anon.poll.id)).toHaveLength(1);
    await h.externalService.eraseMyData({ token: n.token, now: hours(2) });
    await h.externalService.eraseMyData({ token: m.token, now: hours(2) });
    expect(h.externalRepo.answers).toHaveLength(0);
    expect(h.externalRepo.participations).toHaveLength(0);
    expect(h.pollRepo.ballots).toHaveLength(0);
  });

  it("J+30 apres la fin : adresse, nom et participation effaces, reponses CONSERVEES sans lien (totaux intacts) ; rien avant", async () => {
    const p = await h.poll();
    const [a] = await h.pollRepo.listOptions(p.poll.id);
    const { token, invitation } = await invited("SONDAGE", p.poll.id);
    await h.externalService.respond({ token, now: hours(1), poll: [{ optionId: a?.id ?? "" }] });
    const end = p.poll.endsAt;
    const justBefore = new Date(end.getTime() + ERASE_DELAY_MS - 1);
    expect(await h.externalService.sweep({ now: justBefore })).toMatchObject({ erased: 0 });
    expect(h.externalRepo.invitations.find((i) => i.id === invitation.id)?.deletedAt).toBeNull();
    const at = new Date(end.getTime() + ERASE_DELAY_MS);
    expect(await h.externalService.sweep({ now: at })).toMatchObject({ erased: 1 });
    const row = h.externalRepo.invitations.find((i) => i.id === invitation.id);
    expect(row).toMatchObject({ emailEnc: null, emailHash: null, displayName: null, personRef: null });
    expect(h.externalRepo.participations).toHaveLength(0);
    // Les totaux restent (reponse detachee de toute identite).
    expect(h.externalRepo.answers).toHaveLength(1);
    expect(h.externalRepo.answers[0]?.personRef).not.toBe("");
    // Rejouee : sans effet, sans erreur.
    expect(await h.externalService.sweep({ now: new Date(at.getTime() + 1000) })).toMatchObject({ erased: 0 });
    expect(await h.externalService.eraseIfDue({ invitationId: invitation.id, now: at })).toEqual({ erased: false });
  });

  it("J+30 : la cloture anticipee d'un sondage avance l'echeance ; un evenement reporte repousse l'effacement", async () => {
    const p = await h.poll();
    const { invitation } = await invited("SONDAGE", p.poll.id);
    await h.pollService.close({ pollId: p.poll.id, requestingUserId: h.ids.admin, now: hours(2) });
    expect(await h.externalService.sweep({ now: new Date(hours(2).getTime() + ERASE_DELAY_MS) })).toMatchObject({ erased: 1 });
    expect(h.externalRepo.invitations.find((i) => i.id === invitation.id)?.deletedAt).not.toBeNull();

    const e = await h.event();
    const ev = await invited("EVENEMENT", e.id, "paul@example.test");
    const stored = h.eventRepo.events.find((x) => x.id === e.id);
    if (!stored) throw new Error("evenement introuvable");
    const originalEnd = stored.endsAt ?? stored.startsAt;
    // Reporte de 10 jours : l'echeance initiale ne declenche plus rien.
    stored.startsAt = new Date(stored.startsAt.getTime() + 10 * 86_400_000);
    stored.endsAt = new Date(originalEnd.getTime() + 10 * 86_400_000);
    expect(await h.externalService.eraseIfDue({ invitationId: ev.invitation.id, now: new Date(originalEnd.getTime() + ERASE_DELAY_MS + 1000) })).toEqual({ erased: false });
    expect(await h.externalService.eraseIfDue({ invitationId: ev.invitation.id, now: new Date(stored.endsAt.getTime() + ERASE_DELAY_MS) })).toEqual({ erased: true });
  });

  it("l'element a disparu : les donnees de l'invite sont effacees au balayage", async () => {
    const e = await h.event();
    const { invitation } = await invited("EVENEMENT", e.id);
    h.eventRepo.events.splice(0, h.eventRepo.events.length);
    expect(await h.externalService.sweep({ now: hours(1) })).toMatchObject({ erased: 1 });
    expect(h.externalRepo.invitations.find((i) => i.id === invitation.id)?.deletedAt).not.toBeNull();
  });
});

describe("notification des organisateurs", () => {
  const titles = (userId: string) => h.notificationRepo.notifications.filter((n) => n.userId === userId && n.type === "REPONSE_INVITE_EXTERIEUR").map((n) => n.titre);

  it("l'invitant et l'organisateur sont prévenus (« Invité extérieur »), regroupé par élément et par heure, sans adresse ni contenu", async () => {
    const e = await h.event();
    const { token } = await invited("EVENEMENT", e.id);
    await h.externalService.respond({ token, now: hours(1), event: { reponse: "VIENT", personnes: 2 } });
    await h.externalService.respond({ token, now: hours(1.2), event: { reponse: "PEUT_ETRE", personnes: 2 } });
    expect(titles(h.ids.admin)).toEqual(["Invité extérieur : nouvelle réponse à « Repas des anciens »."]);
    // Une heure plus tard : nouvelle notification.
    await h.externalService.respond({ token, now: hours(3), event: { reponse: "VIENT" } });
    expect(titles(h.ids.admin)).toHaveLength(2);
    // Jamais les membres simples, jamais d'adresse ni de contenu.
    expect(titles(h.ids.member)).toEqual([]);
    const dump = JSON.stringify(h.notificationRepo.notifications.filter((n) => n.type === "REPONSE_INVITE_EXTERIEUR"));
    expect(dump).not.toContain("marie");
    expect(dump).not.toMatch(/VIENT|PEUT_ETRE|personnes/);
  });

  it("sondage anonyme : la notification ne dit rien du bulletin", async () => {
    const p = await h.poll({ anonyme: true });
    const [a] = await h.pollRepo.listOptions(p.poll.id);
    const { token } = await invited("SONDAGE", p.poll.id);
    await h.externalService.respond({ token, now: hours(1), poll: [{ optionId: a?.id ?? "" }] });
    expect(titles(h.ids.admin)).toEqual(["Invité extérieur : nouvelle réponse à « Quel thème pour la fête ? »."]);
  });

  it("un invitant qui n'est plus habilité ou suspendu n'est pas prévenu ; une panne de notification n'annule pas la réponse", async () => {
    const e = await h.event();
    const r = await h.externalService.invite({ requestingUserId: h.ids.mod, targetType: "EVENEMENT", targetId: e.id, email: EMAIL, now: T0 });
    if (!r.ok) throw new Error(r.message);
    await h.externalService.deliverInvitationMail({ invitationId: r.value.id, now: T0 });
    const token = h.mailSender.tokenFor(EMAIL);
    // Une premiere reponse (l'invitant est habilite) ; PUIS l'invitant est retrograde : il n'est plus prevenu, la reponse deja donnee
    // reste modifiable (les invitations NON repondues, elles, sont revoquees : voir DROITS-1).
    await h.externalService.respond({ token, now: hours(1), event: { reponse: "VIENT" } });
    expect(titles(h.ids.mod)).toHaveLength(1);
    const mod = h.groupRepo.memberships.find((m) => m.userId === h.ids.mod);
    if (mod) mod.role = "MEMBRE";
    expect(await h.externalService.respond({ token, now: hours(3), event: { reponse: "PEUT_ETRE" } })).toMatchObject({ ok: true });
    expect(titles(h.ids.mod)).toHaveLength(1);
    expect(titles(h.ids.admin)).toHaveLength(2);
    const spy = vi.spyOn(h.notificationRepo, "createOnceByKey").mockRejectedValue(new Error("db down"));
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await h.externalService.respond({ token, now: hours(5), event: { reponse: "PEUT_ETRE" } })).toMatchObject({ ok: true });
    spy.mockRestore();
    quiet.mockRestore();
  });
});

describe("aucun oracle sur l'effacement et l'opposition", () => {
  it("jeton expire (fin de l'element), revoque ou remplace : meme reponse neutre qu'un jeton inconnu, rien n'est efface ni enregistre", async () => {
    const e = await h.event();
    const expired = await invited("EVENEMENT", e.id);
    const revoked = await invited("EVENEMENT", e.id, "paul@example.test");
    const replaced = await invited("EVENEMENT", e.id, "lea@example.test");
    await h.externalService.revokeInvitation({ requestingUserId: h.ids.admin, invitationId: revoked.invitation.id, now: hours(1) });
    await h.externalService.invite({ requestingUserId: h.ids.admin, targetType: "EVENEMENT", targetId: e.id, email: "lea@example.test", now: hours(2) });
    const unknown = "U".repeat(43);
    const after = days(21);
    // Reponse IDENTIQUE a celle d'un jeton inconnu pour la suppression et l'opposition (aucun oracle) ; l'effet, lui, vaut meme apres
    // l'expiration, la revocation ou le remplacement : le droit de faire effacer ses donnees ne s'eteint pas avec le lien.
    for (const [label, token, now] of [
      ["expire", expired.token, after],
      ["revoque", revoked.token, hours(3)],
      ["remplace", replaced.token, hours(3)],
    ] as const) {
      expect(await h.externalService.optOut({ token, now }), label).toEqual(await h.externalService.optOut({ token: unknown, now }));
    }
    // (l'opposition d'abord : une fois effacee, l'invitation ne porte plus d'empreinte)
    for (const [label, token, now] of [
      ["expire", expired.token, after],
      ["revoque", revoked.token, hours(3)],
      ["remplace", replaced.token, hours(3)],
    ] as const) {
      expect(await h.externalService.eraseMyData({ token, now }), label).toEqual(await h.externalService.eraseMyData({ token: unknown, now }));
    }
    expect(h.externalRepo.invitations.filter((i) => i.deletedAt !== null).length).toBeGreaterThanOrEqual(3);
    expect(h.externalRepo.optOuts.size).toBeGreaterThanOrEqual(1);
  });
});

describe("seuil d'anonymat : seuls les MEMBRES comptent (SEC-A)", () => {
  it("un membre + des alias moi+1@, moi+2@ de l'organisateur : le seuil n'est pas atteint, les resultats restent masques", async () => {
    await h.pollService.updateSettings({ groupId: h.groupId, requestingUserId: h.ids.admin, patch: { seuilAnonymeMin: 3 }, now: T0 });
    const p = await h.poll({ anonyme: true });
    const [a] = await h.pollRepo.listOptions(p.poll.id);
    const one = await invited("SONDAGE", p.poll.id, "moi+1@example.test");
    const two = await invited("SONDAGE", p.poll.id, "moi+2@example.test");
    await h.externalService.respond({ token: one.token, now: hours(1), poll: [{ optionId: a?.id ?? "" }] });
    await h.externalService.respond({ token: two.token, now: hours(1), poll: [{ optionId: a?.id ?? "" }] });
    await h.pollService.respond({ pollId: p.poll.id, requestingUserId: h.ids.member, reponses: [{ optionId: a?.id ?? "" }], now: hours(1) });
    // 3 bulletins au total, mais un seul membre : isoler la reponse du membre serait trivial pour qui controle les alias.
    const res = await h.pollService.results({ pollId: p.poll.id, requestingUserId: h.ids.member, now: p.poll.endsAt });
    expect(res).toMatchObject({ ok: true, value: { acces: { visible: false, reason: "SEUIL" }, view: null } });
    expect(h.pollRepo.ballots).toHaveLength(3);
  });

  it("trois membres suffisent, avec ou sans invites en plus", async () => {
    await h.pollService.updateSettings({ groupId: h.groupId, requestingUserId: h.ids.admin, patch: { seuilAnonymeMin: 3 }, now: T0 });
    const p = await h.poll({ anonyme: true });
    const [a] = await h.pollRepo.listOptions(p.poll.id);
    const ext = await invited("SONDAGE", p.poll.id, "paul@example.test");
    await h.externalService.respond({ token: ext.token, now: hours(1), poll: [{ optionId: a?.id ?? "" }] });
    for (const who of [h.ids.member, h.ids.other, h.ids.third]) await h.pollService.respond({ pollId: p.poll.id, requestingUserId: who, reponses: [{ optionId: a?.id ?? "" }], now: hours(1) });
    const res = await h.pollService.results({ pollId: p.poll.id, requestingUserId: h.ids.member, now: p.poll.endsAt });
    expect(res).toMatchObject({ ok: true, value: { acces: { visible: true } } });
  });
});
