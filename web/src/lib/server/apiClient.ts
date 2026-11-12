import type { RequestEvent } from "@sveltejs/kit";
import { env } from "$env/dynamic/private";
import type { ErrorResponse } from "@laccord/api/contract";

export const API_BASE_URL = env.API_BASE_URL ?? "http://localhost:3001";

const API_TIMEOUT_MS = 15_000;

/**
 * Les erreurs métier de l'API ont la forme `{ error, message }` ; une validation de schéma (Zod) échoue avec
 * `{ success: false, error: { issues: [...] } }`. On ramène les deux à la première forme pour qu'un message lisible
 * arrive toujours à l'écran (jamais « undefined »).
 */
export function normalizeErrorBody(body: unknown): ErrorResponse {
  const generic: ErrorResponse = { error: "UNKNOWN", message: "La demande n'a pas pu être traitée." };
  if (typeof body !== "object" || body === null) return generic;
  const record = body as Record<string, unknown>;
  if (typeof record.error === "string" && typeof record.message === "string") return { error: record.error, message: record.message };
  const inner = record.error;
  if (typeof inner === "object" && inner !== null) {
    const issues = (inner as { issues?: unknown }).issues;
    const first = Array.isArray(issues) ? (issues[0] as { message?: unknown } | undefined) : undefined;
    if (first && typeof first.message === "string" && first.message.length > 0) return { error: "INVALID_INPUT", message: first.message };
  }
  return generic;
}

/** Groupe bloquant la suppression du compte (réponse LAST_ADMIN, tranche 17) : seuls les identifiants bien formés sont gardés. */
export interface BlockingGroup {
  id: string;
  name: string;
}

export function extractBlockingGroups(body: unknown): BlockingGroup[] {
  if (typeof body !== "object" || body === null) return [];
  const groups = (body as { groups?: unknown }).groups;
  if (!Array.isArray(groups)) return [];
  const out: BlockingGroup[] = [];
  for (const g of groups) {
    if (typeof g !== "object" || g === null) continue;
    const { id, name } = g as { id?: unknown; name?: unknown };
    if (typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id) && typeof name === "string") out.push({ id, name });
  }
  return out;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** Groupes bloquants d'un refus LAST_ADMIN de la suppression de compte (vide pour toute autre erreur). */
  readonly groups: BlockingGroup[];

  constructor(status: number, body: ErrorResponse, groups: BlockingGroup[] = []) {
    super(body.message);
    this.status = status;
    this.code = body.error;
    this.groups = groups;
  }
}

/**
 * Cookie de session RENOUVELÉ par l'API pendant le traitement d'une requête (rotation, conversion d'un ancien cookie), par requête
 * entrante. Les appels suivants du même rendu (layout + page en parallèle) repartent avec CE cookie, pas avec l'ancien : sans cela,
 * chaque appel parallèle portant l'ancien cookie déclencherait sa propre conversion côté API.
 */
const renewedSessionCookie = new WeakMap<Request, string>();
const SESSION_COOKIE = "laccord_session";

/** En-tête Cookie à envoyer à l'API : celui du navigateur, avec le cookie de session renouvelé s'il y en a un. */
export function cookieHeaderFor(request: Request): string | null {
  const incoming = request.headers.get("cookie");
  const renewed = renewedSessionCookie.get(request);
  if (!renewed) return incoming;
  const pair = `${SESSION_COOKIE}=${encodeURIComponent(renewed)}`;
  if (!incoming) return pair;
  const parts = incoming.split(";").map((p) => p.trim()).filter((p) => !p.startsWith(`${SESSION_COOKIE}=`));
  return [...parts, pair].join("; ");
}

export interface ParsedCookie {
  name: string;
  value: string;
  path: string;
  maxAge?: number;
}

export function parseSetCookie(raw: string): ParsedCookie {
  const parts = raw.split(";").map((p) => p.trim());
  const nameValue = parts[0] ?? "";
  const eqIdx = nameValue.indexOf("=");
  const name = eqIdx === -1 ? nameValue : nameValue.slice(0, eqIdx);
  const value = eqIdx === -1 ? "" : decodeURIComponent(nameValue.slice(eqIdx + 1));

  let path = "/";
  let maxAge: number | undefined;
  for (const attr of parts.slice(1)) {
    const [key, val] = attr.split("=");
    const k = key?.toLowerCase();
    if (k === "max-age" && val) maxAge = Number(val);
    if (k === "path" && val) path = val;
  }
  return { name, value, path, maxAge };
}

function extractSetCookies(headers: Headers): string[] {
  const withGetSetCookie = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof withGetSetCookie.getSetCookie === "function") {
    return withGetSetCookie.getSetCookie();
  }
  const single = headers.get("set-cookie");
  return single ? [single] : [];
}

/**
 * Relaie une requête vers l'API Hono, en transmettant le cookie de session
 * entrant, et en répercutant tout cookie émis par l'API (`Set-Cookie`) sur la
 * réponse SvelteKit. Le navigateur ne parle donc jamais directement à l'API :
 * cela évite d'exposer la configuration CORS/cookies cross-origin et garde le
 * cookie de session strictement httpOnly, posé par le même mécanisme que
 * celui qui le vérifie (l'API).
 */
export async function apiFetch(
  event: Pick<RequestEvent, "request" | "cookies">,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  const cookie = cookieHeaderFor(event.request);
  if (cookie) headers.set("cookie", cookie);
  // Le libellé de l'appareil (« Firefox sur Windows ») vient du navigateur de la personne, pas de ce serveur.
  // L'adresse du visiteur (limites par IP des routes de connexion, tranche 14) : l'API ne croit X-Forwarded-For que d'un proxy de confiance
  // (le réseau interne) ; sans cela toutes les personnes partageraient l'adresse de ce serveur web.
  const addressOf = (event as Partial<Pick<RequestEvent, "getClientAddress">>).getClientAddress;
  if (typeof addressOf === "function") {
    try {
      const ip = addressOf.call(event);
      if (ip) headers.set("x-forwarded-for", ip);
    } catch {
      // Adresse illisible : l'API retombe sur celle du pair.
    }
  }
  const agent = event.request.headers.get("user-agent");
  if (agent && !headers.has("user-agent")) headers.set("user-agent", agent);

  // Délai maximal : une API qui ne répond pas ne doit pas bloquer indéfiniment le rendu d'une page
  // (le flux SSE, lui, fournit son propre signal et n'est donc pas concerné).
  const signal = init.signal ?? AbortSignal.timeout(API_TIMEOUT_MS);
  const response = await fetch(`${API_BASE_URL}${path}`, { ...init, headers, signal });

  for (const raw of extractSetCookies(response.headers)) {
    const parsed = parseSetCookie(raw);
    if (!parsed.name) continue;
    if (!parsed.value || parsed.maxAge === 0) {
      event.cookies.delete(parsed.name, { path: parsed.path });
      if (parsed.name === SESSION_COOKIE) renewedSessionCookie.delete(event.request);
    } else {
      if (parsed.name === SESSION_COOKIE) renewedSessionCookie.set(event.request, parsed.value);
      event.cookies.set(parsed.name, parsed.value, {
        path: parsed.path,
        httpOnly: true,
        sameSite: "lax",
        maxAge: parsed.maxAge,
      });
    }
  }

  return response;
}

export async function apiJson<T>(
  event: Pick<RequestEvent, "request" | "cookies">,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await apiFetch(event, path, init);
  const data = (await response.json().catch(() => ({ error: "UNKNOWN", message: "Réponse invalide." }))) as T;
  if (!response.ok) {
    throw new ApiError(response.status, normalizeErrorBody(data), extractBlockingGroups(data));
  }
  return data;
}

/** Comme `apiJson`, mais rend aussi les en-têtes de la réponse (ex. `X-Total-Count`). */
export async function apiJsonWithHeaders<T>(
  event: Pick<RequestEvent, "request" | "cookies">,
  path: string,
  init: RequestInit = {},
): Promise<{ data: T; headers: Headers }> {
  const response = await apiFetch(event, path, init);
  const data = (await response.json().catch(() => ({ error: "UNKNOWN", message: "Réponse invalide." }))) as T;
  if (!response.ok) throw new ApiError(response.status, normalizeErrorBody(data));
  return { data, headers: response.headers };
}

export function postJson<T>(
  event: Pick<RequestEvent, "request" | "cookies">,
  path: string,
  body: unknown,
): Promise<T> {
  return apiJson<T>(event, path, { method: "POST", body: JSON.stringify(body) });
}

export function getJson<T>(
  event: Pick<RequestEvent, "request" | "cookies">,
  path: string,
): Promise<T> {
  return apiJson<T>(event, path, { method: "GET" });
}

export function putJson<T>(
  event: Pick<RequestEvent, "request" | "cookies">,
  path: string,
  body: unknown,
): Promise<T> {
  return apiJson<T>(event, path, { method: "PUT", body: JSON.stringify(body) });
}

export function deleteJson<T>(event: Pick<RequestEvent, "request" | "cookies">, path: string): Promise<T> {
  return apiJson<T>(event, path, { method: "DELETE" });
}

export function patchJson<T>(
  event: Pick<RequestEvent, "request" | "cookies">,
  path: string,
  body: unknown,
): Promise<T> {
  return apiJson<T>(event, path, { method: "PATCH", body: JSON.stringify(body) });
}
