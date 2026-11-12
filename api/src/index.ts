import { createEnvelopeCodec } from "./domain/pollSecret";
import { serve } from "@hono/node-server";
import pg from "pg";
import PgBoss from "pg-boss";
import { createApp } from "./app";
import { prisma } from "./db";
import { createAnnouncementService } from "./domain/announcementService";
import { createArgumentService } from "./domain/argumentService";
import { createAuthService } from "./domain/authService";
import { createChoixService } from "./domain/choixService";
import { createCompteRenduService } from "./domain/compteRenduService";
import { createEventNotifier } from "./domain/eventNotifier";
import { createEventService } from "./domain/eventService";
import { createExternalAccessService } from "./domain/externalAccessService";
import { createGroupService } from "./domain/groupService";
import { createHomeInvalidator } from "./domain/homeInvalidation";
import { createHomeService } from "./domain/homeService";
import { createModerationService } from "./domain/moderationService";
import { createNotificationService } from "./domain/notificationService";
import { createPollNotifier } from "./domain/pollNotifier";
import { createPollService } from "./domain/pollService";
import { createPinService } from "./domain/pinService";
import { createMemberCardService } from "./domain/memberCardService";
import { createAccountDeletionService } from "./domain/accountDeletionService";
import { createCreatorStepsService } from "./domain/creatorStepsService";
import { createDataExportService } from "./domain/dataExportService";
import { createPrismaCreatorStepsRepo } from "./repositories/prismaCreatorStepsRepo";
import { createDeletionGuard } from "./lib/deletionGuard";
import { closeUserStreams } from "./lib/sseHub";
import { createPrismaAccountDeletionRepo } from "./repositories/prismaAccountDeletionRepo";
import { createDeviceAlertService } from "./domain/deviceAlertService";
import { createPgBossExportScheduler, registerAccountWorkers } from "./lib/accountQueue";
import { purgeExpiredAuthRequests } from "./repositories/prismaAuthRequestPurge";
import { createPrismaExportCollector } from "./repositories/prismaExportCollector";
import { createPrismaExportRepo } from "./repositories/prismaExportRepo";
import { createEmailChangeService } from "./domain/emailChangeService";
import { createPreferencesService } from "./domain/preferencesService";
import { createPrismaEmailChangeRepo, createPrismaKnownDeviceRepo } from "./repositories/prismaAccountRepos";
import { createProfileService } from "./domain/profileService";
import { createPrismaPreferencesRepo } from "./repositories/prismaPreferencesRepo";
import { createPointAccordService } from "./domain/pointAccordService";
import { createProblemeService } from "./domain/problemeService";
import { createProjectService } from "./domain/projectService";
import { createQuestionService } from "./domain/questionService";
import { createRealisationService } from "./domain/realisationService";
import { createSujetService } from "./domain/sujetService";
import { createVoteFinalService } from "./domain/voteFinalService";
import { env, LINK_BASE_URL } from "./env";
import {
  createPgBossMailPort,
  createDirectMailSender,
  createExternalMailSender,
  createPgBossNotificationMailPort,
  registerMailWorker,
  registerNotificationMailWorker,
} from "./lib/mailQueue";
import { createPgBossAnnouncementScheduler, registerAnnouncementWorkers } from "./lib/announcementQueue";
import { createPgBossEventScheduler, registerEventWorkers } from "./lib/eventQueue";
import { createPgBossExternalAccessScheduler, registerExternalAccessWorkers } from "./lib/externalAccessQueue";
import { createPgBossPollScheduler, registerPollWorkers } from "./lib/pollQueue";
import { registerSessionWorkers } from "./lib/sessionQueue";
import { registerVoteFinalWorkers } from "./lib/voteFinalQueue";
import { createPgRealtimePort } from "./lib/pgRealtime";
import { startRealtimeListener } from "./lib/pgListen";
import { createPrismaAnnouncementRepo } from "./repositories/prismaAnnouncementRepo";
import { createPrismaArgumentRepo } from "./repositories/prismaArgumentRepo";
import { createPrismaAuthRepo } from "./repositories/prismaAuthRepo";
import { createPrismaChoixRepo } from "./repositories/prismaChoixRepo";
import { createPrismaEventRepo } from "./repositories/prismaEventRepo";
import { createPrismaExternalAccessRepo } from "./repositories/prismaExternalAccessRepo";
import { createPrismaCompteRenduRepo } from "./repositories/prismaCompteRenduRepo";
import { createPrismaGroupRepo } from "./repositories/prismaGroupRepo";
import { createPrismaHomeRepo } from "./repositories/prismaHomeRepo";
import { createPrismaModerationRepo } from "./repositories/prismaModerationRepo";
import { createPrismaNotificationRepo } from "./repositories/prismaNotificationRepo";
import { createPrismaPollRepo } from "./repositories/prismaPollRepo";
import { createPrismaPinRepo } from "./repositories/prismaPinRepo";
import { createPrismaPointAccordRepo } from "./repositories/prismaPointAccordRepo";
import { createPrismaProblemeRepo } from "./repositories/prismaProblemeRepo";
import { createPrismaProjectRepo } from "./repositories/prismaProjectRepo";
import { createPrismaQuestionRepo } from "./repositories/prismaQuestionRepo";
import { createPrismaRealisationRepo } from "./repositories/prismaRealisationRepo";
import { createPrismaSujetRepo } from "./repositories/prismaSujetRepo";
import { createVoteEnvelopeCodec } from "./domain/voteSecret";
import { createSessionService } from "./domain/sessionService";
import { createPrismaSessionRepo } from "./repositories/prismaSessionRepo";
import { createPrismaVoteFinalRepo } from "./repositories/prismaVoteFinalRepo";

async function main() {
  // Conservation courte des tâches terminées (archive après 1 h, suppression après 2 jours) : minimise ce que le schéma pgboss garde.
  const boss = new PgBoss({ connectionString: env.databaseUrl, archiveCompletedAfterSeconds: 3600, archiveFailedAfterSeconds: 86_400, deleteAfterDays: 2 });
  // Petit pool dédié : annulation des tâches de rappel obsolètes d'un événement déplacé (schéma pgboss).
  const jobPool = new pg.Pool({ connectionString: env.databaseUrl, max: 2 });
  boss.on("error", (err) => console.error("[pg-boss]", err));
  await boss.start();
  await registerMailWorker(boss);
  await registerNotificationMailWorker(boss);

  // Tranche 6 : connexion dédiée `pg` en LISTEN sur le canal temps réel, et
  // pool dédié `pg` pour pg_notify — jamais la même connexion que pg-boss
  // (qui fait son propre polling sur la même base), ni Prisma (qui n'expose
  // pas LISTEN/NOTIFY). Voir lib/pgListen.ts / lib/pgRealtime.ts.
  const realtimeListener = startRealtimeListener(env.databaseUrl);
  const realtime = createPgRealtimePort(env.databaseUrl);

  const authRepo = createPrismaAuthRepo(prisma);
  const groupRepo = createPrismaGroupRepo(prisma);
  const projectRepo = createPrismaProjectRepo(prisma);
  const sujetRepo = createPrismaSujetRepo(prisma);
  const argumentRepo = createPrismaArgumentRepo(prisma);
  const questionRepo = createPrismaQuestionRepo(prisma);
  const problemeRepo = createPrismaProblemeRepo(prisma);
  const choixRepo = createPrismaChoixRepo(prisma);
  const pointAccordRepo = createPrismaPointAccordRepo(prisma);
  const compteRenduRepo = createPrismaCompteRenduRepo(prisma);
  const realisationRepo = createPrismaRealisationRepo(prisma);
  const moderationRepo = createPrismaModerationRepo(prisma);
  const notificationRepo = createPrismaNotificationRepo(prisma);
  const pinRepo = createPrismaPinRepo(prisma);
  const homeRepo = createPrismaHomeRepo(prisma);
  const announcementRepo = createPrismaAnnouncementRepo(prisma);
  const eventRepo = createPrismaEventRepo(prisma);
  const envelopeCodec = createEnvelopeCodec({ current: env.pollBallotKey, previous: env.pollBallotKeyPrevious });
  const pollRepo = createPrismaPollRepo(prisma, envelopeCodec);
  const voteFinalRepo = createPrismaVoteFinalRepo(prisma, createVoteEnvelopeCodec({ current: env.pollBallotKey, previous: env.pollBallotKeyPrevious }));
  const externalAccessRepo = createPrismaExternalAccessRepo(prisma, envelopeCodec);
  // Sondages anonymes commencés avant les enveloppes chiffrées : leurs bulletins clairs sont convertis une fois pour toutes
  // (idempotent, un sondage par transaction). Un échec n'empêche pas le démarrage : le scellement sait aussi lire ces bulletins.
  try {
    const converted = await pollRepo.convertLegacyBallots(new Date());
    if (converted > 0) console.info(`[sondage] ${converted} réponse(s) anonyme(s) d'un sondage en cours converties en enveloppes chiffrées`);
  } catch (err: unknown) {
    console.error("[sondage] conversion des anciens bulletins impossible (reprise au prochain démarrage)", err instanceof Error ? err.name : "erreur");
  }
  // Tranche 14 : votes finaux de l'ancienne table (userId + valeur dans la meme ligne) : en cours -> enveloppes chiffrees, termines ->
  // scelles (lien supprime). Idempotent, un sujet par transaction ; un echec n'empeche pas le demarrage (reprise au prochain demarrage,
  // et l'ancienne table est gelee en ecriture).
  try {
    const legacy = await voteFinalRepo.convertLegacyVotes(new Date());
    if (legacy.converted + legacy.sealed > 0) console.info(`[vote-final] ${legacy.converted} vote(s) en cours convertis en enveloppes chiffrees, ${legacy.sealed} vote(s) termines scelles`);
  } catch (err: unknown) {
    console.error("[vote-final] conversion des anciens votes impossible (reprise au prochain demarrage)", err instanceof Error ? err.name : "erreur");
  }
  const mail = createPgBossMailPort(boss);
  const notificationMail = createPgBossNotificationMailPort(boss);

  const authService = createAuthService({
    repo: authRepo,
    mail,
    serverKey: env.authSecret,
    linkBaseUrl: LINK_BASE_URL,
  });
  const notificationService = createNotificationService({
    groupRepo,
    notificationRepo,
    authRepo,
    mail: notificationMail,
    realtime,
    webBaseUrl: env.webBaseUrl,
  });
  const homeInvalidator = createHomeInvalidator({ groupRepo, realtime });
  // Tranche 10 : événements (avis, rappel de la veille planifié à l'heure, promotions) + filet périodique.
  const eventNotifier = createEventNotifier({
    groupRepo,
    eventRepo,
    notificationService,
    homeInvalidator,
    scheduler: createPgBossEventScheduler(boss, { sql: (text, values) => jobPool.query(text, values).then(() => undefined) }),
    moderationRepo,
  });
  const eventService = createEventService({ groupRepo, projectRepo, eventRepo, authRepo, notifier: eventNotifier, homeInvalidator, moderationRepo, webBaseUrl: env.webBaseUrl });
  await registerEventWorkers(boss, eventNotifier);
  // Un membre qui quitte, est exclu ou suspendu libère ses places aux événements à venir.
  const memberInactivity = { onMemberInactive: (input: { groupId: string; userId: string; now: Date }) => eventService.releaseSeatsOf(input) };
  const groupService = createGroupService({ repo: groupRepo, moderationRepo, notificationService, homeInvalidator, memberInactivity });
  const projectService = createProjectService({ groupRepo, projectRepo, sujetRepo, homeInvalidator });
  const sujetService = createSujetService({ groupRepo, projectRepo, sujetRepo, homeInvalidator });
  const argumentService = createArgumentService({ groupRepo, sujetRepo, argumentRepo, moderationRepo, notificationService, realtime });
  const questionService = createQuestionService({ groupRepo, sujetRepo, questionRepo, moderationRepo });
  const problemeService = createProblemeService({ groupRepo, sujetRepo, problemeRepo, moderationRepo });
  const choixService = createChoixService({ groupRepo, sujetRepo, choixRepo, moderationRepo });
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
    notificationService,
    homeInvalidator,
  });
  const voteFinalService = createVoteFinalService({ groupRepo, sujetRepo, voteFinalRepo, compteRenduRepo, homeInvalidator });
  const realisationService = createRealisationService({ groupRepo, sujetRepo, realisationRepo, notificationService, homeInvalidator });
  const moderationService = createModerationService({ groupRepo, sujetRepo, argumentRepo, moderationRepo, notificationService, memberInactivity });
  const homeService = createHomeService({ homeRepo, groupRepo, projectRepo });
  const pinService = createPinService({ groupRepo, pinRepo });
  const announcementService = createAnnouncementService({
    groupRepo,
    projectRepo,
    announcementRepo,
    authRepo,
    notificationService,
    homeInvalidator,
    scheduler: createPgBossAnnouncementScheduler(boss),
    moderationRepo,
  });
  // Publication différée (tâche à l'heure) + filet périodique toutes les 5 minutes.
  await registerAnnouncementWorkers(boss, announcementService);

  await registerEventWorkers(boss, eventNotifier, { inactiveSeats: eventService });

  // Tranche 11 : sondages (publication, rappel 24 h avant, résultats à la clôture) + filet périodique.
  const pollNotifier = createPollNotifier({
    groupRepo,
    pollRepo,
    notificationService,
    homeInvalidator,
    scheduler: createPgBossPollScheduler(boss),
    moderationRepo,
  });
  const pollService = createPollService({
    groupRepo,
    projectRepo,
    pollRepo,
    authRepo,
    notifier: pollNotifier,
    homeInvalidator,
    sujetService,
    eventService,
    resultsCacheMs: 3000,
  });
  await registerPollWorkers(boss, pollNotifier);
  await registerVoteFinalWorkers(boss, { voteFinalService, voteFinalRepo });

  // Tranche 12 : liens publics et invitations des personnes extérieures (envoi différé, effacement J+30, balayage).
  const externalAccess = createExternalAccessService({
    repo: externalAccessRepo,
    groupRepo,
    projectRepo,
    authRepo,
    moderationRepo,
    notificationService,
    announcementRepo,
    eventRepo,
    pollRepo,
    pollOptions: pollRepo,
    keys: { current: env.publicTokenKey, previous: env.publicTokenKeyPrevious },
    optOutKey: env.emailOptOutKey,
    apiBaseUrl: env.apiPublicUrl,
    mailSender: createExternalMailSender(),
    scheduler: createPgBossExternalAccessScheduler(boss),
    groupJoin: groupService,
    webBaseUrl: env.webBaseUrl,
  });
  await registerExternalAccessWorkers(boss, externalAccess);

  const sessionService = createSessionService({ repo: createPrismaSessionRepo(prisma), serverKey: env.sessionSecret });
  // Hygiène : sessions expirées / révoquées depuis plus de 30 jours (sans effet sur les sessions actives).
  void registerSessionWorkers(boss, sessionService).catch((err: unknown) => console.error("[sessions] planification de la purge impossible", err instanceof Error ? err.name : "erreur"));
  sessionService.purgeStale(new Date()).catch((err: unknown) => console.error("[sessions] purge impossible", err instanceof Error ? err.name : "erreur"));

  const directMail = createDirectMailSender();
  const dataExportService = createDataExportService({
    repo: createPrismaExportRepo(prisma),
    collector: createPrismaExportCollector(prisma),
    authRepo,
    mail: directMail,
    scheduler: createPgBossExportScheduler(boss),
    serverKey: env.authSecret,
    webBaseUrl: env.webBaseUrl,
  });
  const deletionGuard = createDeletionGuard({ lookup: async (id) => (await authRepo.findUserById(id))?.deletionRequestedAt != null });
  const accountDeletionService = createAccountDeletionService({
    repo: createPrismaAccountDeletionRepo(prisma),
    authRepo,
    sessionService,
    mail: directMail,
    notificationService,
    memberInactivity,
    onStateChanged: (userId) => {
      deletionGuard.invalidate(userId);
      closeUserStreams(userId);
    },
  });
  const emailChangeService = createEmailChangeService({ repo: createPrismaEmailChangeRepo(prisma), authRepo, mail: directMail, serverKey: env.authSecret, sessions: sessionService });
  const deviceAlertService = createDeviceAlertService({ repo: createPrismaKnownDeviceRepo(prisma), authRepo, mail: directMail, serverKey: env.sessionSecret });
  // Balayage planifie : la SUPPRESSION DES COMPTES d'abord (obligation legale), puis les exports, puis les purges ; chaque etape est isolee.
  await registerAccountWorkers(boss, {
    exports: dataExportService,
    sweepSteps: [
      { label: "suppression des comptes", run: (now) => accountDeletionService.sweep(now) },
      { label: "exports de donnees", run: (now) => dataExportService.sweep(now) },
      { label: "changements d'adresse expires", run: (now) => emailChangeService.purgeExpired(now) },
      { label: "demandes de connexion expirees", run: (now) => purgeExpiredAuthRequests(prisma, now) },
    ],
  });
  const app = createApp({
    authService,
    sessionService,
    groupService,
    profileService: createProfileService({ authRepo, groupRepo }),
    emailChangeService,
    deviceAlertService,
    dataExportService,
    accountDeletionService,
    deletionGuard,
    creatorStepsService: createCreatorStepsService({ groupRepo, repo: createPrismaCreatorStepsRepo(prisma) }),
    preferencesService: createPreferencesService({ repo: createPrismaPreferencesRepo(prisma) }),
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
  });

  serve({ fetch: app.fetch, port: env.port }, (info) => {
    console.log(`[api] Laccord API à l'écoute sur http://localhost:${info.port}`);
    console.log(`[api] Contrat OpenAPI : http://localhost:${info.port}/openapi.json`);
    console.log(`[api] MAIL_DRIVER=${env.mailDriver} (les e-mails apparaissent dans ces logs)`);
  });

  async function shutdown() {
    await realtimeListener.stop();
    await realtime.close();
    await boss.stop();
    await jobPool.end();
    await prisma.$disconnect();
    process.exit(0);
  }
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("[api] Échec du démarrage :", err);
  process.exit(1);
});
