import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { domainToASCII } from "node:url";
import { hasUnsafeTextChars } from "../domain/textSafety";

/**
 * Jetons d'accès des personnes extérieures (tranche 12) : liens publics et invitations personnelles.
 *
 *  - un jeton = 256 bits tirés du générateur cryptographique (`randomBytes(32)`), 43 caractères base64url ;
 *  - il n'est JAMAIS stocké : seule son empreinte HMAC-SHA256 l'est, avec la clé DÉDIÉE `PUBLIC_TOKEN_KEY` (une fuite de la
 *    base seule ne permet pas de forger ni de retrouver un jeton) ; la recherche se fait par égalité sur l'empreinte (index
 *    unique), jamais par comparaison de clair ;
 *  - l'empreinte est préfixée par l'identifiant de la clé (8 caractères dérivés de la clé, qui ne la révèlent pas) : pendant une
 *    rotation (`PUBLIC_TOKEN_KEY_PREVIOUS`), on cherche avec les empreintes des deux clés ;
 *  - l'adresse d'un invité est conservée chiffrée (AES-256-GCM, sous-clé dédiée) pour pouvoir lui écrire, et sous forme
 *    d'empreinte cléée (unicité, opposition) : effaçables toutes deux à la suppression des données.
 * Chaque usage (jeton, empreinte d'adresse, chiffrement) a sa propre sous-clé dérivée : aucune confusion possible entre eux.
 */
export interface TokenKeys {
  current: string;
  previous?: string;
}

/** 32 octets en base64url sans remplissage. */
export const TOKEN_BYTES = 32;
export const TOKEN_LENGTH = 43;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function generateToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

/** Forme attendue d'un jeton ; une valeur mal formée est traitée comme un jeton inconnu (même réponse neutre). */
export function isWellFormedToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_PATTERN.test(value);
}

export function subKey(key: string, purpose: string): Buffer {
  return createHmac("sha256", key).update(`laccord:${purpose}:v1`).digest();
}

/** Identifiant public d'une clé : n'en révèle rien d'exploitable (HMAC de la sous-clé d'identification, 32 bits). */
export function keyId(key: string): string {
  return createHmac("sha256", subKey(key, "key-id")).update("id").digest("hex").slice(0, 8);
}

function hmacHex(key: string, purpose: string, value: string): string {
  return `${keyId(key)}.${createHmac("sha256", subKey(key, purpose)).update(value).digest("hex")}`;
}

export function hashToken(token: string, key: string): string {
  return hmacHex(key, "token", token);
}

/** Empreintes candidates (clé courante d'abord, puis l'ancienne) : la base est interrogée par `IN (...)`. */
export function tokenHashes(token: string, keys: TokenKeys): string[] {
  const out = [hashToken(token, keys.current)];
  if (keys.previous && keys.previous !== keys.current) out.push(hashToken(token, keys.previous));
  return out;
}

export function hashEmail(normalizedEmail: string, key: string): string {
  return hmacHex(key, "email", normalizedEmail);
}

export function emailHashes(normalizedEmail: string, keys: TokenKeys): string[] {
  const out = [hashEmail(normalizedEmail, keys.current)];
  if (keys.previous && keys.previous !== keys.current) out.push(hashEmail(normalizedEmail, keys.previous));
  return out;
}

export const EMAIL_MAX_LENGTH = 254;
const LOCAL_MAX_LENGTH = 64;
const LOCAL_PATTERN = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export type EmailCheck = { ok: true; value: string } | { ok: false };

/**
 * Adresse saisie par un organisateur : forme, longueur, aucun caractère de contrôle ni invisible, aucun saut de ligne
 * (injection d'en-tête). Normalisée en minuscules. Les domaines jetables ne sont pas filtrés (les plafonds s'appliquent).
 * Volontairement plus stricte que la RFC : pas de guillemets, de commentaires ni de listes (virgule, point-virgule).
 */
export function normalizeEmail(raw: string): EmailCheck {
  const typed = raw.trim().toLowerCase();
  if (typed.length === 0 || typed.length > EMAIL_MAX_LENGTH * 2) return { ok: false };
  if (hasUnsafeTextChars(typed) || /\s/u.test(typed)) return { ok: false };
  const at = typed.indexOf("@");
  if (at <= 0 || at !== typed.lastIndexOf("@")) return { ok: false };
  const local = typed.slice(0, at);
  // Domaine : NFKC (formes pleine chasse, compatibilité) puis IDN en punycode : une seule forme ASCII par domaine.
  const domain = domainToASCII(typed.slice(at + 1).normalize("NFKC"));
  if (domain.length === 0) return { ok: false };
  const value = `${local}@${domain}`;
  if (value.length > EMAIL_MAX_LENGTH) return { ok: false };
  if (local.length > LOCAL_MAX_LENGTH || !LOCAL_PATTERN.test(local)) return { ok: false };
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return { ok: false };
  const labels = domain.split(".");
  if (labels.length < 2 || !labels.every((l) => LABEL_PATTERN.test(l))) return { ok: false };
  return { ok: true, value };
}

/** `a***@domaine` : la seule forme d'une adresse qui peut apparaître dans un journal ou un écran d'organisateur. */
export function maskEmail(email: string): string {
  const at = email.indexOf("@");
  if (at <= 0) return "***";
  return `${email.slice(0, 1)}***${email.slice(at)}`;
}

const ENC_PREFIX = "e1";

function seal(value: string, key: string, purpose: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", subKey(key, purpose), iv);
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [ENC_PREFIX, keyId(key), iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

/** Déchiffre avec la clé dont l'identifiant correspond ; `null` si la valeur est falsifiée, illisible ou chiffrée par une clé inconnue. */
function unseal(stored: string, keys: TokenKeys, purpose: string): string | null {
  const parts = stored.split(".");
  if (parts.length !== 5 || parts[0] !== ENC_PREFIX) return null;
  const [, id, ivText, tagText, dataText] = parts as [string, string, string, string, string];
  for (const key of [keys.current, keys.previous]) {
    if (!key || keyId(key) !== id) continue;
    try {
      const decipher = createDecipheriv("aes-256-gcm", subKey(key, purpose), Buffer.from(ivText, "base64url"));
      decipher.setAuthTag(Buffer.from(tagText, "base64url"));
      return Buffer.concat([decipher.update(Buffer.from(dataText, "base64url")), decipher.final()]).toString("utf8");
    } catch {
      return null;
    }
  }
  return null;
}

export const encryptEmail = (normalizedEmail: string, key: string): string => seal(normalizedEmail, key, "email-enc");
export const decryptEmail = (stored: string, keys: TokenKeys): string | null => unseal(stored, keys, "email-enc");
/** Jeton d'invitation conservé CHIFFRÉ le temps de l'envoi de l'e-mail seulement (sous-clé distincte de celle des adresses). */
export const encryptPendingToken = (token: string, key: string): string => seal(token, key, "token-enc");
export const decryptPendingToken = (stored: string, keys: TokenKeys): string | null => unseal(stored, keys, "token-enc");

/** Égalité en temps constant de deux textes (empreintes de longueur identique). */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
