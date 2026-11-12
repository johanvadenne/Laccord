/**
 * Écrit le contrat OpenAPI dans `openapi/openapi.json` à la racine du monorepo,
 * pour qu'il puisse être consulté ou versionné sans démarrer le serveur.
 *
 * Usage : npm run openapi:print --workspace=api
 */
import { API_VERSION } from "./apiVersion";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createApp } from "./app";
import { createAnnouncementService } from "./domain/announcementService";
import { createArgumentService } from "./domain/argumentService";
import { createAuthService } from "./domain/authService";
import { createSessionService, type SessionRepository } from "./domain/sessionService";
import { createChoixService } from "./domain/choixService";
import { createCompteRenduService } from "./domain/compteRenduService";
import { createEventNotifier } from "./domain/eventNotifier";
import { createEventService } from "./domain/eventService";
import { createPollNotifier } from "./domain/pollNotifier";
import { createPollService } from "./domain/pollService";
import { createExternalAccessService } from "./domain/externalAccessService";
import type { ExternalAccessRepository } from "./domain/externalAccess";
import { createGroupService } from "./domain/groupService";
import { createHomeService } from "./domain/homeService";
import type { MailPort } from "./domain/mailPort";
import { createModerationService } from "./domain/moderationService";
import { createNotificationService } from "./domain/notificationService";
import { createPinService } from "./domain/pinService";
import { createMemberCardService } from "./domain/memberCardService";
import type { EmailChangeRepository, KnownDeviceRepository } from "./domain/accountRepositories";
import { createAccountDeletionService, type AccountDeletionRepository } from "./domain/accountDeletionService";
import { createCreatorStepsService } from "./domain/creatorStepsService";
import { createDataExportService, type DataExportRepository } from "./domain/dataExportService";
import { createDeviceAlertService } from "./domain/deviceAlertService";
import { createEmailChangeService } from "./domain/emailChangeService";
import { createPreferencesService, type PreferencesRepository } from "./domain/preferencesService";
import { createProfileService } from "./domain/profileService";
import type { NotificationMailPort } from "./domain/notificationMailPort";
import { createPointAccordService } from "./domain/pointAccordService";
import { createProblemeService } from "./domain/problemeService";
import { createProjectService } from "./domain/projectService";
import { createQuestionService } from "./domain/questionService";
import { createRealisationService } from "./domain/realisationService";
import type {
  AnnouncementRepository,
  ArgumentRepository,
  AuthRepository,
  EventRepository,
  PollRepository,
  ChoixRepository,
  CompteRenduRepository,
  GroupRepository,
  HomeRepository,
  ModerationRepository,
  NotificationRepository,
  PinRepository,
  PointAccordRepository,
  ProblemeRepository,
  ProjectRepository,
  QuestionRepository,
  RealisationRepository,
  SujetRepository,
  VoteFinalRepository,
} from "./domain/repositories";
import type { RealtimePort } from "./domain/realtimePort";
import { createSujetService } from "./domain/sujetService";
import { createVoteFinalService } from "./domain/voteFinalService";

// Dépendances factices : ce script ne fait que générer la description des
// routes (schémas Zod), il n'exécute aucune requête réelle.
const noopAuthRepo = {} as AuthRepository;
const noopAnnouncementRepo = {} as AnnouncementRepository;
const noopEventRepo = {} as EventRepository;
const noopPollRepo = {} as PollRepository;
const noopGroupRepo = {} as GroupRepository;
const noopProjectRepo = {} as ProjectRepository;
const noopSujetRepo = {} as SujetRepository;
const noopArgumentRepo = {} as ArgumentRepository;
const noopQuestionRepo = {} as QuestionRepository;
const noopProblemeRepo = {} as ProblemeRepository;
const noopChoixRepo = {} as ChoixRepository;
const noopPointAccordRepo = {} as PointAccordRepository;
const noopCompteRenduRepo = {} as CompteRenduRepository;
const noopVoteFinalRepo = {} as VoteFinalRepository;
const noopRealisationRepo = {} as RealisationRepository;
const noopModerationRepo = {} as ModerationRepository;
const noopNotificationRepo = {} as NotificationRepository;
const noopHomeRepo = {} as HomeRepository;
const noopPinRepo = {} as PinRepository;
const noopMail: MailPort = { enqueue: async () => {} };
const noopNotificationMail: NotificationMailPort = { enqueue: async () => {} };
const noopRealtime: RealtimePort = { publish: async () => {} };

const authService = createAuthService({
  repo: noopAuthRepo,
  mail: noopMail,
  serverKey: "print-only",
  linkBaseUrl: "http://localhost:3000/connexion/confirmer",
});
const notificationService = createNotificationService({
  groupRepo: noopGroupRepo,
  notificationRepo: noopNotificationRepo,
  authRepo: noopAuthRepo,
  mail: noopNotificationMail,
  realtime: noopRealtime,
  webBaseUrl: "http://localhost:3000",
});
const groupService = createGroupService({ repo: noopGroupRepo, notificationService });
const projectService = createProjectService({ groupRepo: noopGroupRepo, projectRepo: noopProjectRepo, sujetRepo: noopSujetRepo });
const sujetService = createSujetService({
  groupRepo: noopGroupRepo,
  projectRepo: noopProjectRepo,
  sujetRepo: noopSujetRepo,
});
const argumentService = createArgumentService({
  groupRepo: noopGroupRepo,
  sujetRepo: noopSujetRepo,
  argumentRepo: noopArgumentRepo,
  notificationService,
  realtime: noopRealtime,
});
const questionService = createQuestionService({
  groupRepo: noopGroupRepo,
  sujetRepo: noopSujetRepo,
  questionRepo: noopQuestionRepo,
});
const problemeService = createProblemeService({
  groupRepo: noopGroupRepo,
  sujetRepo: noopSujetRepo,
  problemeRepo: noopProblemeRepo,
});
const choixService = createChoixService({
  groupRepo: noopGroupRepo,
  sujetRepo: noopSujetRepo,
  choixRepo: noopChoixRepo,
});
const pointAccordService = createPointAccordService({
  groupRepo: noopGroupRepo,
  sujetRepo: noopSujetRepo,
  argumentRepo: noopArgumentRepo,
  pointAccordRepo: noopPointAccordRepo,
});
const compteRenduService = createCompteRenduService({
  groupRepo: noopGroupRepo,
  sujetRepo: noopSujetRepo,
  compteRenduRepo: noopCompteRenduRepo,
  questionRepo: noopQuestionRepo,
  problemeRepo: noopProblemeRepo,
  choixRepo: noopChoixRepo,
  argumentService,
  questionService,
  problemeService,
  choixService,
  pointAccordService,
  notificationService,
});
const voteFinalService = createVoteFinalService({
  groupRepo: noopGroupRepo,
  sujetRepo: noopSujetRepo,
  voteFinalRepo: noopVoteFinalRepo,
  compteRenduRepo: noopCompteRenduRepo,
});
const realisationService = createRealisationService({
  groupRepo: noopGroupRepo,
  sujetRepo: noopSujetRepo,
  realisationRepo: noopRealisationRepo,
  notificationService,
});
const moderationService = createModerationService({
  groupRepo: noopGroupRepo,
  sujetRepo: noopSujetRepo,
  argumentRepo: noopArgumentRepo,
  moderationRepo: noopModerationRepo,
  notificationService,
});

const homeService = createHomeService({ homeRepo: noopHomeRepo, groupRepo: noopGroupRepo, projectRepo: noopProjectRepo });
const pinService = createPinService({ groupRepo: noopGroupRepo, pinRepo: noopPinRepo });
const announcementService = createAnnouncementService({
  groupRepo: noopGroupRepo,
  projectRepo: noopProjectRepo,
  announcementRepo: noopAnnouncementRepo,
  authRepo: noopAuthRepo,
});

const eventNotifier = createEventNotifier({ groupRepo: noopGroupRepo, eventRepo: noopEventRepo });
const eventService = createEventService({
  groupRepo: noopGroupRepo,
  projectRepo: noopProjectRepo,
  eventRepo: noopEventRepo,
  authRepo: noopAuthRepo,
  notifier: eventNotifier,
});
const pollService = createPollService({
  groupRepo: noopGroupRepo,
  projectRepo: noopProjectRepo,
  pollRepo: noopPollRepo,
  authRepo: noopAuthRepo,
  notifier: createPollNotifier({ groupRepo: noopGroupRepo, pollRepo: noopPollRepo }),
});

const noopExternalRepo = {} as ExternalAccessRepository;
const externalAccess = createExternalAccessService({
  repo: noopExternalRepo,
  groupRepo: noopGroupRepo,
  projectRepo: noopProjectRepo,
  authRepo: noopAuthRepo,
  announcementRepo: noopAnnouncementRepo,
  eventRepo: noopEventRepo,
  pollRepo: noopPollRepo,
  pollOptions: noopPollRepo,
  keys: { current: "openapi" },
  optOutKey: "openapi",
  mailSender: { send: async () => {} },
  scheduler: { enqueueMail: async () => {}, scheduleErase: async () => {} },
  groupJoin: groupService,
  webBaseUrl: "http://localhost:3000",
});

const app = createApp({
  authService,
  sessionService: createSessionService({ repo: {} as SessionRepository, serverKey: "print-only" }),
  groupService,
  profileService: createProfileService({ authRepo: noopAuthRepo, groupRepo: noopGroupRepo }),
    emailChangeService: createEmailChangeService({ repo: {} as EmailChangeRepository, authRepo: noopAuthRepo, mail: { send: async () => {} }, serverKey: "print-only" }),
    creatorStepsService: createCreatorStepsService({ groupRepo: noopGroupRepo, repo: { facts: async () => ({ invitations: 0, activeMembers: 0, projects: 0, announcements: 0, parameterChanges: 0 }) } }),
    accountDeletionService: createAccountDeletionService({ repo: {} as AccountDeletionRepository, authRepo: noopAuthRepo, sessionService: createSessionService({ repo: {} as SessionRepository, serverKey: "print-only" }), mail: { send: async () => {} } }),
    dataExportService: createDataExportService({ repo: {} as DataExportRepository, collector: { collect: async () => null }, authRepo: noopAuthRepo, mail: { send: async () => {} }, scheduler: { enqueuePrepare: async () => {} }, serverKey: "print-only", webBaseUrl: "http://localhost:3000" }),
    deviceAlertService: createDeviceAlertService({ repo: {} as KnownDeviceRepository, authRepo: noopAuthRepo, mail: { send: async () => {} }, serverKey: "print-only" }),
    preferencesService: createPreferencesService({ repo: {} as PreferencesRepository }),
    memberCardService: createMemberCardService({ groupRepo: noopGroupRepo, authRepo: noopAuthRepo, moderationRepo: noopModerationRepo }),
  authRepo: noopAuthRepo,
  groupRepo: noopGroupRepo,
  projectService,
  projectRepo: noopProjectRepo,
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
});

const doc = app.getOpenAPIDocument({
  openapi: "3.0.0",
  info: {
    title: "Laccord API",
    version: API_VERSION,
    description:
      "Authentification, groupes, Projet (clôture, lecture seule), Sujet, Argument, Question, Problème à résoudre, Choix à faire, Points d'accord, Relecture, Compte rendu, Vote final, Réalisation, Modération et anonymat, Notifications et temps réel, Accueil et groupes épinglés, Annonces et bloc « À la une », Événements et agenda, Sondages rapides, Accès des personnes extérieures (liens publics en lecture seule, invitations personnelles).",
  },
});

const outPath = resolve(import.meta.dirname, "../../openapi/openapi.json");
writeFileSync(outPath, JSON.stringify(doc, null, 2) + "\n", "utf-8");
console.log(`Contrat OpenAPI écrit dans ${outPath}`);
