import { describe, expect, it } from "vitest";
import { createAccountDeletionService, DELETION_DELAY_MS } from "../src/domain/accountDeletionService";
import { createSessionService } from "../src/domain/sessionService";
import { MemoryAuthRepo } from "./support/memoryAuthRepo";
import { MemoryDeletionRepo } from "./support/memoryDeletionRepo";
import { MemoryGroupRepo } from "./support/memoryGroupRepo";
import { MemorySessionRepo } from "./support/memorySessionRepo";

const T0 = new Date("2026-10-26T10:00:00Z");
const days = (n: number) => new Date(T0.getTime() + n * 86_400_000);

async function setup() {
  const authRepo = new MemoryAuthRepo();
  const groupRepo = new MemoryGroupRepo();
  const repo = new MemoryDeletionRepo(authRepo, groupRepo);
  const sessionRepo = new MemorySessionRepo();
  const sessionService = createSessionService({ repo: sessionRepo, serverKey: "test-key-0123456789abcdef0123456789" });
  const sent: Array<{ to: string; subject: string; text: string }> = [];
  const emitted: Array<{ recipientUserIds: string[]; dedupKey?: string; type: string }> = [];
  const released: Array<{ groupId: string; userId: string }> = [];
  const changed: string[] = [];
  let mailFails = false;
  const service = createAccountDeletionService({
    repo,
    authRepo,
    sessionService,
    mail: { send: async (m) => { if (mailFails) throw new Error(`550 <${m.to}> rejected`); sent.push({ to: m.to, subject: m.subject, text: m.text }); } },
    notificationService: { emit: async (i) => void emitted.push({ recipientUserIds: i.recipientUserIds, dedupKey: i.dedupKey, type: i.type }) },
    memberInactivity: { onMemberInactive: async (i) => void released.push({ groupId: i.groupId, userId: i.userId }) },
    onStateChanged: (id) => void changed.push(id),
  });
  const marie = await authRepo.createUser({ email: "marie@example.test", name: "Marie Dupont" });
  const admin = await authRepo.createUser({ email: "admin@example.test", name: "Alice Admin" });
  const group = await groupRepo.createGroup({ name: "Village du Lac" });
  await groupRepo.createMembership({ userId: marie.id, groupId: group.id, role: "MEMBRE", status: "ACTIF" });
  await groupRepo.createMembership({ userId: admin.id, groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
  return { authRepo, groupRepo, repo, sessionService, sessionRepo, service, marie, admin, group, sent, emitted, released, changed, failMail: (v: boolean) => (mailFails = v) };
}

describe("demande de suppression", () => {
  it("exige la confirmation (adresse retapee ou mot SUPPRIMER) ; sinon rien ne change", async () => {
    const { service, marie, authRepo } = await setup();
    for (const bad of ["", "oui", "marie@autre.test", "SUPPRIME"]) {
      const r = await service.request({ userId: marie.id, sessionId: null, confirmation: bad, now: T0 });
      expect(r.ok, bad).toBe(false);
      if (!r.ok) expect(r.error).toBe("CONFIRMATION_MISMATCH");
    }
    expect((await authRepo.findUserById(marie.id))?.deletionRequestedAt).toBeNull();
    expect((await service.request({ userId: marie.id, sessionId: null, confirmation: " Marie@Example.test ", now: T0 })).ok).toBe(true);
  });
  it("le mot de confirmation suffit, quelle que soit la casse", async () => {
    const { service, marie } = await setup();
    const r = await service.request({ userId: marie.id, sessionId: null, confirmation: "supprimer", now: T0 });
    expect(r.ok && r.value.scheduledFor.getTime()).toBe(T0.getTime() + DELETION_DELAY_MS);
  });
  it("ferme les autres sessions, garde la courante, previent par e-mail, invalide l'etat", async () => {
    const { service, marie, sessionService, sent, changed } = await setup();
    const a = await sessionService.create({ userId: marie.id, userAgent: "Firefox/1", now: T0 });
    const b = await sessionService.create({ userId: marie.id, userAgent: "Chrome/1", now: T0 });
    await service.request({ userId: marie.id, sessionId: a.session.id, confirmation: "SUPPRIMER", now: T0 });
    expect(await sessionService.isActive({ sessionId: a.session.id, userId: marie.id, now: T0 })).toBe(true);
    expect(await sessionService.isActive({ sessionId: b.session.id, userId: marie.id, now: T0 })).toBe(false);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe("marie@example.test");
    expect(changed).toContain(marie.id);
  });
  it("une seconde demande est idempotente : meme echeance, aucun nouvel e-mail", async () => {
    const { service, marie, sent } = await setup();
    const first = await service.request({ userId: marie.id, sessionId: null, confirmation: "SUPPRIMER", now: T0 });
    const second = await service.request({ userId: marie.id, sessionId: null, confirmation: "SUPPRIMER", now: days(3) });
    expect(second.ok && second.value.alreadyRequested).toBe(true);
    expect(second.ok && first.ok && second.value.scheduledFor.getTime()).toBe(first.ok ? first.value.scheduledFor.getTime() : 0);
    expect(sent).toHaveLength(1);
  });
  it("une panne d'envoi n'empeche pas la demande et ne journalise pas l'adresse", async () => {
    const { service, marie, failMail } = await setup();
    failMail(true);
    const logs: string[] = [];
    const spy = console.error;
    console.error = (...a: unknown[]) => void logs.push(a.map(String).join(" "));
    try {
      expect((await service.request({ userId: marie.id, sessionId: null, confirmation: "SUPPRIMER", now: T0 })).ok).toBe(true);
    } finally {
      console.error = spy;
    }
    expect(logs.join("\n")).not.toContain("example.test");
  });
});

describe("dernier administrateur", () => {
  it("refuse avec un message clair tant qu'il reste d'autres membres actifs sans autre administrateur", async () => {
    const { service, admin } = await setup();
    const r = await service.request({ userId: admin.id, sessionId: null, confirmation: "SUPPRIMER", now: T0 });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toBe("LAST_ADMIN");
      expect(r.message).toContain("Village du Lac");
      expect(r.message).toContain("administrateur");
    }
  });
  it("autorise s'il existe un autre administrateur actif, ou si le groupe n'a pas d'autre membre actif", async () => {
    const { service, admin, marie, groupRepo, group } = await setup();
    const m = await groupRepo.findMembership(marie.id, group.id, T0);
    m!.role = "ADMINISTRATEUR";
    expect((await service.request({ userId: admin.id, sessionId: null, confirmation: "SUPPRIMER", now: T0 })).ok).toBe(true);
    const s2 = await setup();
    const alone = await s2.groupRepo.findMembership(s2.marie.id, s2.group.id, T0);
    alone!.status = "PARTI";
    expect((await s2.service.request({ userId: s2.admin.id, sessionId: null, confirmation: "SUPPRIMER", now: T0 })).ok).toBe(true);
  });
});

describe("annulation par reconnexion", () => {
  it("annule avant l'echeance, previent par e-mail, le compte redevient normal", async () => {
    const { service, marie, authRepo, sent } = await setup();
    await service.request({ userId: marie.id, sessionId: null, confirmation: "SUPPRIMER", now: T0 });
    expect((await service.status({ userId: marie.id }))?.scheduledFor.getTime()).toBe(T0.getTime() + DELETION_DELAY_MS);
    expect((await service.cancel({ userId: marie.id, now: days(10) })).ok).toBe(true);
    expect(await service.status({ userId: marie.id })).toBeNull();
    expect((await authRepo.findUserById(marie.id))?.deletionRequestedAt).toBeNull();
    expect(sent).toHaveLength(2);
    expect((await service.sweep(days(40))).valueOf()).toBe(0);
  });
  it("rien a annuler : refus propre", async () => {
    const { service, marie } = await setup();
    expect((await service.cancel({ userId: marie.id, now: T0 })).ok).toBe(false);
  });
});

describe("echeance de 30 jours (horloge injectee)", () => {
  it("borne exacte : rien a 29 j 23 h 59 min 59 s, anonymisation a 30 jours pile", async () => {
    const { service, marie, repo } = await setup();
    await service.request({ userId: marie.id, sessionId: null, confirmation: "SUPPRIMER", now: T0 });
    expect(await service.sweep(new Date(T0.getTime() + DELETION_DELAY_MS - 1000))).toBe(0);
    expect(repo.anonymized).toEqual([]);
    expect(await service.sweep(new Date(T0.getTime() + DELETION_DELAY_MS))).toBe(1);
    expect(repo.anonymized).toEqual([marie.id]);
  });
  it("idempotent : un second passage ne refait rien ; e-mail definitif envoye a l'adresse d'origine (capturee avant l'effacement), une seule fois", async () => {
    const { service, marie, sent, released } = await setup();
    await service.request({ userId: marie.id, sessionId: null, confirmation: "SUPPRIMER", now: T0 });
    await service.sweep(days(31));
    const mailsAfterFirst = sent.length;
    expect(sent.at(-1)?.to).toBe("marie@example.test");
    expect(sent.at(-1)?.subject).toContain("supprimé");
    expect(await service.sweep(days(32))).toBe(0);
    expect(sent.length).toBe(mailsAfterFirst);
    expect(released).toEqual([expect.objectContaining({ userId: marie.id })]);
  });
  it("annuler apres l'anonymisation est impossible ; l'annulation juste avant l'echeance empeche l'execution", async () => {
    const { service, marie, repo } = await setup();
    await service.request({ userId: marie.id, sessionId: null, confirmation: "SUPPRIMER", now: T0 });
    await service.cancel({ userId: marie.id, now: days(29) });
    expect(await service.sweep(days(31))).toBe(0);
    expect(repo.anonymized).toEqual([]);
    await service.request({ userId: marie.id, sessionId: null, confirmation: "SUPPRIMER", now: days(31) });
    await service.sweep(days(62));
    expect((await service.cancel({ userId: marie.id, now: days(63) })).ok).toBe(false);
  });
  it("annulation entre l'echeance et l'anonymisation : rien n'est envoye (ni e-mail, ni notification, ni liberation de places)", async () => {
    const { service, marie, repo, sent, emitted, released, group } = await setup();
    repo.responsibilities.set(marie.id, [{ key: "tache:t1", groupId: group.id, sujetId: "s1", tacheTitre: "T", sujetTitle: "S", recipients: ["autre"] }]);
    await service.request({ userId: marie.id, sessionId: null, confirmation: "SUPPRIMER", now: T0 });
    const mailsBefore = sent.length;
    repo.beforeAnonymize = async () => {
      await service.cancel({ userId: marie.id, now: days(31) });
    };
    expect(await service.execute({ userId: marie.id, now: days(31) })).toBe(false);
    expect(repo.anonymized).toEqual([]);
    expect(emitted).toEqual([]);
    expect(released).toEqual([]);
    expect(sent.length).toBe(mailsBefore + 1); // seul l'e-mail d'annulation
    expect(sent.at(-1)?.subject).toContain("annulée");
  });
  it("les suites (notifications, places, e-mail) viennent APRES l'anonymisation et ne se repetent pas a la reprise", async () => {
    const { service, marie, repo, sent, emitted, released, group } = await setup();
    repo.responsibilities.set(marie.id, [{ key: "tache:t1", groupId: group.id, sujetId: "s1", tacheTitre: "T", sujetTitle: "S", recipients: ["autre"] }]);
    await service.request({ userId: marie.id, sessionId: null, confirmation: "SUPPRIMER", now: T0 });
    const order: string[] = [];
    const original = repo.anonymize.bind(repo);
    repo.anonymize = async (i) => {
      order.push("anonymize");
      return original(i);
    };
    await service.execute({ userId: marie.id, now: days(31) });
    expect(order).toEqual(["anonymize"]);
    expect(emitted).toHaveLength(1);
    expect(released).toHaveLength(1);
    const mails = sent.length;
    await service.execute({ userId: marie.id, now: days(32) });
    await service.sweep(days(33));
    expect(sent.length).toBe(mails);
    expect(emitted).toHaveLength(1);
    expect(released).toHaveLength(1);
  });
  it("les organisateurs sont prevenus (cle de deduplication), jamais la personne supprimee", async () => {
    const { service, marie, admin, group, repo, emitted } = await setup();
    repo.responsibilities.set(marie.id, [{ key: "tache:t1", groupId: group.id, sujetId: "s1", tacheTitre: "Monter les tables", sujetTitle: "Fete", recipients: [admin.id] }]);
    await service.request({ userId: marie.id, sessionId: null, confirmation: "SUPPRIMER", now: T0 });
    await service.sweep(days(31));
    expect(emitted).toEqual([{ type: "RESPONSABILITE_LIBEREE", recipientUserIds: [admin.id], dedupKey: `RESPONSABILITE_LIBEREE:tache:t1:${marie.id}` }]);
  });
  it("une panne d'envoi ne bloque pas l'effacement et n'ecrit aucune adresse dans le journal", async () => {
    const { service, marie, repo, failMail } = await setup();
    await service.request({ userId: marie.id, sessionId: null, confirmation: "SUPPRIMER", now: T0 });
    failMail(true);
    const logs: string[] = [];
    const spy = console.error;
    console.error = (...a: unknown[]) => void logs.push(a.map(String).join(" "));
    try {
      expect(await service.sweep(days(31))).toBe(1);
    } finally {
      console.error = spy;
    }
    expect(repo.anonymized).toEqual([marie.id]);
    expect(logs.join("\n")).not.toContain("marie@example.test");
  });
  it("un autre compte n'est jamais touche", async () => {
    const { service, marie, admin, repo, authRepo } = await setup();
    await service.request({ userId: marie.id, sessionId: null, confirmation: "SUPPRIMER", now: T0 });
    await service.sweep(days(31));
    expect(repo.anonymized).not.toContain(admin.id);
    expect((await authRepo.findUserById(admin.id))?.email).toBe("admin@example.test");
  });
});


describe("balayage : un echec reste visible", () => {
  it("si l'anonymisation d'un compte echoue, les autres comptes sont traites PUIS le balayage echoue (erreur neutre, sans adresse)", async () => {
    const { service, marie, admin, repo, authRepo, groupRepo, group } = await setup();
    // admin n'est plus le seul administrateur : on le fait quitter son role de dernier administrateur
    const second = await authRepo.createUser({ email: "second@example.test", name: "Second" });
    await groupRepo.createMembership({ userId: second.id, groupId: group.id, role: "ADMINISTRATEUR", status: "ACTIF" });
    await service.request({ userId: marie.id, sessionId: null, confirmation: "SUPPRIMER", now: T0 });
    await service.request({ userId: admin.id, sessionId: null, confirmation: "SUPPRIMER", now: T0 });
    const original = repo.anonymize.bind(repo);
    repo.anonymize = async (i) => {
      if (i.userId === marie.id) throw new Error("connexion perdue vers marie@example.test");
      return original(i);
    };
    const logs: string[] = [];
    const spy = console.error;
    console.error = (...a: unknown[]) => void logs.push(a.map(String).join(" "));
    let failure: unknown;
    try {
      await service.sweep(days(31));
    } catch (e) {
      failure = e;
    } finally {
      console.error = spy;
    }
    expect((failure as Error).message).toBe("SUPPRESSION_COMPTE_ECHEC:1");
    expect(repo.anonymized).toEqual([admin.id]);
    expect(logs.join("\n")).not.toContain("example.test");
  });
});
