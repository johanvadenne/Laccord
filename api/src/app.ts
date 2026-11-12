import { API_VERSION } from "./apiVersion";
import { OpenAPIHono } from "@hono/zod-openapi";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { logger } from "hono/logger";
import type { ArgumentService } from "./domain/argumentService";
import type { AnnouncementService } from "./domain/announcementService";
import type { AuthService } from "./domain/authService";
import type { SessionService } from "./domain/sessionService";
import type { ChoixService } from "./domain/choixService";
import type { CompteRenduService } from "./domain/compteRenduService";
import type { EventService } from "./domain/eventService";
import type { ExternalAccessService } from "./domain/externalAccessService";
import type { GroupService } from "./domain/groupService";
import type { HomeService } from "./domain/homeService";
import type { ModerationService } from "./domain/moderationService";
import type { NotificationService } from "./domain/notificationService";
import type { PollService } from "./domain/pollService";
import type { PinService } from "./domain/pinService";
import type { MemberCardService } from "./domain/memberCardService";
import type { AccountDeletionService } from "./domain/accountDeletionService";
import type { CreatorStepsService } from "./domain/creatorStepsService";
import type { DataExportService } from "./domain/dataExportService";
import type { DeviceAlertService } from "./domain/deviceAlertService";
import type { EmailChangeService } from "./domain/emailChangeService";
import type { PreferencesService } from "./domain/preferencesService";
import type { ProfileService } from "./domain/profileService";
import type { PointAccordService } from "./domain/pointAccordService";
import type { ProblemeService } from "./domain/problemeService";
import type { ProjectService } from "./domain/projectService";
import type { QuestionService } from "./domain/questionService";
import type { RealisationService } from "./domain/realisationService";
import type { AuthRepository, GroupRepository, ProjectRepository } from "./domain/repositories";
import type { SujetService } from "./domain/sujetService";
import type { VoteFinalService } from "./domain/voteFinalService";
import { hasStorageUnsafeChars, jsonHasStorageUnsafeChars } from "./domain/textSafety";
import { env } from "./env";
import type { DeletionGuard } from "./lib/deletionGuard";
import { SeatLockBusyError } from "./lib/keyedQueue";
import { createClientIpResolver } from "./middleware/clientIp";
import { createAuthRateLimiter, type AuthRateLimiter } from "./middleware/authRateLimit";
import { createPublicRateLimiter, type PublicRateLimiter } from "./middleware/publicRateLimit";
import { createAttachSession } from "./middleware/session";
import { registerAnnouncementRoutes } from "./routes/announcements";
import { registerArgumentRoutes } from "./routes/arguments";
import { registerAuthRoutes } from "./routes/auth";
import { registerChoixRoutes } from "./routes/choix";
import { registerCompteRenduRoutes } from "./routes/compteRendu";
import { registerEventRoutes } from "./routes/events";
import { registerExternalAccessRoutes } from "./routes/externalAccess";
import { registerGroupRoutes } from "./routes/groups";
import { registerHomeRoutes } from "./routes/home";
import { registerMeRoute } from "./routes/me";
import { registerModerationRoutes } from "./routes/moderation";
import { registerNotificationRoutes } from "./routes/notifications";
import { registerMemberCardRoutes } from "./routes/memberCard";
import { registerAccountDeletionRoutes } from "./routes/accountDeletion";
import { registerCreatorStepsRoutes } from "./routes/creatorSteps";
import { registerDataExportRoutes } from "./routes/dataExport";
import { registerEmailChangeRoutes } from "./routes/emailChange";
import { registerPreferencesRoutes } from "./routes/preferences";
import { registerProfileRoutes } from "./routes/profile";
import { registerPollRoutes } from "./routes/polls";
import { registerPointAccordRoutes } from "./routes/pointsAccord";
import { registerRealtimeRoutes } from "./routes/realtime";
import { registerProblemeRoutes } from "./routes/problemes";
import { registerProjectRoutes } from "./routes/projects";
import { registerQuestionRoutes } from "./routes/questions";
import { registerRealisationRoutes } from "./routes/realisation";
import { registerSujetRoutes } from "./routes/sujets";
import { registerVoteFinalRoutes } from "./routes/voteFinal";
import type { AppEnv } from "./types";

export interface AppDependencies {
  authService: AuthService;
  /** Tranche 14 : sessions serveur révocables (cookie = jeton de session). */
  sessionService: SessionService;
  groupService: GroupService;
  /** Tranche 15 : nom principal et nom par groupe. */
  profileService: ProfileService;
  /** Tranche 15 : fiche d'un membre. */
  memberCardService: MemberCardService;
  /** Tranche 15 : préférences d'affichage et découverte. */
  preferencesService: PreferencesService;
  /** Tranche 15 : changement d'adresse e-mail et alerte d'appareil inconnu. */
  emailChangeService: EmailChangeService;
  deviceAlertService: DeviceAlertService;
  /** Tranche 15 : export des données personnelles. */
  dataExportService: DataExportService;
  /** Tranche 15 : suppression du compte (30 jours, annulable). */
  accountDeletionService: AccountDeletionService;
  /** Tranche 15 : étapes du créateur d'un groupe. */
  creatorStepsService: CreatorStepsService;
  authRepo: AuthRepository;
  groupRepo: GroupRepository;
  projectService: ProjectService;
  projectRepo: ProjectRepository;
  sujetService: SujetService;
  argumentService: ArgumentService;
  questionService: QuestionService;
  problemeService: ProblemeService;
  choixService: ChoixService;
  pointAccordService: PointAccordService;
  compteRenduService: CompteRenduService;
  voteFinalService: VoteFinalService;
  realisationService: RealisationService;
  moderationService: ModerationService;
  notificationService: NotificationService;
  homeService: HomeService;
  pinService: PinService;
  announcementService: AnnouncementService;
  eventService: EventService;
  pollService: PollService;
  /** Tranche 12 : liens publics et invitations des personnes extérieures. */
  externalAccess: ExternalAccessService;
  /** Tranche 15 : état « suppression demandée » des sessions (défaut : aucun contrôle, utilisé par les tests ciblés). */
  deletionGuard?: DeletionGuard;
  /** Limiteur de débit des routes publiques (défaut : réseaux de confiance de l'environnement). */
  publicRateLimiter?: PublicRateLimiter;
  /** Limites par IP des routes de connexion (force brute) ; défaut : réseaux de confiance de l'environnement. */
  authRateLimiter?: AuthRateLimiter;
  /** Intervalle de battement du flux SSE (défaut 25 s ; réduit dans les tests). */
  realtimeHeartbeatMs?: number;
  /** Durée plancher des réponses neutres (défaut 40 ms ; 0 dans les tests). */
  neutralMinMs?: number;
}

/** Borne de tous les corps de requête JSON de l'API (octets). */
export const MAX_REQUEST_BODY_BYTES = 256 * 1024;

export function createApp(deps: AppDependencies): OpenAPIHono<AppEnv> {
  // Validation commune : un corps/paramètre invalide répond 400 typée (jamais le corps d'erreur Zod brut).
  const app = new OpenAPIHono<AppEnv>({
    defaultHook: (result, c) => {
      if (result.success) return;
      const fields = result.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }));
      const names = [...new Set(fields.map((f) => f.path).filter((p) => p.length > 0))];
      const message = names.length > 0 ? `Champs invalides : ${names.join(", ")}.` : "La requête est invalide.";
      return c.json({ error: "INVALID_INPUT", message, fields }, 400);
    },
  });

  // Liste explicite des origines autorisées (jamais de reflet de l'origine
  // entrante) : seul le front-end officiel (env.webBaseUrl) peut envoyer des
  // requêtes avec identifiants (cookies de session).
  const allowedOrigins = new Set([env.webBaseUrl]);

  app.use(logger());
  app.use(
    "*",
    cors({
      origin: (origin) => (origin && allowedOrigins.has(origin) ? origin : undefined),
      credentials: true,
    }),
  );
  // Taille maximale d'un corps de requête, toutes routes (tranche 14, audit des dépendances : validation Zod de très grandes collections
  // = consommation mémoire ; la borne de 256 Ko sur le corps borne aussi toute collection validée). Les routes publiques ont une borne plus stricte.
  app.use("*", bodyLimit({ maxSize: MAX_REQUEST_BODY_BYTES, onError: (c) => c.json({ error: "PAYLOAD_TOO_LARGE", message: "La requête est trop volumineuse." }, 413) }));
  // Garde GLOBALE des identifiants de chemin et des parametres de requete (tranche 15) : un octet NUL (%00) ou un substitut isole dans l'URL
  // (identifiant, filtre...) ferait echouer la base (500). Reponse 400 typee, avant toute route, pour TOUTES les routes.
  app.use("*", async (c, next) => {
    const url = new URL(c.req.url);
    const decode = (value: string): string | null => {
      try {
        return decodeURIComponent(value.replace(/[+]/g, " "));
      } catch {
        return null; // pourcentage mal forme : laisse la route repondre (404/400 habituels)
      }
    };
    const parts = [...url.pathname.split("/"), ...[...url.searchParams.entries()].flat()];
    for (const part of parts) {
      const decoded = decode(part);
      // Un segment qu'on ne sait pas decoder (UTF-8 invalide) est refuse s'il contient quand meme un %00.
      if ((decoded !== null && hasStorageUnsafeChars(decoded)) || (decoded === null && /%00/i.test(part))) {
        return c.json({ error: "INVALID_INPUT", message: "L'adresse contient un caractère non autorisé (caractère nul ou séquence Unicode invalide)." }, 400);
      }
    }
    await next();
  });
  // Garde GLOBALE des textes libres (tranche 14) : U+0000 ou un substitut isole, n'importe où dans un corps JSON, donne une 400 typée (jamais une
  // 500 de la base, ni une donnée empoisonnée qui bloquerait plus tard un scellement). Les règles plus strictes par champ restent en place.
  app.use("*", async (c, next) => {
    const method = c.req.method;
    if ((method === "POST" || method === "PUT" || method === "PATCH") && (c.req.header("content-type") ?? "").includes("json")) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(await c.req.raw.clone().text());
      } catch {
        parsed = undefined; // JSON mal forme : la validation de la route répond 400 elle-même
      }
      if (parsed !== undefined && jsonHasStorageUnsafeChars(parsed)) {
        return c.json({ error: "INVALID_INPUT", message: "Le texte contient un caractère non autorisé (caractère nul ou séquence Unicode invalide)." }, 400);
      }
    }
    await next();
  });
  app.use("*", createAttachSession(deps.sessionService, { deletionGuard: deps.deletionGuard }));
  app.use("/auth/*", deps.authRateLimiter ?? createAuthRateLimiter({ resolveIp: createClientIpResolver(env.trustedProxyCidrs) }));

  app.get("/health", (c) => c.json({ status: "ok" }));

  registerAuthRoutes(app, { authService: deps.authService, sessionService: deps.sessionService, authRepo: deps.authRepo, deviceAlertService: deps.deviceAlertService });
  registerGroupRoutes(app, { groupService: deps.groupService, authRepo: deps.authRepo, groupRepo: deps.groupRepo });
  registerProfileRoutes(app, { profileService: deps.profileService, groupService: deps.groupService });
  registerMemberCardRoutes(app, { memberCardService: deps.memberCardService });
  registerPreferencesRoutes(app, { preferencesService: deps.preferencesService });
  registerEmailChangeRoutes(app, { emailChangeService: deps.emailChangeService });
  registerAccountDeletionRoutes(app, { accountDeletionService: deps.accountDeletionService });
  registerCreatorStepsRoutes(app, { creatorStepsService: deps.creatorStepsService });
  registerMeRoute(app, { authRepo: deps.authRepo, groupRepo: deps.groupRepo, preferencesService: deps.preferencesService });
  registerProjectRoutes(app, { projectService: deps.projectService, homeService: deps.homeService });
  registerHomeRoutes(app, { homeService: deps.homeService, pinService: deps.pinService });
  registerSujetRoutes(app, { sujetService: deps.sujetService, projectRepo: deps.projectRepo });
  registerArgumentRoutes(app, { argumentService: deps.argumentService });
  registerQuestionRoutes(app, { questionService: deps.questionService });
  registerProblemeRoutes(app, { problemeService: deps.problemeService });
  registerChoixRoutes(app, { choixService: deps.choixService });
  registerPointAccordRoutes(app, { pointAccordService: deps.pointAccordService });
  registerCompteRenduRoutes(app, { compteRenduService: deps.compteRenduService });
  registerVoteFinalRoutes(app, { voteFinalService: deps.voteFinalService });
  registerRealisationRoutes(app, { realisationService: deps.realisationService });
  registerModerationRoutes(app, { moderationService: deps.moderationService, authRepo: deps.authRepo });
  registerNotificationRoutes(app, { notificationService: deps.notificationService });
  registerAnnouncementRoutes(app, { announcementService: deps.announcementService });
  registerEventRoutes(app, { eventService: deps.eventService, webBaseUrl: env.webBaseUrl });
  registerPollRoutes(app, { pollService: deps.pollService });
  registerExternalAccessRoutes(app, {
    externalAccess: deps.externalAccess,
    publicLimiter: deps.publicRateLimiter ?? createPublicRateLimiter({ resolveIp: createClientIpResolver(env.trustedProxyCidrs) }),
    neutralMinMs: deps.neutralMinMs,
  });
  // Après les routes d'accès extérieur : le limiteur et les en-têtes de /public/* s'appliquent au téléchargement par jeton.
  registerDataExportRoutes(app, { dataExportService: deps.dataExportService });
  registerRealtimeRoutes(app, { sessionService: deps.sessionService, heartbeatMs: deps.realtimeHeartbeatMs });

  app.doc("/openapi.json", {
    openapi: "3.0.0",
    info: {
      title: "Laccord API",
      version: API_VERSION,
      description:
        "Authentification, groupes, Projet (clôture, lecture seule), Sujet, Argument, Question, Problème à résoudre, Choix à faire, Points d'accord, Relecture, Compte rendu, Vote final, Réalisation, Modération et anonymat, Notifications et temps réel, Accueil et groupes épinglés, Annonces et bloc « À la une », Événements et agenda, Sondages rapides, Accès des personnes extérieures (liens publics en lecture seule, invitations personnelles).",
    },
  });

  app.onError((err, c) => {
    // Rafale sur un même événement : réessayer dans un instant (DB-M2), pas une panne.
    if (err instanceof SeatLockBusyError) {
      c.header("Retry-After", "2");
      return c.json({ error: "BUSY", message: "Cet événement reçoit beaucoup de réponses en ce moment. Réessayez dans quelques secondes." }, 503);
    }
    // Tranche 17 : verrou de groupe tenu longtemps par une autre opération (ex. anonymisation d'un compte) : la transaction expire (P2028).
    // Ce n'est pas une panne : réessayer dans un instant.
    if (typeof err === "object" && err !== null && "code" in err && err.code === "P2028") {
      c.header("Retry-After", "2");
      return c.json({ error: "BUSY", message: "Une autre opération est en cours sur ce groupe. Réessayez dans quelques secondes." }, 503);
    }
    if (err instanceof HTTPException && err.status === 400) {
      return c.json({ error: "INVALID_JSON", message: "Le corps de la requête n'est pas un JSON valide." }, 400);
    }
    if (err instanceof HTTPException && err.status === 413) {
      return c.json({ error: "PAYLOAD_TOO_LARGE", message: "La requête est trop volumineuse." }, 413);
    }
    // eslint-disable-next-line no-console
    console.error(err);
    return c.json({ error: "INTERNAL_ERROR", message: "Une erreur est survenue." }, 500);
  });

  app.notFound((c) => c.json({ error: "NOT_FOUND", message: "Route inconnue." }, 404));

  return app;
}
