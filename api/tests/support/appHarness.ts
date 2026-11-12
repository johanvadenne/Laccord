import { serializeSigned } from "hono/utils/cookie";
import { createApp } from "../../src/app";
import { createArgumentService } from "../../src/domain/argumentService";
import { createAnnouncementService } from "../../src/domain/announcementService";
import { createAuthService } from "../../src/domain/authService";
import { createChoixService } from "../../src/domain/choixService";
import { createCompteRenduService } from "../../src/domain/compteRenduService";
import { createHomeInvalidator } from "../../src/domain/homeInvalidation";
import { createEventNotifier } from "../../src/domain/eventNotifier";
import { createEventService } from "../../src/domain/eventService";
import { createExternalAccessService } from "../../src/domain/externalAccessService";
import { createGroupService } from "../../src/domain/groupService";
import { createHomeService } from "../../src/domain/homeService";
import type { HomeFacts } from "../../src/domain/homeLifecycle";
import { createModerationService } from "../../src/domain/moderationService";
import { createNotificationService } from "../../src/domain/notificationService";
import { createPollNotifier } from "../../src/domain/pollNotifier";
import { createPollService } from "../../src/domain/pollService";
import { createPinService } from "../../src/domain/pinService";
import { createMemberCardService } from "../../src/domain/memberCardService";
import { createPreferencesService } from "../../src/domain/preferencesService";
import { createProfileService } from "../../src/domain/profileService";
import { MemoryPreferencesRepo } from "./memoryPreferencesRepo";
import { MemoryEmailChangeRepo, MemoryKnownDeviceRepo } from "./memoryAccountRepos";
import { MemoryExportRepo } from "./memoryExportRepo";
import { createCreatorStepsService } from "../../src/domain/creatorStepsService";
import { MemoryDeletionRepo } from "./memoryDeletionRepo";
import { createAccountDeletionService } from "../../src/domain/accountDeletionService";
import { createDeletionGuard } from "../../src/lib/deletionGuard";
import { createDataExportService } from "../../src/domain/dataExportService";
import { createDeviceAlertService } from "../../src/domain/deviceAlertService";
import { createEmailChangeService } from "../../src/domain/emailChangeService";
import { createPointAccordService } from "../../src/domain/pointAccordService";
import { createProblemeService } from "../../src/domain/problemeService";
import { createProjectService } from "../../src/domain/projectService";
import { createQuestionService } from "../../src/domain/questionService";
import { createRealisationService } from "../../src/domain/realisationService";
import type { HomeActionFacts, HomeRepository } from "../../src/domain/repositories";
import { createSujetService } from "../../src/domain/sujetService";
import { createVoteFinalService } from "../../src/domain/voteFinalService";
import { env } from "../../src/env";
import type { PublicRateLimiter } from "../../src/middleware/publicRateLimit";
import { SESSION_COOKIE_NAME } from "../../src/middleware/session";
import { createAuthRateLimiter, type AuthRateLimiter } from "../../src/middleware/authRateLimit";
import { createClientIpResolver } from "../../src/middleware/clientIp";
import { createSessionService } from "../../src/domain/sessionService";
import { MemorySessionRepo } from "./memorySessionRepo";
import { MemoryAnnouncementRepo } from "./memoryAnnouncementRepo";
import { MemoryArgumentRepo } from "./memoryArgumentRepo";
import { MemoryAuthRepo } from "./memoryAuthRepo";
import { MemoryChoixRepo } from "./memoryChoixRepo";
import { FakeExternalScheduler, FakeMailSender, KEYS, OPTOUT_KEY } from "./externalHarness";
import { MemoryEventRepo } from "./memoryEventRepo";
import { MemoryExternalAccessRepo } from "./memoryExternalAccessRepo";
import { MemoryCompteRenduRepo } from "./memoryCompteRenduRepo";
import { MemoryGroupRepo } from "./memoryGroupRepo";
import { MemoryMail } from "./memoryMail";
import { MemoryModerationRepo } from "./memoryModerationRepo";
import { MemoryNotificationMail } from "./memoryNotificationMail";
import { MemoryNotificationRepo } from "./memoryNotificationRepo";
import { MemoryPollRepo } from "./memoryPollRepo";
import { MemoryPinRepo } from "./memoryPinRepo";
import { MemoryPointAccordRepo } from "./memoryPointAccordRepo";
import { MemoryProblemeRepo } from "./memoryProblemeRepo";
import { MemoryProjectRepo } from "./memoryProjectRepo";
import { MemoryQuestionRepo } from "./memoryQuestionRepo";
import { MemoryRealisationRepo } from "./memoryRealisationRepo";
import { MemoryRealtime } from "./memoryRealtime";
import { MemorySujetRepo } from "./memorySujetRepo";
import { MemoryVoteFinalRepo } from "./memoryVoteFinalRepo";

/** Faits d'accueil configurables par test (la vraie requête SQL est couverte par prismaSlice8.integration.test.ts). */
export class MemoryHomeRepo implements HomeRepository {
  facts = new Map<string, HomeFacts>();
  actionFacts = new Map<string, HomeActionFacts>();

  async loadHomeFacts(userId: string): Promise<HomeFacts> {
    return (
      this.facts.get(userId) ?? {
        memberships: [],
        suspendedGroupIds: [],
        pins: [],
        unreadByGroup: [],
        latestNotificationByGroup: [],
        openVoteInteret: [],
        openVoteFinal: [],
        pendingResponsabilites: [],
        pendingAnnouncements: [],
        pendingEventResponses: [],
        pendingEventProposals: [],
        pendingPolls: [],
        pendingRequestsByGroup: [],
      }
    );
  }

  projectNames = new Map<string, string>();
  projectNameReads = 0;

  async loadProjectNames(projectIds: string[]): Promise<Map<string, string>> {
    this.projectNameReads += 1;
    return new Map(projectIds.flatMap((id) => (this.projectNames.has(id) ? [[id, this.projectNames.get(id) as string] as [string, string]] : [])));
  }

  async loadGroupActionFacts(userId: string, groupId: string): Promise<HomeActionFacts> {
    return (
      this.actionFacts.get(`${userId}:${groupId}`) ?? { openVoteInteret: [], openVoteFinal: [], pendingResponsabilites: [], pendingAnnouncements: [], pendingEventResponses: [], pendingEventProposals: [], pendingPolls: [] }
    );
  }
}

/** Application complète câblée sur des dépôts en mémoire, pour tester les routes HTTP (statuts, contrat, permissions). */
export function buildAppHarness(options: { publicRateLimiter?: PublicRateLimiter; neutralMinMs?: number; authRateLimiter?: AuthRateLimiter; realtimeHeartbeatMs?: number } = {}) {
  const preferencesRepo = new MemoryPreferencesRepo();
  const sessionRepo = new MemorySessionRepo();
  const sessionSeq = new Map<string, number>();
  const sessionService = createSessionService({ repo: sessionRepo, serverKey: env.sessionSecret });
  const authRepo = new MemoryAuthRepo();
  const groupRepo = new MemoryGroupRepo();
  const projectRepo = new MemoryProjectRepo();
  const sujetRepo = new MemorySujetRepo({ projectRepo });
  const argumentRepo = new MemoryArgumentRepo();
  const questionRepo = new MemoryQuestionRepo();
  const problemeRepo = new MemoryProblemeRepo();
  const choixRepo = new MemoryChoixRepo();
  const pointAccordRepo = new MemoryPointAccordRepo();
  const compteRenduRepo = new MemoryCompteRenduRepo();
  const voteFinalRepo = new MemoryVoteFinalRepo();
  const realisationRepo = new MemoryRealisationRepo();
  const moderationRepo = new MemoryModerationRepo();
  const notificationRepo = new MemoryNotificationRepo();
  const pinRepo = new MemoryPinRepo(groupRepo);
  const realtime = new MemoryRealtime();
  const homeRepo = new MemoryHomeRepo();
  const announcementRepo = new MemoryAnnouncementRepo();
  const eventRepo = new MemoryEventRepo();
  const pollRepo = new MemoryPollRepo();

  const authMail = new MemoryMail();
  const authService = createAuthService({
    repo: authRepo,
    mail: authMail,
    serverKey: "test-key",
    linkBaseUrl: "http://localhost:3000/connexion/confirmer",
  });
  const notificationService = createNotificationService({
    groupRepo,
    notificationRepo,
    authRepo,
    mail: new MemoryNotificationMail(),
    realtime,
    webBaseUrl: "http://localhost:3000",
  });
  groupRepo.journal = moderationRepo.journal;
  groupRepo.sanctions = moderationRepo.sanctions;
  groupRepo.isDeletionPending = (id) => authRepo.users.find((u) => u.id === id)?.deletionRequestedAt != null;
  const groupService = createGroupService({ repo: groupRepo, notificationService, moderationRepo, homeInvalidator: createHomeInvalidator({ groupRepo, realtime }) });
  const projectService = createProjectService({ groupRepo, projectRepo, sujetRepo });
  const sujetService = createSujetService({ groupRepo, projectRepo, sujetRepo });
  const argumentService = createArgumentService({ groupRepo, sujetRepo, argumentRepo });
  const questionService = createQuestionService({ groupRepo, sujetRepo, questionRepo });
  const problemeService = createProblemeService({ groupRepo, sujetRepo, problemeRepo });
  const choixService = createChoixService({ groupRepo, sujetRepo, choixRepo });
  const pointAccordService = createPointAccordService({ groupRepo, sujetRepo, argumentRepo, pointAccordRepo });
  const compteRenduService = createCompteRenduService({
    groupRepo,
    sujetRepo,
    compteRenduRepo,
    questionRepo,
    problemeRepo,
    choixRepo,
    argumentService,
    questionService,
    problemeService,
    choixService,
    pointAccordService,
  });
  const voteFinalService = createVoteFinalService({ groupRepo, sujetRepo, voteFinalRepo, compteRenduRepo });
  const realisationService = createRealisationService({ groupRepo, sujetRepo, realisationRepo });
  const moderationService = createModerationService({ groupRepo, sujetRepo, argumentRepo, moderationRepo });
  const homeService = createHomeService({ homeRepo, groupRepo, projectRepo });
  const pinService = createPinService({ groupRepo, pinRepo });
  const announcementService = createAnnouncementService({
    groupRepo,
    projectRepo,
    announcementRepo,
    authRepo,
    notificationService,
    homeInvalidator: createHomeInvalidator({ groupRepo, realtime }),
  });
  const homeInvalidator = createHomeInvalidator({ groupRepo, realtime });
  const eventNotifier = createEventNotifier({ groupRepo, eventRepo, notificationService, homeInvalidator, moderationRepo });
  const eventService = createEventService({ groupRepo, projectRepo, eventRepo, authRepo, notifier: eventNotifier, homeInvalidator, webBaseUrl: "http://localhost:3000" });

  const pollNotifier = createPollNotifier({ groupRepo, pollRepo, notificationService, homeInvalidator, moderationRepo });
  const pollService = createPollService({ groupRepo, projectRepo, pollRepo, authRepo, notifier: pollNotifier, homeInvalidator, sujetService, eventService });

  const externalRepo = new MemoryExternalAccessRepo(pollRepo);
  const externalMail = new FakeMailSender();
  const externalScheduler = new FakeExternalScheduler();
  const externalAccess = createExternalAccessService({
    repo: externalRepo,
    groupRepo,
    projectRepo,
    authRepo,
    moderationRepo,
    notificationService,
    announcementRepo,
    eventRepo,
    pollRepo,
    pollOptions: pollRepo,
    keys: KEYS,
    optOutKey: OPTOUT_KEY,
    mailSender: externalMail,
    scheduler: externalScheduler,
    groupJoin: groupService,
    webBaseUrl: "http://localhost:3000",
  });

  const accountMail = new MemoryNotificationMail();
  const deletionRepo = new MemoryDeletionRepo(authRepo, groupRepo);
  const deletionGuard = createDeletionGuard({ lookup: async (id) => authRepo.users.find((u) => u.id === id)?.deletionRequestedAt != null, ttlMs: 0 });
  const accountDeletionService = createAccountDeletionService({
    repo: deletionRepo,
    authRepo,
    sessionService,
    mail: { send: async (m) => void accountMail.sent.push({ to: m.to, subject: m.subject, text: m.text, html: m.html }) },
    notificationService,
    onStateChanged: (id) => deletionGuard.invalidate(id),
  });
  const exportRepo = new MemoryExportRepo();
  const exportJobs: string[] = [];
  const dataExportService = createDataExportService({
    repo: exportRepo,
    collector: { collect: async (userId) => ({ profil: { id: userId } }) },
    authRepo,
    mail: { send: async (m) => void accountMail.sent.push({ to: m.to, subject: m.subject, text: m.text, html: m.html }) },
    scheduler: { enqueuePrepare: async (id) => void exportJobs.push(id) },
    serverKey: "test-key-0123456789abcdef0123456789",
    webBaseUrl: "http://localhost:3000",
  });
  const emailChangeService = createEmailChangeService({ repo: new MemoryEmailChangeRepo(authRepo), authRepo, mail: accountMail, serverKey: "test-key-0123456789abcdef0123456789", sessions: sessionService });
  const knownDevices = new MemoryKnownDeviceRepo();
  const deviceAlertService = createDeviceAlertService({ repo: knownDevices, authRepo, mail: accountMail, serverKey: "test-key-0123456789abcdef0123456789" });
  const app = createApp({
    authService,
    groupService,
    profileService: createProfileService({ authRepo, groupRepo }),
    emailChangeService,
    deviceAlertService,
    dataExportService,
    accountDeletionService,
    deletionGuard,
    creatorStepsService: createCreatorStepsService({ groupRepo, repo: { facts: async () => ({ invitations: 0, activeMembers: groupRepo.memberships.filter((m) => m.status === "ACTIF").length, projects: 0, announcements: 0, parameterChanges: 0 }) } }),
    preferencesService: createPreferencesService({ repo: preferencesRepo }),
    memberCardService: createMemberCardService({ groupRepo, authRepo, moderationRepo }),
    authRepo,
    groupRepo,
    projectService,
    projectRepo,
    sujetService,
    argumentService,
    questionService,
    problemeService,
    choixService,
    pointAccordService,
    compteRenduService,
    voteFinalService,
    realisationService,
    moderationService,
    notificationService,
    homeService,
    pinService,
    announcementService,
    eventService,
    pollService,
    externalAccess,
    sessionService,
    realtimeHeartbeatMs: options.realtimeHeartbeatMs,
    // Adresse du pair fixée (aucun socket en test) ; aucun proxy de confiance : un X-Forwarded-For forgé est ignoré.
    authRateLimiter: options.authRateLimiter ?? createAuthRateLimiter({ resolveIp: createClientIpResolver([]), peer: () => "203.0.113.7" }),
    publicRateLimiter: options.publicRateLimiter,
    neutralMinMs: options.neutralMinMs ?? 0,
  });

  /** En-tête `Cookie` d'une session valide pour `userId` (cookie signé comme en production). */
  async function cookieFor(userId: string): Promise<string> {
    // Vraie session serveur (jeton signé comme en production), pas un identifiant d'utilisateur.
    // Les creations sont espacees de plus d'une minute dans le FUTUR proche (n x 61 s) : la limite de creations par minute (10) n'entre pas en jeu pour les tests qui
    // ouvrent beaucoup de sessions pour la meme personne (limites de debit des routes).
    const n = (sessionSeq.get(userId) ?? 0) + 1;
    sessionSeq.set(userId, n);
    const { token } = await sessionService.create({ userId, userAgent: "Mozilla/5.0 (X11; Linux x86_64) Firefox/130.0", now: new Date(Date.now() + n * 61_000) });
    const serialized = await serializeSigned(SESSION_COOKIE_NAME, token, env.sessionSecret);
    return serialized.split(";")[0] ?? "";
  }

  return { app, cookieFor, authMail, accountMail, knownDevices, exportRepo, exportJobs, dataExportService, accountDeletionService, deletionRepo, sessionService, sessionRepo, realtime, repos: { moderationRepo, externalRepo, externalMail, externalScheduler, externalAccess, pollRepo, eventRepo, announcementRepo, groupRepo, projectRepo, sujetRepo, pinRepo, homeRepo, authRepo, argumentRepo, notificationRepo } };
}
