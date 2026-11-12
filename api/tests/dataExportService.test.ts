import { describe, expect, it } from "vitest";
import { createDataExportService, EXPORT_MAX_DOWNLOADS, EXPORT_VALIDITY_MS, type DirectMailPort, type ExportCollector } from "../src/domain/dataExportService";
import { MemoryAuthRepo } from "./support/memoryAuthRepo";
import { MemoryExportRepo } from "./support/memoryExportRepo";

const T0 = new Date("2026-10-26T10:00:00Z");
const KEY = "test-key-0123456789abcdef0123456789";
const hours = (n: number) => new Date(T0.getTime() + n * 3_600_000);

async function setup(options: { failMail?: boolean } = {}) {
  const authRepo = new MemoryAuthRepo();
  const repo = new MemoryExportRepo();
  const sent: Array<{ to: string; text: string }> = [];
  const jobs: string[] = [];
  let sendFails = options.failMail === true;
  const mail: DirectMailPort = {
    send: async (m) => {
      if (sendFails) throw new Error(`550 5.1.1 <${m.to}> rejected`);
      sent.push({ to: m.to, text: m.text });
    },
  };
  const collector: ExportCollector = { collect: async () => ({ profil: { nom: "Marie" }, contributions: { arguments: [{ texte: "Bonjour" }] } }) };
  const service = createDataExportService({ repo, collector, authRepo, mail, scheduler: { enqueuePrepare: async (id) => void jobs.push(id) }, serverKey: KEY, webBaseUrl: "https://app.example.test" });
  const marie = await authRepo.createUser({ email: "marie@example.test", name: "Marie" });
  const paul = await authRepo.createUser({ email: "paul@example.test", name: "Paul" });
  const tokenFromMail = () => /telechargement\/([A-Za-z0-9_-]+)/.exec(sent.at(-1)?.text ?? "")?.[1] ?? "";
  return { authRepo, repo, service, marie, paul, sent, jobs, tokenFromMail, failMail: (v: boolean) => (sendFails = v) };
}

describe("demande d'export", () => {
  it("cree une demande, planifie la preparation, pas d'e-mail pendant la requete", async () => {
    const { service, marie, jobs, sent } = await setup();
    const r = await service.request({ userId: marie.id, now: T0 });
    expect(r.ok && r.value.state).toBe("DEMANDEE");
    expect(jobs).toHaveLength(1);
    expect(sent).toHaveLength(0);
  });
  it("une seule demande active a la fois ; 3 par 24 h au plus ; nouvelle demande possible apres revocation", async () => {
    const { service, marie, jobs } = await setup();
    await service.request({ userId: marie.id, now: T0 });
    const second = await service.request({ userId: marie.id, now: hours(1) });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toBe("ACTIVE");
    const status = await service.status({ userId: marie.id, now: hours(1) });
    for (let i = 0; i < 2; i += 1) {
      await service.revoke({ userId: marie.id, exportId: status.id! });
      const again = await service.request({ userId: marie.id, now: hours(2 + i) });
      expect(again.ok).toBe(true);
      const s = await service.status({ userId: marie.id, now: hours(2 + i) });
      status.id = s.id;
    }
    await service.revoke({ userId: marie.id, exportId: status.id! });
    const fourth = await service.request({ userId: marie.id, now: hours(5) });
    expect(fourth.ok).toBe(false);
    if (!fourth.ok) expect(fourth.error).toBe("DAILY_LIMIT");
    expect(jobs.length).toBe(3);
    // 24 h plus tard, le plafond est leve
    expect((await service.request({ userId: marie.id, now: hours(26) })).ok).toBe(true);
  });
});

describe("preparation et envoi du lien", () => {
  it("prepare le fichier, envoie un lien valable 7 jours, stocke seulement l'empreinte du jeton", async () => {
    const { service, marie, repo, sent, tokenFromMail } = await setup();
    await service.request({ userId: marie.id, now: T0 });
    const id = (await service.status({ userId: marie.id, now: T0 })).id!;
    expect(await service.prepare({ exportId: id, now: hours(1) })).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe("marie@example.test");
    const token = tokenFromMail();
    expect(token.length).toBeGreaterThanOrEqual(40);
    expect(JSON.stringify(repo.rows.map((r) => ({ ...r, payload: undefined })))).not.toContain(token);
    expect(repo.rows[0]?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    const view = await service.status({ userId: marie.id, now: hours(1) });
    expect(view.state).toBe("PRETE");
    expect(view.expiresAt?.getTime()).toBe(T0.getTime() + EXPORT_VALIDITY_MS);
  });
  it("la tache est idempotente : un second passage n'envoie rien de plus", async () => {
    const { service, marie, sent } = await setup();
    await service.request({ userId: marie.id, now: T0 });
    const id = (await service.status({ userId: marie.id, now: T0 })).id!;
    await service.prepare({ exportId: id, now: hours(1) });
    expect(await service.prepare({ exportId: id, now: hours(1) })).toBe(false);
    expect(sent).toHaveLength(1);
  });
  it("echec d'envoi : erreur neutre sans adresse, demande rendue a la file, reprise au balayage avec un NOUVEAU jeton", async () => {
    const { service, marie, repo, sent, failMail, tokenFromMail } = await setup({ failMail: true });
    await service.request({ userId: marie.id, now: T0 });
    const id = (await service.status({ userId: marie.id, now: T0 })).id!;
    const error = await service.prepare({ exportId: id, now: hours(1) }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe("EXPORT_MAIL_FAILED");
    expect((error as Error).message).not.toContain("example.test");
    expect(repo.rows[0]?.status).toBe("DEMANDEE");
    expect(repo.rows[0]?.tokenHash).toBeNull();
    failMail(false);
    const swept = await service.sweep(hours(2));
    expect(swept.prepared).toBe(1);
    expect(sent).toHaveLength(1);
    expect(tokenFromMail().length).toBeGreaterThan(20);
  });
  it("reprise apres un arret de l'API : une preparation abandonnee depuis 10 minutes est reprise, pas avant", async () => {
    const { service, marie, repo, sent } = await setup();
    await service.request({ userId: marie.id, now: T0 });
    const row = repo.rows[0]!;
    row.status = "EN_PREPARATION";
    row.claimedAt = hours(1);
    expect((await service.sweep(new Date(hours(1).getTime() + 9 * 60_000 + 59_000))).prepared).toBe(0);
    expect((await service.sweep(new Date(hours(1).getTime() + 10 * 60_000))).prepared).toBe(1);
    expect(sent).toHaveLength(1);
  });
  it("un compte supprime n'a plus de fichier", async () => {
    const { service, marie, authRepo, repo, sent } = await setup();
    await service.request({ userId: marie.id, now: T0 });
    const user = await authRepo.findUserById(marie.id);
    if (user) user.deletedAt = hours(1);
    const id = (await service.status({ userId: marie.id, now: T0 })).id!;
    expect(await service.prepare({ exportId: id, now: hours(2) })).toBe(false);
    expect(sent).toHaveLength(0);
    expect(repo.rows[0]?.payload).toBeNull();
  });
});

describe("telechargement par le lien", () => {
  async function ready() {
    const s = await setup();
    await s.service.request({ userId: s.marie.id, now: T0 });
    const id = (await s.service.status({ userId: s.marie.id, now: T0 })).id!;
    await s.service.prepare({ exportId: id, now: hours(1) });
    return { ...s, id, token: s.tokenFromMail() };
  }
  it("fichier JSON et lisez-moi, noms de fichier assainis, contenu de la personne", async () => {
    const { service, token } = await ready();
    const data = await service.download({ token, file: "donnees", now: hours(2) });
    expect(data?.filename).toBe("laccord-donnees-2026-10-26.json");
    expect(data?.contentType).toContain("application/json");
    expect(JSON.parse(data!.body)).toMatchObject({ profil: { nom: "Marie" } });
    const readme = await service.download({ token, file: "lisez-moi", now: hours(2) });
    expect(readme?.body).toContain("votes");
    expect(readme?.filename).toMatch(/^laccord-lisez-moi-[\d-]+\.txt$/);
  });
  it("borne des 7 jours : valable juste avant, neutre (null) a l'echeance exacte", async () => {
    const { service, token } = await ready();
    expect(await service.download({ token, file: "donnees", now: new Date(T0.getTime() + EXPORT_VALIDITY_MS - 1) })).not.toBeNull();
    expect(await service.download({ token, file: "donnees", now: new Date(T0.getTime() + EXPORT_VALIDITY_MS) })).toBeNull();
  });
  it("usage limite : le 11e telechargement est refuse", async () => {
    const { service, token } = await ready();
    for (let i = 0; i < EXPORT_MAX_DOWNLOADS; i += 1) expect(await service.download({ token, file: "donnees", now: hours(2) })).not.toBeNull();
    expect(await service.download({ token, file: "donnees", now: hours(2) })).toBeNull();
  });
  it("le lisez-moi ne consomme AUCUN telechargement : donnees + lisez-moi = 1", async () => {
    const { service, token, repo } = await ready();
    for (let i = 0; i < 5; i += 1) expect(await service.download({ token, file: "lisez-moi", now: hours(2) })).not.toBeNull();
    expect(repo.rows[0]?.downloads).toBe(0);
    for (let i = 0; i < EXPORT_MAX_DOWNLOADS; i += 1) expect(await service.download({ token, file: "donnees", now: hours(2) })).not.toBeNull();
    expect(await service.download({ token, file: "donnees", now: hours(2) })).toBeNull();
    // le quota du fichier de donnees epuise, le lisez-moi reste lisible tant que le lien est valable
    expect(await service.download({ token, file: "lisez-moi", now: hours(2) })).not.toBeNull();
    expect(await service.download({ token, file: "lisez-moi", now: new Date(T0.getTime() + EXPORT_VALIDITY_MS) })).toBeNull();
  });
  it("revoque, jeton inconnu ou truque : meme reponse neutre ; le fichier est efface a la revocation", async () => {
    const { service, token, marie, id, repo } = await ready();
    expect(await service.download({ token: "x".repeat(43), file: "donnees", now: hours(2) })).toBeNull();
    expect(await service.download({ token: "court", file: "donnees", now: hours(2) })).toBeNull();
    const revoked = await service.revoke({ userId: marie.id, exportId: id });
    expect(revoked.ok).toBe(true);
    expect(await service.download({ token, file: "donnees", now: hours(2) })).toBeNull();
    expect(repo.rows[0]?.payload).toBeNull();
  });
  it("on ne revoque pas la demande d'une autre personne (IDOR)", async () => {
    const { service, paul, id, token } = await ready();
    const r = await service.revoke({ userId: paul.id, exportId: id });
    expect(r.ok).toBe(false);
    expect(await service.download({ token, file: "donnees", now: hours(2) })).not.toBeNull();
  });
  it("le balayage expire les liens echus et efface le fichier", async () => {
    const { service, repo } = await ready();
    const swept = await service.sweep(new Date(T0.getTime() + EXPORT_VALIDITY_MS + 1000));
    expect(swept.expired).toBe(1);
    expect(repo.rows[0]).toMatchObject({ status: "EXPIREE", payload: null, tokenHash: null });
  });
});
