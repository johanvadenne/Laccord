import { createHmac, randomInt, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Hachage et génération des secrets d'authentification (code à 6 chiffres,
 * jeton de lien). Rien n'est jamais stocké en clair (R-113) : on stocke
 * uniquement le résultat de `hashSecret`.
 *
 * On utilise HMAC-SHA256 avec une clé serveur plutôt qu'un simple sha256,
 * pour qu'une fuite de la base seule ne permette pas de reconstituer les
 * codes par force brute hors-ligne sans connaître aussi la clé serveur.
 */

export function hashSecret(value: string, serverKey: string): string {
  return createHmac("sha256", serverKey).update(value).digest("hex");
}

export function secretMatches(
  value: string,
  storedHash: string,
  serverKey: string,
): boolean {
  const candidate = Buffer.from(hashSecret(value, serverKey), "hex");
  const stored = Buffer.from(storedHash, "hex");
  if (candidate.length !== stored.length) return false;
  return timingSafeEqual(candidate, stored);
}

/** Génère un code de connexion à 6 chiffres (000000 à 999999). */
export function generateSixDigitCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

/** Génère un jeton de lien instantané, opaque et imprévisible. */
export function generateLinkToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Génère un jeton d'invitation de groupe, opaque et imprévisible. */
export function generateInvitationToken(): string {
  return randomBytes(20).toString("base64url");
}
