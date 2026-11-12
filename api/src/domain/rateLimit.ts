/**
 * Règles de limitation (section "Rate limiting" de gan-harness/spec.md) :
 * - 5 tentatives de code maximum, puis invalidation de la demande.
 * - 60 secondes avant de pouvoir renvoyer un e-mail pour la même adresse.
 * - 5 e-mails par adresse et par heure au maximum.
 * - Validité du code et du lien : 15 minutes.
 *
 * Logique volontairement pure (sans Prisma, sans horloge système) pour être
 * testée unitairement sans base de données.
 */

export const MAX_CODE_ATTEMPTS = 5;
export const RESEND_DELAY_MS = 60 * 1000;
export const MAX_EMAILS_PER_HOUR = 5;
/**
 * Force brute (tranche 14) : budget d'ÉCHECS par adresse, toutes demandes confondues, sur une heure. Sans lui,
 * redemander un code (toutes les 60 s, 5 fois par heure) remet les 5 essais à zéro. Au-delà, plus aucune vérification n'est
 * acceptée pour cette adresse jusqu'à la sortie de la fenêtre (même un bon code).
 */
export const MAX_FAILED_ATTEMPTS_PER_EMAIL = 10;
export const FAILED_ATTEMPTS_WINDOW_MS = 60 * 60 * 1000;
export const AUTH_REQUEST_TTL_MS = 15 * 60 * 1000;

export function canResendNow(lastRequestCreatedAt: Date | null, now: Date): boolean {
  if (!lastRequestCreatedAt) return true;
  return now.getTime() - lastRequestCreatedAt.getTime() >= RESEND_DELAY_MS;
}

export function secondsUntilResend(lastRequestCreatedAt: Date | null, now: Date): number {
  if (!lastRequestCreatedAt) return 0;
  const elapsed = now.getTime() - lastRequestCreatedAt.getTime();
  const remaining = RESEND_DELAY_MS - elapsed;
  return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
}

export function isUnderHourlyEmailCap(requestsInLastHour: number): boolean {
  return requestsInLastHour < MAX_EMAILS_PER_HOUR;
}

export function isExpired(expiresAt: Date, now: Date): boolean {
  return now.getTime() >= expiresAt.getTime();
}

export function computeExpiry(now: Date): Date {
  return new Date(now.getTime() + AUTH_REQUEST_TTL_MS);
}

export function hasAttemptsRemaining(attempts: number): boolean {
  return attempts < MAX_CODE_ATTEMPTS;
}

export function remainingAttempts(attempts: number): number {
  return Math.max(0, MAX_CODE_ATTEMPTS - attempts);
}
