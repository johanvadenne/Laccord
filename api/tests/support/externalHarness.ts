import { createExternalAccessService, type ExternalAccessDeps, type ExternalAccessService } from "../../src/domain/externalAccessService";
import type { ExternalAccessSchedulerPort, ExternalMailMessage, ExternalMailSender } from "../../src/domain/externalMail";
import { createGroupService } from "../../src/domain/groupService";
import { createHomeInvalidator } from "../../src/domain/homeInvalidation";
import { eventInvitationEnd, pollInvitationEnd } from "../../src/domain/externalAccessLifecycle";
import { generateToken } from "../../src/lib/publicToken";
import { buildPollHarness, days, hours, T0 } from "./pollHarness";
import { MemoryAnnouncementRepo } from "./memoryAnnouncementRepo";
import { MemoryExternalAccessRepo } from "./memoryExternalAccessRepo";

export class FakeMailSender implements ExternalMailSender {
  sent: ExternalMailMessage[] = [];
  failTimes = 0;
  /** Erreur de transport a lever (reproduit nodemailer : l'adresse figure dans le message, la reponse et la pile). */
  failWith: Error | null = null;
  async send(message: ExternalMailMessage): Promise<void> {
    if (this.failWith) {
      const err = Object.assign(new Error(this.failWith.message.replace("{to}", message.to)), { responseCode: 550, response: `550 5.1.1 <${message.to}>: Recipient address rejected` });
      throw err;
    }
    if (this.failTimes > 0) {
      this.failTimes--;
      throw new Error("smtp down");
    }
    this.sent.push(message);
  }
  /** Jeton d'invitation lu dans le dernier e-mail envoyé à `to` (comme le ferait la personne). */
  tokenFor(to: string): string {
    const mail = [...this.sent].reverse().find((m) => m.to === to);
    const match = mail?.text.match(/\/i\/([A-Za-z0-9_-]{43})/);
    if (!match?.[1]) throw new Error(`aucun e-mail d'invitation envoyé à ${to}`);
    return match[1];
  }
}

export class FakeExternalScheduler implements ExternalAccessSchedulerPort {
  mails: string[] = [];
  erasures: Array<{ invitationId: string; at: Date }> = [];
  fail = false;
  async enqueueMail(invitationId: string): Promise<void> {
    if (this.fail) throw new Error("boss down");
    this.mails.push(invitationId);
  }
  async scheduleErase(invitationId: string, at: Date): Promise<void> {
    if (this.fail) throw new Error("boss down");
    this.erasures.push({ invitationId, at });
  }
}

export const KEYS = { current: "cle-publique-de-test-0123456789abcdef" };
/** Cle dediee de l'opposition (jamais tournee). */
export const OPTOUT_KEY = "cle-opposition-de-test-0123456789abcdef";
export const BALLOT_KEYS = { current: "cle-de-test-sondages" };

/** Pile complète de l'accès extérieur sur des dépôts en mémoire, au-dessus de la pile des sondages (qui contient celle des événements). */
export async function buildExternalHarness(options: { keys?: { current: string; previous?: string } } = {}) {
  const base = await buildPollHarness();
  // Les comptes et groupes du decor existent depuis longtemps (anciennete minimale avant la premiere invitation exterieure).
  for (const u of base.authRepo.users) u.createdAt = new Date(0);
  for (const g of base.groupRepo.groups) g.createdAt = new Date(0);
  const announcementRepo = new MemoryAnnouncementRepo();
  const externalRepo = new MemoryExternalAccessRepo(base.pollRepo);
  const mailSender = new FakeMailSender();
  const scheduler = new FakeExternalScheduler();
  const homeInvalidator = createHomeInvalidator({ groupRepo: base.groupRepo, realtime: base.realtime });
  const groupService = createGroupService({ repo: base.groupRepo, moderationRepo: base.moderationRepo, notificationService: base.notificationService, homeInvalidator });
  let counter = 0;
  const tokens: string[] = [];
  const deps: ExternalAccessDeps = {
    repo: externalRepo,
    groupRepo: base.groupRepo,
    projectRepo: base.projectRepo,
    authRepo: base.authRepo,
    moderationRepo: base.moderationRepo,
    notificationService: base.notificationService,
    announcementRepo,
    eventRepo: base.eventRepo,
    pollRepo: base.pollRepo,
    pollOptions: base.pollRepo,
    keys: options.keys ?? KEYS,
    optOutKey: OPTOUT_KEY,
    apiBaseUrl: "http://localhost:3001",
    mailSender,
    scheduler,
    groupJoin: groupService,
    webBaseUrl: "http://localhost:3000",
    generateToken: () => {
      counter++;
      const t = generateToken();
      tokens.push(t);
      return t;
    },
  };
  const service: ExternalAccessService = createExternalAccessService(deps);
  /** Un second service sur les MEMES depots (rotation de cles, autre configuration). */
  const makeService = (over: Partial<ExternalAccessDeps> = {}): ExternalAccessService => createExternalAccessService({ ...deps, ...over });
  externalRepo.elementEnd = (target, id) => {
    if (target === "EVENEMENT") {
      const e = base.eventRepo.events.find((x) => x.id === id);
      return e ? eventInvitationEnd(e) : null;
    }
    const p = base.pollRepo.polls.find((x) => x.id === id);
    return p ? pollInvitationEnd(p) : null;
  };

  async function announcement(over: Partial<{ titre: string; texte: string; publishAt: Date; endsAt: Date | null; projectId: string | null }> = {}) {
    return announcementRepo.create({
      groupId: base.groupId,
      projectId: over.projectId ?? null,
      createdByUserId: base.ids.admin,
      titre: over.titre ?? "Coupure d'eau",
      texte: over.texte ?? "L'eau sera coupée mardi.",
      niveau: "IMPORTANT",
      publishAt: over.publishAt ?? T0,
      endsAt: over.endsAt === undefined ? days(10) : over.endsAt,
      readConfirmationRequired: false,
      now: T0,
    });
  }

  async function event(over: Record<string, unknown> = {}) {
    const r = await base.service.create({
      groupId: base.groupId,
      requestingUserId: base.ids.admin,
      titre: "Repas des anciens",
      categorie: "FETE",
      startsAt: days(20),
      endsAt: new Date(days(20).getTime() + 3 * 3_600_000),
      lieu: "Salle des fêtes",
      now: T0,
      ...over,
    });
    if (!r.ok) throw new Error(`création de l'événement refusée : ${r.error} ${r.message}`);
    return r.value;
  }

  async function poll(over: Record<string, unknown> = {}) {
    const r = await base.pollService.create({
      groupId: base.groupId,
      requestingUserId: base.ids.admin,
      question: "Quel thème pour la fête ?",
      format: "CHOIX",
      options: ["Années 80", "Médiéval", "Western"],
      anonyme: false,
      now: T0,
      ...over,
    });
    if (!r.ok) throw new Error(`création du sondage refusée : ${r.error} ${r.message}`);
    return r.value;
  }

  return { ...base, announcementRepo, externalRepo, mailSender, scheduler, externalService: service, makeService, groupService, tokens, announcement, event, poll, tokenCount: () => counter };
}

export type ExternalHarness = Awaited<ReturnType<typeof buildExternalHarness>>;
export { days, hours, T0 };
