import { createHmac, timingSafeEqual } from "node:crypto";
import { keyId, normalizeEmail, subKey } from "./publicToken";

export { normalizeEmail };

/**
 * Adresse CANONIQUE d'une personne (SEC-B) : ce qui identifie la boîte aux lettres, pas la saisie.
 *  - partie locale tronquée avant le premier « + » (alias `moi+1@`, `moi+2@` : une seule personne) ;
 *  - `gmail.com` et `googlemail.com` sont le même domaine et ignorent les points (`a.b@` = `ab@`) ;
 *  - l'adresse est déjà en minuscules, domaine NFKC + IDN en punycode (voir normalizeEmail).
 * Sert aux plafonds par destinataire, à l'opposition et au plafond par domaine. L'unicité d'une invitation reste sur l'adresse EXACTE.
 */
export function canonicalEmail(normalized: string): string {
  const at = normalized.lastIndexOf("@");
  let local = normalized.slice(0, at);
  let domain = normalized.slice(at + 1);
  const plus = local.indexOf("+");
  if (plus > 0) local = local.slice(0, plus);
  if (domain === "googlemail.com") domain = "gmail.com";
  if (domain === "gmail.com") local = local.replace(/\./g, "") || local;
  return `${local}@${domain}`;
}

function hmacHex(key: string, purpose: string, value: string): string {
  return `${keyId(key)}.${createHmac("sha256", subKey(key, purpose)).update(value).digest("hex")}`;
}

/**
 * Empreintes avec la clé DÉDIÉE EMAIL_OPTOUT_KEY, JAMAIS tournée : l'opposition d'une personne doit rester valable après une rotation
 * de PUBLIC_TOKEN_KEY (sinon retirer l'ancienne clé réactiverait des envois à des personnes qui ont dit non).
 */
export const hashCanonicalEmail = (normalized: string, optOutKey: string): string => hmacHex(optOutKey, "email-canon", canonicalEmail(normalized));

export function hashEmailDomain(normalized: string, optOutKey: string): string {
  const canonical = canonicalEmail(normalized);
  return hmacHex(optOutKey, "email-domain", canonical.slice(canonical.lastIndexOf("@") + 1));
}

/**
 * Jeton d'opposition dédié (SEC-C) : sans durée, sans état, il ouvre UNIQUEMENT « ne plus m'écrire ». Il contient l'empreinte canonique
 * de l'adresse (non réversible) et une signature HMAC que seule la clé du serveur sait produire : on ne peut pas fabriquer le jeton d'une
 * autre personne, même en connaissant son empreinte. 71 caractères base64url (préfixe, 36 octets de corps, 16 octets de signature).
 */
const OPT_PREFIX = "o";
const SIGNATURE_BYTES = 16;
const BODY_BYTES = 4 + 32;
const BODY_CHARS = Math.ceil((BODY_BYTES * 4) / 3);
const SIGNATURE_CHARS = Math.ceil((SIGNATURE_BYTES * 4) / 3);
export const OPT_OUT_TOKEN_LENGTH = 1 + BODY_CHARS + SIGNATURE_CHARS;

function optSignature(hash: string, optOutKey: string): Buffer {
  return createHmac("sha256", subKey(optOutKey, "optout-token")).update(hash).digest().subarray(0, SIGNATURE_BYTES);
}

export function issueOptOutToken(canonicalHash: string, optOutKey: string): string {
  const [id, hex] = canonicalHash.split(".") as [string, string];
  const body = Buffer.concat([Buffer.from(id, "hex"), Buffer.from(hex, "hex")]);
  return `${OPT_PREFIX}${body.toString("base64url")}${optSignature(canonicalHash, optOutKey).toString("base64url")}`;
}

const OPT_PATTERN = new RegExp(`^${OPT_PREFIX}[A-Za-z0-9_-]{${OPT_OUT_TOKEN_LENGTH - 1}}$`);

/** Forme d'un jeton d'opposition (sans vérifier la signature). */
export const isOptOutTokenShape = (value: unknown): value is string => typeof value === "string" && OPT_PATTERN.test(value);

/** Empreinte canonique portée par un jeton d'opposition authentique ; `null` pour toute autre valeur. */
export function readOptOutToken(token: unknown, optOutKey: string): string | null {
  if (!isOptOutTokenShape(token)) return null;
  const body = Buffer.from(token.slice(1, 1 + BODY_CHARS), "base64url");
  if (body.length !== BODY_BYTES) return null;
  const hash = `${body.subarray(0, 4).toString("hex")}.${body.subarray(4).toString("hex")}`;
  const given = Buffer.from(token.slice(1 + BODY_CHARS), "base64url");
  const expected = optSignature(hash, optOutKey);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return hash;
}
