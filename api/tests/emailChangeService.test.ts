import { describe, expect, it } from "vitest";
import { createEmailChangeService } from "../src/domain/emailChangeService";
import { createSessionService } from "../src/domain/sessionService";
import { MemorySessionRepo } from "./support/memorySessionRepo";
import { MemoryAuthRepo } from "./support/memoryAuthRepo";
import { MemoryEmailChangeRepo } from "./support/memoryAccountRepos";
import { MemoryNotificationMail } from "./support/memoryNotificationMail";

const T0 = new Date("2026-10-26T10:00:00Z");
const min = (n: number) => new Date(T0.getTime() + n * 60_000);

async function setup() {
  const authRepo = new MemoryAuthRepo();
  const repo = new MemoryEmailChangeRepo(authRepo);
  const mail = new MemoryNotificationMail();
  const sessionRepo = new MemorySessionRepo();
  const sessions = createSessionService({ repo: sessionRepo, serverKey: "test-key-0123456789abcdef0123456789" });
  const service = createEmailChangeService({ repo, authRepo, mail, serverKey: "test-key-0123456789abcdef0123456789", sessions });
  const marie = await authRepo.createUser({ email: "marie@example.test", name: "Marie" });
  const paul = await authRepo.createUser({ email: "paul@example.test", name: "Paul" });
  const codeSentTo = (to: string) => /code dans Laccord pour confirmer : (\d{6})/.exec(mail.sent.filter((m) => m.to === to).at(-1)?.text ?? "")?.[1] ?? "";
  return { authRepo, repo, mail, service, marie, paul, codeSentTo, sessions };
}

describe("changement d'adresse e-mail : demande", () => {
  it("envoie un code a la NOUVELLE adresse seulement, hache en base", async () => {
    const { service, marie, mail, repo, codeSentTo } = await setup();
    const r = await service.request({ userId: marie.id, newEmail: "  Nouvelle@Example.test ", now: T0 });
    expect(r.ok).toBe(true);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]?.to).toBe("nouvelle@example.test");
    const code = codeSentTo("nouvelle@example.test");
    expect(code).toMatch(/^\d{6}$/);
    expect(JSON.stringify(repo.rows)).not.toContain(code);
  });
  it("refuse une adresse invalide ; l'adresse actuelle ne declenche aucun envoi mais repond comme un succes", async () => {
    const { service, marie, mail } = await setup();
    const bad = await service.request({ userId: marie.id, newEmail: "pas-une-adresse", now: T0 });
    expect(bad.ok).toBe(false);
    const same = await service.request({ userId: marie.id, newEmail: "marie@example.test", now: min(5) });
    expect(same.ok).toBe(true);
    expect(mail.sent).toHaveLength(0);
  });
  it("reponse neutre si l'adresse existe deja : meme resultat, aucun e-mail (pas d'enumeration de comptes)", async () => {
    const { service, marie, mail } = await setup();
    const taken = await service.request({ userId: marie.id, newEmail: "paul@example.test", now: T0 });
    const free = await service.request({ userId: marie.id, newEmail: "libre@example.test", now: min(5) });
    expect(taken.ok).toBe(free.ok);
    expect(Object.keys(taken.ok ? taken.value : {})).toEqual(Object.keys(free.ok ? free.value : {}));
    expect(mail.sent.map((m) => m.to)).toEqual(["libre@example.test"]);
  });
  it("limites : delai de 60 s et 5 demandes par heure par personne (aucun plafond par adresse cible)", async () => {
    const { service, marie, paul, mail } = await setup();
    expect((await service.request({ userId: marie.id, newEmail: "a@example.test", now: T0 })).ok).toBe(true);
    const tooSoon = await service.request({ userId: marie.id, newEmail: "b@example.test", now: new Date(T0.getTime() + 30_000) });
    expect(tooSoon.ok).toBe(false);
    if (!tooSoon.ok) expect(tooSoon.error).toBe("RATE_LIMITED");
    for (let i = 1; i < 5; i += 1) expect((await service.request({ userId: marie.id, newEmail: `c${i}@example.test`, now: min(i * 2) })).ok).toBe(true);
    const sixth = await service.request({ userId: marie.id, newEmail: "z@example.test", now: min(11) });
    expect(sixth.ok).toBe(false);
    // aucun plafond PAR ADRESSE cible : un malveillant ne peut pas empecher le proprietaire legitime d'une adresse de s'en servir
    for (let i = 0; i < 3; i += 1) await service.request({ userId: i % 2 === 0 ? paul.id : marie.id, newEmail: "victime@example.test", now: min(120 + i * 3) });
    const legit = await service.request({ userId: paul.id, newEmail: "victime@example.test", now: min(135) });
    expect(legit.ok).toBe(true);
    expect(mail.sent.filter((m) => m.to === "victime@example.test")).toHaveLength(4);
  });
});

describe("changement d'adresse e-mail : confirmation", () => {
  it("bascule avec le bon code, previent l'ANCIENNE adresse, conserve les autres donnees", async () => {
    const { service, marie, mail, authRepo, codeSentTo } = await setup();
    await service.request({ userId: marie.id, newEmail: "nouvelle@example.test", now: T0 });
    const r = await service.confirm({ userId: marie.id, code: codeSentTo("nouvelle@example.test"), now: min(5) });
    expect(r.ok && r.value.email).toBe("nouvelle@example.test");
    expect((await authRepo.findUserById(marie.id))?.email).toBe("nouvelle@example.test");
    const notice = mail.sent.at(-1);
    expect(notice?.to).toBe("marie@example.test");
    expect(notice?.text).toContain("n***@example.test");
    expect(notice?.text).not.toContain("nouvelle@example.test");
  });
  it("un code faux, expire (borne 15 min), deja utilise ou d'une autre personne est refuse avec la meme reponse", async () => {
    const { service, marie, paul, codeSentTo } = await setup();
    await service.request({ userId: marie.id, newEmail: "nouvelle@example.test", now: T0 });
    const code = codeSentTo("nouvelle@example.test");
    const wrong = await service.confirm({ userId: marie.id, code: code === "000000" ? "111111" : "000000", now: min(1) });
    expect(wrong.ok).toBe(false);
    // le code d'une personne ne vaut rien pour une autre
    const other = await service.confirm({ userId: paul.id, code, now: min(1) });
    expect(other.ok).toBe(false);
    if (!wrong.ok && !other.ok) expect(other.error).toBe(wrong.error);
    // borne exacte : valable a 14 min 59 s, expire a 15 min
    expect((await service.confirm({ userId: marie.id, code, now: new Date(T0.getTime() + 15 * 60_000) })).ok).toBe(false);
    expect((await service.confirm({ userId: marie.id, code, now: new Date(T0.getTime() + 15 * 60_000 - 1000) })).ok).toBe(true);
    // usage unique
    expect((await service.confirm({ userId: marie.id, code, now: min(2) })).ok).toBe(false);
  });
  it("5 essais au plus : le bon code n'est plus accepte apres 5 echecs", async () => {
    const { service, marie, codeSentTo } = await setup();
    await service.request({ userId: marie.id, newEmail: "nouvelle@example.test", now: T0 });
    const code = codeSentTo("nouvelle@example.test");
    const bad = code === "123456" ? "654321" : "123456";
    for (let i = 0; i < 5; i += 1) await service.confirm({ userId: marie.id, code: bad, now: min(1) });
    const r = await service.confirm({ userId: marie.id, code, now: min(2) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("INVALID_CODE");
  });
  it("si l'adresse a ete prise entre-temps, la bascule est refusee sans le dire", async () => {
    const { service, marie, authRepo, codeSentTo } = await setup();
    await service.request({ userId: marie.id, newEmail: "course@example.test", now: T0 });
    await authRepo.createUser({ email: "course@example.test", name: "Intrus" });
    const r = await service.confirm({ userId: marie.id, code: codeSentTo("course@example.test"), now: min(1) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("INVALID_CODE");
    expect((await authRepo.findUserById(marie.id))?.email).toBe("marie@example.test");
  });
  it("une demande envoyee a une adresse deja prise ne peut jamais etre confirmee (aucun code n'existe)", async () => {
    const { service, marie } = await setup();
    await service.request({ userId: marie.id, newEmail: "paul@example.test", now: T0 });
    for (const guess of ["000000", "123456"]) expect((await service.confirm({ userId: marie.id, code: guess, now: min(1) })).ok).toBe(false);
  });
});

describe("changement d'adresse e-mail : securite apres la bascule", () => {
  it("les AUTRES appareils sont deconnectes, celui qui confirme reste connecte", async () => {
    const { service, marie, sessions, codeSentTo } = await setup();
    const here = await sessions.create({ userId: marie.id, userAgent: "Firefox/1", now: T0 });
    const stolen = await sessions.create({ userId: marie.id, userAgent: "Chrome/1", now: T0 });
    await service.request({ userId: marie.id, newEmail: "nouvelle@example.test", now: T0 });
    const r = await service.confirm({ userId: marie.id, sessionId: here.session.id, code: codeSentTo("nouvelle@example.test"), now: min(2) });
    expect(r.ok).toBe(true);
    expect(await sessions.isActive({ sessionId: here.session.id, userId: marie.id, now: min(2) })).toBe(true);
    expect(await sessions.isActive({ sessionId: stolen.session.id, userId: marie.id, now: min(2) })).toBe(false);
  });
  it("l'information a l'ancienne adresse ne renvoie vers aucun support inexistant", async () => {
    const { service, marie, mail, codeSentTo } = await setup();
    await service.request({ userId: marie.id, newEmail: "nouvelle@example.test", now: T0 });
    await service.confirm({ userId: marie.id, code: codeSentTo("nouvelle@example.test"), now: min(2) });
    const notice = mail.sent.at(-1)!;
    expect(notice.text).not.toMatch(/support/i);
    expect(notice.text).toContain("déconnectés");
  });
});
