import { createHash } from "node:crypto";
import type { RequestEvent } from "@sveltejs/kit";
import type { InvitationViewDto, PublicLinkViewDto, RespondInvitationBody } from "@laccord/api/contract";
import { API_BASE_URL, ApiError, normalizeErrorBody } from "./apiClient";

/**
 * Appels de l'API pour les personnes SANS COMPTE (pages publiques /p, /i, /ne-plus-ecrire).
 *
 *  - le jeton voyage dans l'en-tête `X-Access-Token`, jamais dans l'URL de l'API (les journaux d'accès ne le voient pas) ;
 *  - AUCUN cookie n'est transmis (une session éventuelle du visiteur n'a rien à faire ici) ;
 *  - l'adresse du visiteur est transmise en `X-Forwarded-For` : l'API n'y croit que si la connexion vient du réseau interne
 *    (voir api/src/middleware/clientIp.ts), ce qui permet une limite de débit par IP derrière Caddy et ce serveur web ;
 *  - un jeton mal formé est remplacé par une valeur factice : l'appel est TOUJOURS fait, la réponse neutre est la même
 *    (aucun court-circuit qui changerait le temps de réponse).
 */
const API_TIMEOUT_MS = 15_000;
const SAFE_TOKEN = /^[A-Za-z0-9_-]{1,512}$/;

/**
 * Valeur factice d'un jeton mal formé : PROPRE À CHAQUE ADRESSE (hachée). Une valeur unique partagée ferait tomber tous les visiteurs
 * qui ont un lien abîmé dans le même seau de limitation « par jeton » de l'API (60 lectures par minute pour tout le monde).
 */
function dummyToken(ip: string | undefined): string {
  return `x${createHash("sha256").update(`jeton-factice:${ip ?? "inconnue"}`).digest("base64url").slice(0, 40)}`;
}

export class PublicApiError extends ApiError {
  /** Secondes à attendre (en-tête `Retry-After`) sur un 429. */
  readonly retryAfter: number | null;
  constructor(status: number, body: { error: string; message: string }, retryAfter: number | null) {
    super(status, body);
    this.retryAfter = retryAfter;
  }
}

type PublicEvent = Pick<RequestEvent, "getClientAddress">;

function visitorAddress(event: PublicEvent): string | undefined {
  try {
    return event.getClientAddress();
  } catch {
    return undefined;
  }
}

export async function publicRequest<T>(event: PublicEvent, path: string, init: { method?: string; token: string; body?: unknown }): Promise<T> {
  const ip = visitorAddress(event);
  const headers = new Headers({ "x-access-token": SAFE_TOKEN.test(init.token) ? init.token : dummyToken(ip) });
  if (ip) headers.set("x-forwarded-for", ip);
  if (init.body !== undefined) headers.set("content-type", "application/json");
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(API_TIMEOUT_MS),
  });
  const data = (await response.json().catch(() => ({ error: "UNKNOWN", message: "Réponse invalide." }))) as T;
  if (!response.ok) {
    const retry = Number(response.headers.get("retry-after"));
    throw new PublicApiError(response.status, normalizeErrorBody(data), Number.isFinite(retry) && retry > 0 ? Math.ceil(retry) : null);
  }
  return data;
}

export const publicApi = {
  getPublicLink: (event: PublicEvent, token: string) => publicRequest<PublicLinkViewDto>(event, "/public/lien", { token }),
  getInvitation: (event: PublicEvent, token: string) => publicRequest<InvitationViewDto>(event, "/public/invitation", { token }),
  respond: (event: PublicEvent, token: string, body: RespondInvitationBody) =>
    publicRequest<InvitationViewDto>(event, "/public/invitation/reponse", { method: "PUT", token, body }),
  eraseMyData: (event: PublicEvent, token: string) => publicRequest<{ effacee: true }>(event, "/public/invitation/suppression", { method: "POST", token }),
  confirmOptOut: (event: PublicEvent, token: string) => publicRequest<{ fait: true }>(event, "/public/opposition", { method: "POST", token }),
};

/** Texte de la page neutre (jeton inconnu, expiré, désactivé ou remplacé) : toujours le même, sans indice. */
export const NEUTRAL_LINK_MESSAGE = "Ce lien n'est pas disponible. Il est inconnu, a expiré, a été désactivé ou remplacé.";
export const RATE_LIMITED_MESSAGE = "Trop de demandes en peu de temps. Patientez un instant avant de réessayer.";

/** Jeton d'un lien public ou d'une invitation : 43 caractères base64url (forme générée par l'API). */
export function isPublicTokenShape(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
}

/**
 * Télécharge un fichier de l'export de données par son jeton (en-tête `X-Access-Token`, jamais dans l'URL de l'API). Retourne la réponse
 * brute (flux, en-têtes de l'API) ou `null` pour tout lien indisponible : la réponse neutre est la même dans tous les cas.
 */
export async function downloadExportFile(event: PublicEvent, token: string, file: "donnees" | "lisez-moi"): Promise<Response | null> {
  const ip = visitorAddress(event);
  const headers = new Headers({ "x-access-token": SAFE_TOKEN.test(token) ? token : dummyToken(ip) });
  if (ip) headers.set("x-forwarded-for", ip);
  const response = await fetch(`${API_BASE_URL}/public/exports/telechargement?fichier=${encodeURIComponent(file)}`, { headers, signal: AbortSignal.timeout(API_TIMEOUT_MS) });
  if (response.status === 429) throw new PublicApiError(429, { error: "RATE_LIMITED", message: RATE_LIMITED_MESSAGE }, Number(response.headers.get("retry-after")) || null);
  return response.ok ? response : null;
}
