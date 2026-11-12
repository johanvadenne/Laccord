import "dotenv/config";

/**
 * Valeurs de secret utilisées uniquement en développement local (voir .env /
 * docker-compose.yml). Si l'une d'elles se retrouve en production — parce que
 * la variable d'environnement a été oubliée et que le code serait tenté de
 * retomber sur un repli, ou parce qu'elle a été copiée-collée depuis le .env
 * de développement — le démarrage doit échouer explicitement plutôt que de
 * démarrer avec un secret connu et non sécurisé.
 */
const KNOWN_DEV_SECRET_VALUES = new Set([
  "dev-insecure-auth-secret-change-me",
  "dev-insecure-session-secret-change-me",
  "dev-only-auth-secret-do-not-use-in-prod",
  "dev-only-session-secret-do-not-use-in-prod",
  "dev-insecure-poll-ballot-key-change-me",
  "dev-insecure-public-token-key-change-me",
  "dev-insecure-email-optout-key-change-me",
]);

/** Longueur minimale (caractères) de la clé des bulletins anonymes : `openssl rand -hex 32` donne 64 caractères (32 octets). */
const BALLOT_KEY_MIN_LENGTH = 32;

function isProduction(): boolean {
  return (process.env.NODE_ENV ?? "development") === "production";
}

function required(name: string, devFallback?: string): string {
  const raw = process.env[name];

  if (isProduction()) {
    // En production, aucun repli n'est toléré : la variable doit être définie
    // explicitement, et ne doit pas être une valeur de développement connue.
    if (!raw || raw.trim().length === 0) {
      throw new Error(
        `Variable d'environnement manquante : ${name}. Aucune valeur de repli n'est autorisée en production.`,
      );
    }
    if (KNOWN_DEV_SECRET_VALUES.has(raw)) {
      throw new Error(
        `La variable d'environnement ${name} utilise une valeur de développement connue et non sécurisée. ` +
          `Définissez un secret de production unique.`,
      );
    }
    return raw;
  }

  const value = raw && raw.trim().length > 0 ? raw : devFallback;
  if (value === undefined) {
    throw new Error(`Variable d'environnement manquante : ${name}`);
  }
  return value;
}

/**
 * Clé DÉDIÉE des bulletins de sondage anonyme (jamais dérivée de AUTH_SECRET : une fuite de l'un ne doit pas ouvrir l'autre).
 * Obligatoire en production (au moins ${BALLOT_KEY_MIN_LENGTH} caractères, pas une valeur de développement, différente de AUTH_SECRET).
 */
function ballotKey(name: string, raw: string | undefined, authSecret: string, others: string[] = []): string | undefined {
  if (!isProduction()) return raw && raw.trim().length > 0 ? raw : undefined;
  if (!raw || raw.trim().length === 0) return undefined;
  if (raw.length < BALLOT_KEY_MIN_LENGTH) {
    throw new Error(`La variable d'environnement ${name} est trop courte : au moins ${BALLOT_KEY_MIN_LENGTH} caractères aléatoires (openssl rand -hex 32).`);
  }
  if (KNOWN_DEV_SECRET_VALUES.has(raw)) throw new Error(`La variable d'environnement ${name} utilise une valeur de développement connue.`);
  if (raw === authSecret) throw new Error(`${name} doit être différente de AUTH_SECRET (clé dédiée).`);
  if (others.includes(raw)) throw new Error(`${name} doit être différente des autres clés dédiées (une fuite de l'une ne doit pas ouvrir l'autre).`);
  return raw;
}

const authSecret = required("AUTH_SECRET", "dev-insecure-auth-secret-change-me");
const resolvePollBallotKey = (): string =>
  ballotKey("POLL_BALLOT_KEY", process.env.POLL_BALLOT_KEY, authSecret) ?? required("POLL_BALLOT_KEY", "dev-insecure-poll-ballot-key-change-me");

// Ordre de validation : AUTH_SECRET, SESSION_SECRET, puis les clés dédiées.
const sessionSecret = required("SESSION_SECRET", "dev-insecure-session-secret-change-me");
const pollBallotKey = resolvePollBallotKey();
/**
 * Clé DÉDIÉE des jetons d'accès extérieurs (tranche 12) : hachage des jetons de lien public et d'invitation, empreinte et
 * chiffrement des adresses des invités. Obligatoire en production, au moins 32 caractères, différente de AUTH_SECRET et de
 * POLL_BALLOT_KEY. ATTENTION : malgré son nom, `PUBLIC_TOKEN_KEY` est un SECRET de l'API. Le préfixe `PUBLIC_` est celui que SvelteKit expose au
 * navigateur par défaut : ne JAMAIS la donner au service web (le web utilise `kit.env.publicPrefix = "LACCORD_PUBLIC_"`, voir web/svelte.config.js).
 * Elle est déjà posée sur le serveur de production : ne pas la renommer. `PUBLIC_TOKEN_KEY_PREVIOUS` : rotation (les jetons hachés avec l'ancienne clé restent reconnus).
 */
const resolvePublicTokenKey = (): string =>
  ballotKey("PUBLIC_TOKEN_KEY", process.env.PUBLIC_TOKEN_KEY, authSecret, [pollBallotKey]) ?? required("PUBLIC_TOKEN_KEY", "dev-insecure-public-token-key-change-me");

/**
 * Clé DÉDIÉE de l'opposition « ne plus m'écrire » (tranche 12, SEC-B / SEC-C) : empreintes canoniques des adresses (plafonds par destinataire
 * et par domaine, liste d'opposition) et jetons d'opposition. JAMAIS tournée (pas de variable PREVIOUS) : l'opposition d'une personne doit
 * rester valable pour toujours, alors qu'une rotation de PUBLIC_TOKEN_KEY ferait oublier les empreintes de l'ancienne clé.
 * Obligatoire en production, au moins 32 caractères, différente de AUTH_SECRET et de toutes les autres clés dédiées.
 */
const resolveEmailOptOutKey = (): string =>
  ballotKey("EMAIL_OPTOUT_KEY", process.env.EMAIL_OPTOUT_KEY, authSecret, [pollBallotKey, resolvePublicTokenKey()]) ?? required("EMAIL_OPTOUT_KEY", "dev-insecure-email-optout-key-change-me");

/** Réseaux des proxys de confiance par défaut : réseaux privés Docker. JAMAIS la boucle locale (un processus local pourrait forger X-Forwarded-For). */
const DEFAULT_TRUSTED_PROXY_CIDRS = "10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,fc00::/7";

function resolveMailDriver(): string {
  const driver = process.env.MAIL_DRIVER && process.env.MAIL_DRIVER.trim().length > 0 ? process.env.MAIL_DRIVER : "console";
  // Le pilote « console » AFFICHE les codes de connexion et les jetons d'invitation : interdit en production.
  if (isProduction() && driver === "console") {
    throw new Error("MAIL_DRIVER=console est interdit en production (il affiche les jetons et codes dans les journaux). Utilisez MAIL_DRIVER=smtp.");
  }
  return driver;
}

export const env = {
  port: Number(process.env.PORT ?? 3001),
  databaseUrl: required("DATABASE_URL"),
  authSecret,
  sessionSecret,
  /** Clé COURANTE des bulletins anonymes. */
  pollBallotKey,
  /** Ancienne clé, déclarée seulement pendant une rotation : les bulletins qui la portent restent modifiables. */
  pollBallotKeyPrevious: ballotKey("POLL_BALLOT_KEY_PREVIOUS", process.env.POLL_BALLOT_KEY_PREVIOUS, authSecret),
  /** Clé COURANTE des jetons publics et des adresses des invités. */
  publicTokenKey: resolvePublicTokenKey(),
  /** Ancienne clé, pendant une rotation seulement. */
  publicTokenKeyPrevious: ballotKey("PUBLIC_TOKEN_KEY_PREVIOUS", process.env.PUBLIC_TOKEN_KEY_PREVIOUS, authSecret, [pollBallotKey]),
  /** Clé de l'opposition (empreintes canoniques, jetons « ne plus m'écrire »). Jamais tournée. */
  emailOptOutKey: resolveEmailOptOutKey(),
  /** Réseaux des proxys de confiance (réseau Docker interne) : seules sources acceptées pour X-Forwarded-For. */
  trustedProxyCidrs: (process.env.TRUSTED_PROXY_CIDRS && process.env.TRUSTED_PROXY_CIDRS.trim().length > 0 ? process.env.TRUSTED_PROXY_CIDRS : DEFAULT_TRUSTED_PROXY_CIDRS)
    .split(",")
    .map((c) => c.trim())
    .filter((c) => c.length > 0),
  webBaseUrl: process.env.WEB_BASE_URL ?? "http://localhost:3000",
  /** Adresse publique de l'API (en-têtes List-Unsubscribe des e-mails d'invitation). */
  apiPublicUrl: process.env.API_PUBLIC_URL && process.env.API_PUBLIC_URL.trim().length > 0 ? process.env.API_PUBLIC_URL : `http://localhost:${process.env.PORT ?? 3001}`,
  mailDriver: resolveMailDriver(),
  nodeEnv: process.env.NODE_ENV ?? "development",
  smtpHost: process.env.SMTP_HOST,
  smtpPort: process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : undefined,
  smtpSecure: process.env.SMTP_SECURE === "true",
  smtpUser: process.env.SMTP_USER,
  smtpPassword: process.env.SMTP_PASSWORD,
  mailFrom: process.env.MAIL_FROM ?? process.env.SMTP_USER,
};

export const LINK_BASE_URL = `${env.webBaseUrl}/connexion/confirmer`;
