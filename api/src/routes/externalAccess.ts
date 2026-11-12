import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import type { MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import {
  createPublicLinkBodySchema,
  createPublicLinkResponseSchema,
  erasedResponseSchema,
  invitationSummarySchema,
  invitationsListResponseSchema,
  invitationViewSchema,
  inviteBodySchema,
  joinFromLinkBodySchema,
  joinFromLinkResponseSchema,
  listByTargetQuerySchema,
  externalTotalsResponseSchema,
  optOutDoneResponseSchema,
  optOutInfoResponseSchema,
  publicLinkSummarySchema,
  publicLinkViewSchema,
  publicLinksListResponseSchema,
  respondInvitationBodySchema,
} from "../contractExternal";
import { errorResponseSchema, safeString } from "../contract";
import {
  UNAVAILABLE,
  type CreateLinkError,
  type DisableLinkError,
  type ExternalAccessService,
  type InvitationSummary,
  type InvitationView,
  type InviteError,
  type JoinFromLinkError,
  type LinkManageError,
  type PublicLinkSummary,
  type PublicLinkView,
  type RespondInvitationError,
  type RevokeInvitationError,
} from "../domain/externalAccessService";
import { NEUTRAL_UNAVAILABLE_MESSAGE } from "../domain/externalAccessLifecycle";
import { getAuthedUserId, requireAuth } from "../middleware/session";
import { ACCESS_TOKEN_HEADER, type PublicRateLimiter } from "../middleware/publicRateLimit";
import { createUserRateLimiter } from "../middleware/userRateLimit";
import type { AppEnv } from "../types";

const iso = (d: Date | null) => d?.toISOString() ?? null;

function errorResponse(description: string) {
  return { content: { "application/json": { schema: errorResponseSchema } }, description };
}

/** Table exhaustive : ajouter un code d'erreur au domaine casse la compilation tant qu'il n'a pas de statut HTTP. */
const MANAGE_STATUS = {
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  INVALID_INPUT: 400,
  PROJECT_CLOSED: 403,
  ELEMENT_ENDED: 409,
  TOO_NEW: 403,
  TOO_MANY_LINKS: 429,
  TOO_MANY_INVITATIONS: 429,
  REFUSED: 409,
  ALREADY_DISABLED: 409,
  ALREADY_REVOKED: 409,
} as const satisfies Record<LinkManageError | CreateLinkError | DisableLinkError | InviteError | RevokeInvitationError, 400 | 403 | 404 | 409 | 429>;

function manageStatus<E extends keyof typeof MANAGE_STATUS>(error: E): (typeof MANAGE_STATUS)[E] {
  return MANAGE_STATUS[error];
}

/** Erreurs des routes PUBLIQUES hors « jeton indisponible » (traité à part : même réponse pour tous les cas). */
const PUBLIC_STATUS = {
  INVALID_INPUT: 400,
  OPTION_NOT_FOUND: 400,
  MULTIPLE_NOT_ALLOWED: 400,
  PROJECT_CLOSED: 409,
  RESPONSES_CLOSED: 409,
  SUSPENDED: 403,
  EXCLUDED: 403,
  REQUEST_REFUSED: 409,
  TOO_MANY_REQUESTS: 429,
} as const satisfies Record<Exclude<RespondInvitationError | JoinFromLinkError, typeof UNAVAILABLE>, 400 | 403 | 409 | 429>;

function publicStatus<E extends keyof typeof PUBLIC_STATUS>(error: E): (typeof PUBLIC_STATUS)[E] {
  return PUBLIC_STATUS[error];
}

export function toPublicLinkSummary(l: PublicLinkSummary) {
  return { id: l.id, cible: l.targetType, cibleId: l.targetId, statut: l.statut, expiresAt: iso(l.expiresAt), createdAt: l.createdAt.toISOString(), disabledAt: iso(l.disabledAt) };
}

export function toInvitationSummary(i: InvitationSummary) {
  return {
    id: i.id,
    cible: i.targetType,
    cibleId: i.targetId,
    email: i.email,
    nom: i.displayName,
    statut: i.statut,
    envoi: i.mail,
    createdAt: i.createdAt.toISOString(),
    expireAt: i.expiresAt.toISOString(),
    aRepondu: i.aRepondu,
    reponse: i.reponse,
    choix: i.choix ? i.choix.map((l) => ({ optionId: l.optionId, valeur: l.value })) : null,
    exterieur: true as const,
  };
}

export function toPublicLinkView(v: PublicLinkView) {
  return {
    type: v.kind,
    groupe: v.groupName,
    titre: v.titre,
    texte: v.texte,
    niveau: v.niveau,
    publieLe: iso(v.publishedAt),
    categorie: v.categorie,
    debut: iso(v.startsAt),
    fin: iso(v.endsAt),
    lieu: v.lieu,
    statut: v.statut,
  };
}

export function toInvitationView(v: InvitationView) {
  return {
    type: v.kind,
    groupe: v.groupName,
    invitePar: v.inviterName,
    nom: v.recipientName,
    evenement: v.event
      ? {
          titre: v.event.titre,
          description: v.event.description,
          categorie: v.event.categorie,
          debut: v.event.startsAt.toISOString(),
          fin: iso(v.event.endsAt),
          lieu: v.event.lieu,
          statut: v.event.statut,
          peutRepondre: v.event.canRespond,
          reponseAvant: v.event.closesAt.toISOString(),
          personnesMax: v.event.personnesMax,
          reponse: v.event.reponse,
        }
      : null,
    sondage: v.poll
      ? {
          question: v.poll.question,
          format: v.poll.format,
          multiple: v.poll.multiple,
          anonyme: v.poll.anonyme,
          fin: v.poll.endsAt.toISOString(),
          options: v.poll.options.map((o) => ({ id: o.id, position: o.position, label: o.label, debut: iso(o.startsAt), fin: iso(o.endsAt) })),
          peutRepondre: v.poll.canRespond,
          aRepondu: v.poll.aRepondu,
          reponses: v.poll.reponses ? v.poll.reponses.map((l) => ({ optionId: l.optionId, valeur: l.value })) : null,
        }
      : null,
  };
}

/**
 * Les routes publiques ne renvoient JAMAIS rien de cachable ni d'indexable, et n'envoient aucun `Referer` : les réponses portent
 * `Cache-Control: no-store`, `X-Robots-Tag` et `Referrer-Policy`.
 */
const publicHeaders: MiddlewareHandler = async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
  c.header("X-Robots-Tag", "noindex, nofollow");
  c.header("Referrer-Policy", "no-referrer");
  c.header("X-Content-Type-Options", "nosniff");
};

/**
 * Durée minimale d'une réponse neutre : le temps de réponse ne distingue pas un jeton inconnu d'un jeton expiré ou désactivé (ces cas font
 * plus de requêtes SQL que l'inconnu : le plancher doit les dépasser largement, y compris sous charge) ; une gigue aléatoire brouille ce
 * qui resterait. Même plancher pour les routes qui répondent toujours « 200 » (suppression, opposition).
 */
const NEUTRAL_MIN_MS = 150;
const NEUTRAL_JITTER_MS = 30;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface ExternalAccessRouteDeps {
  externalAccess: ExternalAccessService;
  /** Limiteur de débit des routes publiques (IP, jeton, échecs). */
  publicLimiter: PublicRateLimiter;
  /** Limite par utilisateur des routes d'organisation. */
  managePerMinute?: number;
  now?: () => number;
  /** Durée minimale d'une réponse neutre (0 en test). */
  neutralMinMs?: number;
  /** Gigue aléatoire ajoutée au plancher (0 en test). */
  neutralJitterMs?: number;
}

export function registerExternalAccessRoutes(app: OpenAPIHono<AppEnv>, deps: ExternalAccessRouteDeps) {
  const { externalAccess, publicLimiter } = deps;
  const neutralMin = deps.neutralMinMs ?? NEUTRAL_MIN_MS;
  const neutralJitter = deps.neutralJitterMs ?? (deps.neutralMinMs === undefined ? NEUTRAL_JITTER_MS : 0);
  const manageLimiter = createUserRateLimiter({ max: deps.managePerMinute ?? 60, windowMs: 60_000, now: deps.now });

  // Ordre : limiteur (avant tout travail), puis en-têtes. Le limiteur répond lui-même aux dépassements (429).
  app.use("/public/*", publicHeaders);
  app.use("/public/*", publicLimiter);
  // Corps volumineux refusés avant toute lecture (routes ouvertes à tous) : une réponse, une adresse ou un jeton tiennent en quelques centaines d'octets.
  const tooLarge = bodyLimit({
    maxSize: 16 * 1024,
    onError: (c) => c.json({ error: "PAYLOAD_TOO_LARGE", message: "La requête est trop volumineuse." }, 413),
  });
  app.use("/public/*", tooLarge);
  app.use("/acces-exterieur/*", tooLarge);

  const NEUTRAL_BODY = { error: "LINK_UNAVAILABLE", message: NEUTRAL_UNAVAILABLE_MESSAGE } as const;
  /** Réponse neutre UNIQUE : même code, même corps, durée plancher identique, pour tous les jetons indisponibles. */
  async function neutral(startedAt: number): Promise<{ status: 404; body: typeof NEUTRAL_BODY }> {
    await pad(startedAt);
    return { status: 404, body: NEUTRAL_BODY };
  }

  /** Plancher de durée puis gigue : toutes les issues d'une route publique (neutre ou « toujours 200 ») prennent le même temps. */
  async function pad(startedAt: number): Promise<void> {
    const elapsed = Date.now() - startedAt;
    if (elapsed < neutralMin) await sleep(neutralMin - elapsed);
    if (neutralJitter > 0) await sleep(Math.floor(Math.random() * neutralJitter));
  }

  const tokenOf = (header: string | undefined): string => (header ?? "").slice(0, 512);
  // Aucune longueur maximale ICI : un jeton demesure est simplement tronque (tokenOf) puis traite comme un inconnu (404 neutre), pas un 400.
  const tokenHeaderSchema = z.object({ [ACCESS_TOKEN_HEADER]: z.string().optional() });
  const neutralResponse = {
    content: { "application/json": { schema: z.object({ error: z.literal("LINK_UNAVAILABLE"), message: z.string() }) } },
    description: "Lien indisponible : inconnu, expiré, désactivé ou remplacé (toujours la même réponse).",
  };

  // =================================================================================== Organisateurs (authentifiés)
  app.openapi(
    createRoute({
      method: "post",
      path: "/acces-exterieur/liens",
      tags: ["acces-exterieur"],
      summary:
        "Crée un lien public en LECTURE SEULE vers une annonce ou un événement (administrateur ou modérateur actif). Le jeton n'est renvoyé qu'ici, une seule fois ; seule son empreinte est conservée",
      middleware: [requireAuth, manageLimiter] as const,
      request: { body: { content: { "application/json": { schema: createPublicLinkBodySchema } } } },
      responses: {
        201: { content: { "application/json": { schema: createPublicLinkResponseSchema } }, description: "Lien créé (jeton affiché une seule fois)." },
        400: errorResponse("Entrée invalide (élément non partageable, expiration passée ou au-delà d'un an)."),
        401: errorResponse("Session requise."),
        403: errorResponse("Droit insuffisant."),
        404: errorResponse("Élément introuvable."),
        429: errorResponse("Trop de liens actifs pour cet élément (TOO_MANY_LINKS)."),
      },
    }),
    async (c) => {
      const body = c.req.valid("json");
      const result = await externalAccess.createLink({
        requestingUserId: getAuthedUserId(c),
        targetType: body.cible,
        targetId: body.cibleId,
        expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, manageStatus(result.error));
      c.header("Cache-Control", "no-store");
      return c.json({ ...toPublicLinkSummary(result.value.link), token: result.value.token, url: result.value.url }, 201);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/acces-exterieur/liens",
      tags: ["acces-exterieur"],
      summary: "Liste les liens publics d'un élément (statut, expiration) : jamais le jeton ni son empreinte",
      middleware: [requireAuth] as const,
      request: { query: listByTargetQuerySchema },
      responses: {
        200: { content: { "application/json": { schema: publicLinksListResponseSchema } }, description: "Liens de l'élément." },
        400: errorResponse("Type d'élément inconnu."),
        401: errorResponse("Session requise."),
        403: errorResponse("Droit insuffisant."),
        404: errorResponse("Élément introuvable."),
      },
    }),
    async (c) => {
      const q = c.req.valid("query");
      if (q.cible !== "ANNONCE" && q.cible !== "EVENEMENT") return c.json({ error: "INVALID_INPUT", message: "Type d'élément inconnu." }, 400);
      const result = await externalAccess.listLinks({ requestingUserId: getAuthedUserId(c), targetType: q.cible, targetId: q.cibleId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, manageStatus(result.error));
      c.header("Cache-Control", "no-store");
      return c.json(result.value.map(toPublicLinkSummary), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/acces-exterieur/liens/{linkId}/desactiver",
      tags: ["acces-exterieur"],
      summary: "Désactive un lien public (inscrit au journal de modération) ; le lien répond ensuite comme un lien inconnu",
      middleware: [requireAuth, manageLimiter] as const,
      request: { params: z.object({ linkId: safeString(1, 64) }) },
      responses: {
        200: { content: { "application/json": { schema: publicLinkSummarySchema } }, description: "Lien désactivé." },
        401: errorResponse("Session requise."),
        403: errorResponse("Droit insuffisant."),
        404: errorResponse("Lien introuvable."),
        409: errorResponse("Lien déjà désactivé."),
      },
    }),
    async (c) => {
      const { linkId } = c.req.valid("param");
      const result = await externalAccess.disableLink({ requestingUserId: getAuthedUserId(c), linkId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, manageStatus(result.error));
      return c.json(toPublicLinkSummary(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/acces-exterieur/totaux",
      tags: ["acces-exterieur"],
      summary: "Totaux des invités extérieurs d'un événement ou d'un sondage (réponses vivantes + totaux anonymes conservés après l'effacement des données). Organisateurs de l'élément",
      middleware: [requireAuth] as const,
      request: { query: listByTargetQuerySchema },
      responses: {
        200: { content: { "application/json": { schema: externalTotalsResponseSchema } }, description: "Totaux." },
        400: errorResponse("Type d'élément inconnu."),
        401: errorResponse("Session requise."),
        403: errorResponse("Droit insuffisant."),
        404: errorResponse("Élément introuvable."),
      },
    }),
    async (c) => {
      const q = c.req.valid("query");
      if (q.cible !== "EVENEMENT" && q.cible !== "SONDAGE") return c.json({ error: "INVALID_INPUT", message: "Type d'élément inconnu." }, 400);
      const result = await externalAccess.externalTotals({ requestingUserId: getAuthedUserId(c), targetType: q.cible, targetId: q.cibleId, now: new Date() });
      if (!result.ok) return result.error === "FORBIDDEN" ? c.json({ error: result.error, message: result.message }, 403) : c.json({ error: result.error, message: result.message }, 404);
      return c.json({ lignes: result.value.lignes.map((l) => ({ reponse: l.kind, repondants: l.repondants, personnes: l.personnes })) }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/acces-exterieur/invitations",
      tags: ["acces-exterieur"],
      summary:
        "Invite UNE personne extérieure (par e-mail) à répondre à un événement ou à un sondage. Une invitation par adresse et par élément : la nouvelle remplace l'ancienne. Administrateur, modérateur ou organisateur de l'événement",
      middleware: [requireAuth, manageLimiter] as const,
      request: { body: { content: { "application/json": { schema: inviteBodySchema } } } },
      responses: {
        201: { content: { "application/json": { schema: invitationSummarySchema } }, description: "Invitation créée (l'e-mail part en différé)." },
        400: errorResponse("Adresse ou nom invalide."),
        401: errorResponse("Session requise."),
        403: errorResponse("Droit insuffisant ; PROJECT_CLOSED si le projet est clos."),
        404: errorResponse("Élément introuvable."),
        409: errorResponse("Élément terminé (ELEMENT_ENDED)."),
        429: errorResponse("Plafond atteint (TOO_MANY_INVITATIONS) : 50 actives par élément, 20 par heure et 40 par jour et par invitant, 100 par jour et par groupe. Les refus qui concernent le DESTINATAIRE (opposition, plafond par adresse ou par domaine) ne sont volontairement pas signalés : la réponse ressemble à un succès."),
      },
    }),
    async (c) => {
      const body = c.req.valid("json");
      const result = await externalAccess.invite({
        requestingUserId: getAuthedUserId(c),
        targetType: body.cible,
        targetId: body.cibleId,
        email: body.email,
        displayName: body.nom ?? null,
        now: new Date(),
      });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, manageStatus(result.error));
      c.header("Cache-Control", "no-store");
      return c.json(toInvitationSummary(result.value), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/acces-exterieur/invitations",
      tags: ["acces-exterieur"],
      summary: "Liste les invitations d'un élément (au plus 200 lignes, les plus récentes d'abord) avec la mention « Invité extérieur » (adresse et réponse réservées aux organisateurs ; jamais le jeton)",
      middleware: [requireAuth] as const,
      request: { query: listByTargetQuerySchema },
      responses: {
        200: { content: { "application/json": { schema: invitationsListResponseSchema } }, description: "Invitations de l'élément." },
        400: errorResponse("Type d'élément inconnu."),
        401: errorResponse("Session requise."),
        403: errorResponse("Droit insuffisant."),
        404: errorResponse("Élément introuvable."),
      },
    }),
    async (c) => {
      const q = c.req.valid("query");
      if (q.cible !== "EVENEMENT" && q.cible !== "SONDAGE") return c.json({ error: "INVALID_INPUT", message: "Type d'élément inconnu." }, 400);
      const result = await externalAccess.listInvitations({ requestingUserId: getAuthedUserId(c), targetType: q.cible, targetId: q.cibleId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, manageStatus(result.error));
      c.header("Cache-Control", "no-store");
      return c.json(result.value.map(toInvitationSummary), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/acces-exterieur/invitations/{invitationId}/revoquer",
      tags: ["acces-exterieur"],
      summary: "Révoque une invitation (le lien cesse de fonctionner, l'adresse est effacée)",
      middleware: [requireAuth, manageLimiter] as const,
      request: { params: z.object({ invitationId: safeString(1, 64) }) },
      responses: {
        200: { content: { "application/json": { schema: invitationSummarySchema } }, description: "Invitation révoquée." },
        401: errorResponse("Session requise."),
        403: errorResponse("Droit insuffisant."),
        404: errorResponse("Invitation introuvable."),
        409: errorResponse("Invitation déjà inactive."),
      },
    }),
    async (c) => {
      const { invitationId } = c.req.valid("param");
      const result = await externalAccess.revokeInvitation({ requestingUserId: getAuthedUserId(c), invitationId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, manageStatus(result.error));
      return c.json(toInvitationSummary(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/acces-exterieur/invitations/{invitationId}/renvoyer",
      tags: ["acces-exterieur"],
      summary: "Renvoie l'invitation : une NOUVELLE invitation (nouveau jeton) remplace l'ancienne, la réponse déjà donnée est conservée",
      middleware: [requireAuth, manageLimiter] as const,
      request: { params: z.object({ invitationId: safeString(1, 64) }) },
      responses: {
        201: { content: { "application/json": { schema: invitationSummarySchema } }, description: "Nouvelle invitation." },
        400: errorResponse("L'invitation ne peut plus être renvoyée."),
        401: errorResponse("Session requise."),
        403: errorResponse("Droit insuffisant."),
        404: errorResponse("Invitation introuvable."),
        409: errorResponse("Élément terminé ou adresse refusée."),
        429: errorResponse("Plafond atteint."),
      },
    }),
    async (c) => {
      const { invitationId } = c.req.valid("param");
      const result = await externalAccess.resendInvitation({ requestingUserId: getAuthedUserId(c), invitationId, now: new Date() });
      if (!result.ok) return c.json({ error: result.error, message: result.message }, manageStatus(result.error));
      return c.json(toInvitationSummary(result.value), 201);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/acces-exterieur/adhesion",
      tags: ["acces-exterieur"],
      summary:
        "Demande à rejoindre le groupe depuis un lien public (statut « en attente », validation par un administrateur). Le jeton voyage dans le corps de la requête",
      middleware: [requireAuth, manageLimiter] as const,
      request: { body: { content: { "application/json": { schema: joinFromLinkBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: joinFromLinkResponseSchema } }, description: "Demande déposée (ou déjà existante)." },
        401: errorResponse("Session requise."),
        403: errorResponse("Adhésion suspendue ou membre exclu."),
        404: neutralResponse,
        409: errorResponse("Demande refusée récemment : nouvelle demande possible dans quelques semaines."),
        429: errorResponse("Trop de demandes d'adhésion par lien public pour ce groupe (par heure)."),
      },
    }),
    async (c) => {
      const started = Date.now();
      const body = c.req.valid("json");
      const result = await externalAccess.joinFromPublicLink({ token: body.token, userId: getAuthedUserId(c), now: new Date() });
      if (!result.ok) {
        if (result.error === UNAVAILABLE) {
          const n = await neutral(started);
          return c.json(n.body, n.status);
        }
        return c.json({ error: result.error, message: result.message }, publicStatus(result.error));
      }
      return c.json({ groupe: result.value.groupName, statut: result.value.statut }, 200);
    },
  );

  // =================================================================================== Personnes extérieures (sans compte)
  app.openapi(
    createRoute({
      method: "get",
      path: "/public/lien",
      tags: ["public"],
      summary: "Lit l'élément d'un lien public (jeton dans l'en-tête X-Access-Token) : titre, texte, date, lieu, statut ; aucun nom, aucun compteur",
      request: { headers: tokenHeaderSchema },
      responses: {
        200: { content: { "application/json": { schema: publicLinkViewSchema } }, description: "L'élément." },
        404: neutralResponse,
        429: errorResponse("Trop de requêtes (Retry-After)."),
      },
    }),
    async (c) => {
      const started = Date.now();
      const result = await externalAccess.readPublicLink({ token: tokenOf(c.req.header(ACCESS_TOKEN_HEADER)), now: new Date() });
      if (!result.ok) {
        const n = await neutral(started);
        return c.json(n.body, n.status);
      }
      return c.json(toPublicLinkView(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/public/invitation",
      tags: ["public"],
      summary: "Lit son invitation (jeton dans l'en-tête X-Access-Token) : l'élément, qui invite, sa réponse actuelle",
      request: { headers: tokenHeaderSchema },
      responses: {
        200: { content: { "application/json": { schema: invitationViewSchema } }, description: "L'invitation." },
        404: neutralResponse,
        429: errorResponse("Trop de requêtes (Retry-After)."),
      },
    }),
    async (c) => {
      const started = Date.now();
      const result = await externalAccess.readInvitation({ token: tokenOf(c.req.header(ACCESS_TOKEN_HEADER)), now: new Date() });
      if (!result.ok) {
        const n = await neutral(started);
        return c.json(n.body, n.status);
      }
      return c.json(toInvitationView(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "put",
      path: "/public/invitation/reponse",
      tags: ["public"],
      summary: "Répond (ou modifie sa réponse) avec le même lien : idempotent, la dernière réponse gagne jusqu'à la clôture ou au début de l'événement",
      request: { headers: tokenHeaderSchema, body: { content: { "application/json": { schema: respondInvitationBodySchema } } } },
      responses: {
        200: { content: { "application/json": { schema: invitationViewSchema } }, description: "Réponse enregistrée." },
        400: errorResponse("Réponse invalide."),
        404: neutralResponse,
        409: errorResponse("Réponses closes (RESPONSES_CLOSED), projet clos (PROJECT_CLOSED)."),
        429: errorResponse("Trop de requêtes (Retry-After)."),
      },
    }),
    async (c) => {
      const started = Date.now();
      const body = c.req.valid("json");
      const result = await externalAccess.respond({
        token: tokenOf(c.req.header(ACCESS_TOKEN_HEADER)),
        now: new Date(),
        event: body.evenement,
        poll: body.sondage?.map((r) => ({ optionId: r.optionId, valeur: r.valeur })),
      });
      if (!result.ok) {
        if (result.error === UNAVAILABLE) {
          const n = await neutral(started);
          return c.json(n.body, n.status);
        }
        return c.json({ error: result.error, message: result.message }, publicStatus(result.error));
      }
      return c.json(toInvitationView(result.value), 200);
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/public/invitation/suppression",
      tags: ["public"],
      summary: "« Supprimer mes données » : efface l'adresse, le nom et la réponse (les totaux sont conservés). Répond TOUJOURS 200 : aucun oracle, le jeton peut être expiré ou révoqué",
      request: { headers: tokenHeaderSchema },
      responses: {
        200: { content: { "application/json": { schema: erasedResponseSchema } }, description: "Demande prise en compte (effet seulement si le jeton désigne une invitation non effacée)." },
        429: errorResponse("Trop de requêtes (Retry-After)."),
      },
    }),
    async (c) => {
      const started = Date.now();
      await externalAccess.eraseMyData({ token: tokenOf(c.req.header(ACCESS_TOKEN_HEADER)), now: new Date() });
      await pad(started);
      return c.json({ effacee: true as const }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/public/opposition",
      tags: ["public"],
      summary: "Page « ne plus m'écrire » : aucune information tirée du jeton (même réponse pour tous). Ne modifie rien",
      request: { headers: tokenHeaderSchema },
      responses: {
        200: { content: { "application/json": { schema: optOutInfoResponseSchema } }, description: "Informations de la page (toujours identiques)." },
        429: errorResponse("Trop de requêtes (Retry-After)."),
      },
    }),
    async (c) => c.json({ groupe: null }, 200),
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/public/opposition",
      tags: ["public"],
      summary: "« Ne plus jamais m'écrire » : l'adresse rejoint la liste d'opposition (effet immédiat), ses invitations sont révoquées et leurs données effacées. Jeton d'opposition dédié (sans durée) ou jeton d'invitation ; répond TOUJOURS 200",
      request: { headers: tokenHeaderSchema },
      responses: {
        200: { content: { "application/json": { schema: optOutDoneResponseSchema } }, description: "Demande prise en compte." },
        429: errorResponse("Trop de requêtes (Retry-After)."),
      },
    }),
    async (c) => {
      const started = Date.now();
      await externalAccess.optOut({ token: tokenOf(c.req.header(ACCESS_TOKEN_HEADER)), now: new Date() });
      await pad(started);
      return c.json({ fait: true as const }, 200);
    },
  );

  const oneClickParams = z.object({ token: z.string() });
  app.openapi(
    createRoute({
      method: "post",
      path: "/public/opposition/un-clic/{token}",
      tags: ["public"],
      summary: "Désinscription en un clic (en-tête List-Unsubscribe-Post, RFC 8058) : le client de messagerie envoie un POST sans session. Jeton d'opposition dédié dans le chemin ; répond TOUJOURS 200",
      request: { params: oneClickParams },
      responses: {
        200: { content: { "application/json": { schema: optOutDoneResponseSchema } }, description: "Demande prise en compte." },
        429: errorResponse("Trop de requêtes (Retry-After)."),
      },
    }),
    async (c) => {
      const started = Date.now();
      await externalAccess.optOut({ token: tokenOf(c.req.valid("param").token), now: new Date() });
      await pad(started);
      return c.json({ fait: true as const }, 200);
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/public/opposition/un-clic/{token}",
      tags: ["public"],
      summary: "Même adresse en GET (aperçu par un client de messagerie) : n'a AUCUN effet",
      request: { params: oneClickParams },
      responses: {
        200: { content: { "application/json": { schema: optOutInfoResponseSchema } }, description: "Informations de la page (toujours identiques)." },
        429: errorResponse("Trop de requêtes (Retry-After)."),
      },
    }),
    async (c) => c.json({ groupe: null }, 200),
  );
}
