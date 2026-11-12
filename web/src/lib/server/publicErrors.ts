import { error, fail } from "@sveltejs/kit";
import type { RequestEvent } from "@sveltejs/kit";
import { NEUTRAL_LINK_MESSAGE, PublicApiError, RATE_LIMITED_MESSAGE } from "./publicApi";

/**
 * Erreurs des pages publiques : un jeton inconnu, expiré, désactivé ou remplacé donne TOUJOURS la même page (404 neutre, même
 * texte) ; une limite de débit donne un 429 avec `Retry-After`. Toute autre erreur remonte (panne : message de service indisponible).
 */
export function throwPublic(event: Pick<RequestEvent, "setHeaders">, err: unknown): never {
  if (err instanceof PublicApiError) {
    if (err.status === 404) error(404, { message: NEUTRAL_LINK_MESSAGE, neutral: true });
    if (err.status === 429) {
      if (err.retryAfter !== null) event.setHeaders({ "retry-after": String(err.retryAfter) });
      error(429, { message: RATE_LIMITED_MESSAGE, retryAfter: err.retryAfter ?? undefined });
    }
  }
  throw err;
}

/**
 * Échec d'une ACTION d'une page publique, traité de la même façon partout : 404 -> page neutre, 429 -> message + `Retry-After`,
 * erreur de saisie (400 / 409) -> message de l'API ; une panne (5xx) ou toute autre erreur est RELANCÉE : elle ne doit jamais
 * apparaître comme une erreur de saisie (400) de la personne.
 */
export function failPublic(event: Pick<RequestEvent, "setHeaders">, err: unknown, scope: string) {
  if (err instanceof PublicApiError) {
    if (err.status === 404) return throwPublic(event, err);
    if (err.status === 429) {
      if (err.retryAfter !== null) event.setHeaders({ "retry-after": String(err.retryAfter) });
      return fail(429, { scope, error: RATE_LIMITED_MESSAGE });
    }
    if (err.status >= 500) throw err;
    return fail(err.status === 409 ? 409 : 400, { scope, error: err.message });
  }
  throw err;
}
