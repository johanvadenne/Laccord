import { ApiError } from "$lib/server/apiClient";

export const SERVICE_UNAVAILABLE_MESSAGE = "Le service est momentanément indisponible.";

const NETWORK_CODES = new Set(["ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN", "EHOSTUNREACH", "ENETUNREACH", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET"]);

/**
 * Vrai si l'erreur vient de l'impossibilité de joindre l'API (connexion refusée, coupée, délai dépassé),
 * par opposition à une réponse HTTP de l'API (`ApiError`) ou à un bug du code.
 */
export function isNetworkError(err: unknown): boolean {
  if (err === null || typeof err !== "object") return false;
  if (err instanceof ApiError) return false;
  const named = err as { name?: string; message?: string; code?: string; cause?: unknown };
  if (named.name === "TimeoutError" || named.name === "AbortError") return true;
  if (named.code && NETWORK_CODES.has(named.code)) return true;
  if (err instanceof TypeError && named.message === "fetch failed") return true;
  return named.cause !== undefined && named.cause !== err && isNetworkError(named.cause);
}
