import { randomBytes } from "node:crypto";
import { hashSecret } from "../lib/crypto";

/**
 * Sessions COTE SERVEUR, revocables (tranche 14). Le cookie `laccord_session` ne porte plus un identifiant d'utilisateur signe valable
 * 30 jours (impossible a revoquer) mais un JETON aleatoire de 256 bits (`s1.` + base64url) ; seule son empreinte HMAC est stockee.
 *
 *  - deconnexion = revocation immediate (`revokedAt`) : un cookie vole est refuse a la requete suivante ;
 *  - expiration GLISSANTE : 30 jours, renouvelee a l'usage ; `lastSeenAt` n'est ecrit qu'au plus une fois toutes les 10 minutes ;
 *  - ROTATION du jeton toutes les 24 h (comparaison-et-echange : une seule requete gagne) ; l'ancien jeton reste valable 10 minutes
 *    (requetes en vol, reponse perdue) ;
 *  - anciens cookies (identifiant d'utilisateur signe) : acceptes jusqu'a LEGACY_COOKIE_GRACE_END, convertis en session ; voir
 *    doc/sessions.md pour la politique.
 */
export interface SessionRecord {
  id: string;
  userId: string;
  tokenHash: string;
  previousTokenHash: string | null;
  /** Ancien jeton courant déplacé par une ré-émission : reste valable (autre onglet), comme le précédent. */
  olderTokenHash: string | null;
  rotatedAt: Date;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  /** LOGIN, ou LEGACY (conversion d'un ancien cookie : expiration courte, non glissante). */
  origin: "LOGIN" | "LEGACY";
  device: string;
}

export interface SessionRepository {
  create(data: { userId: string; tokenHash: string; device: string; now: Date; expiresAt: Date }): Promise<SessionRecord>;
  /** Sessions créées pour cette personne depuis `since` (plafond de créations par minute). */
  countCreatedSince(userId: string, since: Date): Promise<number>;
  /**
   * Conversion IDEMPOTENTE d'un ancien cookie, atomique par personne : au plus UNE session d'origine LEGACY par (personne, appareil) et par fenêtre ;
   * les requêtes simultanées obtiennent la même (`EXISTING`). `REFUSED` : personne inconnue, grâce terminée, fenêtre fermée ou trop de créations.
   */
  convertLegacy(input: { userId: string; tokenHash: string; device: string; now: Date; graceEnd: Date; windowMs: number; expiresAt: Date; maxPerMinute: number }): Promise<{ kind: "CREATED" | "EXISTING"; session: SessionRecord } | { kind: "REFUSED" }>;
  /** Début de la période de grâce (posé par la migration, c'est-à-dire au déploiement) ; `null` si absent. */
  legacyGraceStart(): Promise<Date | null>;
  /**
   * Le client présente un jeton précédent : un nouveau jeton est ré-émis, comparaison-et-échange sur le jeton précédent OU plus ancien présenté.
   * Le jeton courant est DÉPLACÉ (jamais invalidé) : un autre onglet qui l'a reçu reste connecté.
   */
  rotateFromPrevious(id: string, usedPreviousHash: string, newTokenHash: string, now: Date): Promise<boolean>;
  /** Passage d'une ancienne empreinte (sans préfixe de domaine) à la nouvelle : comparaison-et-échange. */
  replaceTokenHash(id: string, oldHash: string, newHash: string): Promise<boolean>;
  findById(id: string): Promise<SessionRecord | null>;
  findByTokenHash(tokenHash: string): Promise<SessionRecord | null>;
  /** Session dont le jeton PRÉCÉDENT ou PLUS ANCIEN (encore valables) porte cette empreinte. */
  findByPreviousTokenHash(tokenHash: string): Promise<SessionRecord | null>;
  /** Met a jour `lastSeenAt` / `expiresAt` si la session n'est pas revoquee. */
  touch(id: string, now: Date, expiresAt: Date): Promise<void>;
  /** Comparaison-et-echange : ne change le jeton que si `expectedTokenHash` est encore le jeton courant et la session non revoquee. */
  rotate(id: string, expectedTokenHash: string, newTokenHash: string, now: Date): Promise<boolean>;
  /** Revoque UNE session de CETTE personne ; faux si elle n'existe pas, n'est pas la sienne ou l'est deja. */
  revoke(id: string, userId: string, now: Date): Promise<boolean>;
  /** Revoque toutes les sessions actives de la personne (sauf `exceptId`) ; retourne leur nombre. */
  revokeAll(userId: string, now: Date, exceptId?: string): Promise<number>;
  listActive(userId: string, now: Date): Promise<SessionRecord[]>;
  /** Les anciens cookies de la personne ne sont plus acceptes (deconnexion partout). */
  expireLegacyCookies(userId: string, now: Date): Promise<void>;
  /** Supprime les sessions expirees depuis longtemps ou revoquees depuis longtemps. */
  /** Supprime par LOTS (`limit` lignes au plus) ; retourne le nombre supprimé (rappeler tant qu'il vaut `limit`). */
  deleteStale(before: Date, limit: number): Promise<number>;
}

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SESSION_TOUCH_INTERVAL_MS = 10 * 60 * 1000;
export const SESSION_ROTATE_AFTER_MS = 24 * 60 * 60 * 1000;
/**
 * L'ancien jeton reste valable 24 h après une rotation : si la réponse qui portait le nouveau cookie est perdue (réseau, mobile), la personne
 * n'est pas déconnectée. Passé SESSION_REISSUE_AFTER_MS, une requête portant l'ancien jeton reçoit un NOUVEAU jeton (le client a manifestement
 * manqué le précédent).
 */
export const SESSION_ROTATION_GRACE_MS = 24 * 60 * 60 * 1000;
export const SESSION_REISSUE_AFTER_MS = 10 * 60 * 1000;
/** Au plus 10 sessions créées par personne et par minute (connexions comme conversions) : pas d'éviction d'autres appareils par rafale. */
export const MAX_SESSIONS_PER_MINUTE = 10;
/** Période de grâce des anciens cookies : 7 jours à partir du DÉPLOIEMENT (migration), et au plus tard le 15 novembre 2026. */
export const LEGACY_GRACE_DAYS = 7;
/** Une session issue d'un ancien cookie dure 7 jours, sans prolongation : la personne se reconnecte normalement ensuite. */
export const LEGACY_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_ACTIVE_SESSIONS = 20;
/** Fin de la periode de grace des anciens cookies (identifiant d'utilisateur signe) : ils sont ensuite refuses. */
export const LEGACY_COOKIE_GRACE_END = new Date("2026-11-15T00:00:00Z");
/** Apres la 1re conversion, les autres appareils d'une meme personne ont encore 24 h pour convertir leur ancien cookie. */
export const LEGACY_COOKIE_WINDOW_MS = 24 * 60 * 60 * 1000;
/** Les sessions revoquees / expirees depuis plus de 30 jours sont supprimees. */
const PURGE_BATCH = 500;
export const STALE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export const SESSION_TOKEN_PREFIX = "s1.";
const SESSION_TOKEN_PATTERN = /^s1\.[A-Za-z0-9_-]{43}$/;
const LEGACY_USER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isSessionToken(value: string): boolean {
  return SESSION_TOKEN_PATTERN.test(value);
}

export function isLegacyCookieValue(value: string): boolean {
  return LEGACY_USER_ID_PATTERN.test(value);
}

export function generateSessionToken(): string {
  return `${SESSION_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
}

/**
 * Libelle grossier d'un appareil, derive de l'agent utilisateur : navigateur + systeme, jamais l'agent brut (qui peut contenir
 * des versions precises, un nom d'appareil...). Borne a 60 caracteres. Aucune adresse IP n'est conservee.
 */
export function deviceLabel(userAgent: string | null | undefined): string {
  const ua = (userAgent ?? "").slice(0, 400);
  if (ua.length === 0) return "Appareil inconnu";
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iPod/i.test(ua) ? "iOS" : /Windows/i.test(ua) ? "Windows" : /Mac OS X|Macintosh/i.test(ua) ? "macOS" : /Linux|X11/i.test(ua) ? "Linux" : null;
  if (/^Dart\//i.test(ua) || /Laccord/i.test(ua)) return `Application mobile${os ? ` (${os})` : ""}`;
  const browser = /Edg(e|A|iOS)?\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Firefox\/|FxiOS\//.test(ua)
        ? "Firefox"
        : /Chrome\/|CriOS\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : null;
  if (browser && os) return `${browser} sur ${os}`.slice(0, 60);
  if (browser) return browser;
  if (os) return `Appareil ${os}`;
  return "Appareil inconnu";
}

export interface AuthenticatedSession {
  userId: string;
  sessionId: string;
  /** Nouveau jeton a poser dans le cookie (rotation ou conversion d'un ancien cookie) ; `null` sinon. */
  newToken: string | null;
}

export type SessionRejection = "UNKNOWN" | "REVOKED" | "EXPIRED" | "LEGACY_EXPIRED";

export interface SessionService {
  /** Ouvre une session (connexion) : retourne le jeton a poser dans le cookie. */
  create(input: { userId: string; userAgent: string | null; now: Date }): Promise<{ token: string; session: SessionRecord }>;
  authenticate(input: { token: string; now: Date }): Promise<{ ok: true; value: AuthenticatedSession } | { ok: false; reason: SessionRejection }>;
  /** Ancien cookie (identifiant d'utilisateur signe) : converti en session pendant la periode de grace. */
  authenticateLegacy(input: { userId: string; userAgent: string | null; now: Date }): Promise<{ ok: true; value: AuthenticatedSession } | { ok: false; reason: SessionRejection }>;
  revoke(input: { sessionId: string; userId: string; now: Date }): Promise<boolean>;
  revokeAll(input: { userId: string; now: Date }): Promise<number>;
  /** Ferme toutes les sessions de la personne SAUF celle-ci (suppression de compte demandee : seul l'appareil courant peut encore annuler). */
  revokeOthers(input: { userId: string; exceptSessionId: string | null; now: Date }): Promise<number>;
  list(input: { userId: string; currentSessionId: string | null; now: Date }): Promise<Array<{ id: string; device: string; createdAt: Date; lastSeenAt: Date; expiresAt: Date; current: boolean }>>;
  purgeStale(now: Date): Promise<number>;
  /** La session est-elle toujours valable (ni révoquée ni expirée) ? Utilisé par les flux longs (SSE) à chaque battement. */
  isActive(input: { sessionId: string; userId: string; now: Date }): Promise<boolean>;
}

/** Trop de sessions créées en peu de temps pour cette personne (429). */
export class SessionRateLimitedError extends Error {
  constructor() {
    super("SESSION_RATE_LIMITED");
    this.name = "SessionRateLimitedError";
  }
}

export function createSessionService(deps: { repo: SessionRepository; serverKey: string }): SessionService {
  const { repo, serverKey } = deps;
  // Empreinte avec PRÉFIXE DE DOMAINE : la même clé HMAC signe aussi le cookie (SESSION_SECRET), le préfixe sépare les deux usages.
  const hash = (token: string) => hashSecret(`session:${token}`, serverKey);
  // Ancienne empreinte (sans préfixe) : encore reconnue, puis migrée à la première utilisation.
  const legacyHash = (token: string) => hashSecret(token, serverKey);

  async function open(userId: string, userAgent: string | null, now: Date) {
    if ((await repo.countCreatedSince(userId, new Date(now.getTime() - 60_000))) >= MAX_SESSIONS_PER_MINUTE) throw new SessionRateLimitedError();
    const token = generateSessionToken();
    const session = await repo.create({ userId, tokenHash: hash(token), device: deviceLabel(userAgent), now, expiresAt: new Date(now.getTime() + SESSION_TTL_MS) });
    // Plafond : au-dela de MAX_ACTIVE_SESSIONS, les plus anciennes (derniere activite) sont revoquees.
    const active = await repo.listActive(userId, now);
    if (active.length > MAX_ACTIVE_SESSIONS) {
      const surplus = [...active].filter((s) => s.id !== session.id).sort((a, b) => a.lastSeenAt.getTime() - b.lastSeenAt.getTime()).slice(0, active.length - MAX_ACTIVE_SESSIONS);
      for (const old of surplus) await repo.revoke(old.id, userId, now);
    }
    return { token, session };
  }

  return {
    create: ({ userId, userAgent, now }) => open(userId, userAgent, now),

    async authenticate({ token, now }) {
      if (!isSessionToken(token)) return { ok: false, reason: "UNKNOWN" };
      const tokenHash = hash(token);
      let session = await repo.findByTokenHash(tokenHash);
      let viaPrevious = false;
      let usedHash = tokenHash;
      if (!session) {
        // Session créée avant le préfixe de domaine : migrée vers la nouvelle empreinte (comparaison-et-échange).
        const old = await repo.findByTokenHash(legacyHash(token));
        if (old) {
          await repo.replaceTokenHash(old.id, legacyHash(token), tokenHash);
          session = old;
        } else {
          // Une requête simultanée vient de migrer l'empreinte entre nos deux lectures : on relit la nouvelle (jamais de 401 transitoire).
          session = await repo.findByTokenHash(tokenHash);
        }
      }
      if (!session) {
        session = await repo.findByPreviousTokenHash(tokenHash);
        viaPrevious = session !== null;
      }
      if (!session) return { ok: false, reason: "UNKNOWN" };
      if (session.revokedAt !== null) return { ok: false, reason: "REVOKED" };
      if (session.expiresAt.getTime() <= now.getTime()) return { ok: false, reason: "EXPIRED" };
      const sinceRotation = now.getTime() - session.rotatedAt.getTime();
      if (viaPrevious && sinceRotation >= SESSION_ROTATION_GRACE_MS) return { ok: false, reason: "UNKNOWN" };

      let newToken: string | null = null;
      if (!viaPrevious && sinceRotation >= SESSION_ROTATE_AFTER_MS) {
        const candidate = generateSessionToken();
        // Une seule requete concurrente gagne la rotation ; les autres gardent l'ancien jeton (valable 24 h encore).
        if (await repo.rotate(session.id, usedHash, hash(candidate), now)) newToken = candidate;
      } else if (viaPrevious && sinceRotation >= SESSION_REISSUE_AFTER_MS) {
        // Le client présente encore l'ancien jeton plus de 10 minutes après la rotation : la réponse qui portait le nouveau a été perdue.
        const candidate = generateSessionToken();
        if (await repo.rotateFromPrevious(session.id, usedHash, hash(candidate), now)) newToken = candidate;
      }
      if (now.getTime() - session.lastSeenAt.getTime() >= SESSION_TOUCH_INTERVAL_MS) {
        // Une session issue d'un ancien cookie a une expiration COURTE et fixe : jamais prolongée.
        const expiresAt = session.origin === "LEGACY" ? session.expiresAt : new Date(now.getTime() + SESSION_TTL_MS);
        await repo.touch(session.id, now, expiresAt);
      }
      return { ok: true, value: { userId: session.userId, sessionId: session.id, newToken } };
    },

    async authenticateLegacy({ userId, userAgent, now }) {
      const start = await repo.legacyGraceStart();
      const graceEnd = new Date(Math.min(LEGACY_COOKIE_GRACE_END.getTime(), start ? start.getTime() + LEGACY_GRACE_DAYS * 86_400_000 : Number.POSITIVE_INFINITY));
      if (now.getTime() >= graceEnd.getTime()) return { ok: false, reason: "LEGACY_EXPIRED" };
      const token = generateSessionToken();
      const result = await repo.convertLegacy({
        userId,
        tokenHash: hash(token),
        device: deviceLabel(userAgent),
        now,
        graceEnd,
        windowMs: LEGACY_COOKIE_WINDOW_MS,
        expiresAt: new Date(Math.min(now.getTime() + LEGACY_SESSION_TTL_MS, graceEnd.getTime() + LEGACY_SESSION_TTL_MS)),
        maxPerMinute: MAX_SESSIONS_PER_MINUTE,
      });
      if (result.kind === "REFUSED") return { ok: false, reason: "LEGACY_EXPIRED" };
      // CREATED : le cookie renouvelé est posé. EXISTING (requête simultanée du même appareil) : authentifiée sans nouvelle session.
      return { ok: true, value: { userId, sessionId: result.session.id, newToken: result.kind === "CREATED" ? token : null } };
    },

    revoke: ({ sessionId, userId, now }) => repo.revoke(sessionId, userId, now),

    async revokeAll({ userId, now }) {
      await repo.expireLegacyCookies(userId, now);
      return repo.revokeAll(userId, now);
    },

    async revokeOthers({ userId, exceptSessionId, now }) {
      await repo.expireLegacyCookies(userId, now);
      return repo.revokeAll(userId, now, exceptSessionId ?? undefined);
    },

    async list({ userId, currentSessionId, now }) {
      const rows = await repo.listActive(userId, now);
      return rows
        .sort((a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime())
        .map((s) => ({ id: s.id, device: s.device, createdAt: s.createdAt, lastSeenAt: s.lastSeenAt, expiresAt: s.expiresAt, current: s.id === currentSessionId }));
    },

    async isActive({ sessionId, userId, now }) {
      const s = await repo.findById(sessionId);
      return s !== null && s.userId === userId && s.revokedAt === null && s.expiresAt.getTime() > now.getTime();
    },

    async purgeStale(now) {
      // Par lots : jamais un DELETE géant (VPS 1 vCPU).
      let total = 0;
      for (;;) {
        const n = await repo.deleteStale(new Date(now.getTime() - STALE_RETENTION_MS), PURGE_BATCH);
        total += n;
        if (n < PURGE_BATCH) return total;
      }
    },
  };
}
