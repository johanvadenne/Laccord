import type { RequestEvent } from "@sveltejs/kit";
import { apiFetch } from "./apiClient";

const LEGACY_VALUE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\./i;

/**
 * Ancien cookie de session (identifiant d'utilisateur signé, avant la tranche 14) : `<uuid>.<signature>`. Un jeton de session commence
 * par `s1.`. Le BFF ne peut pas vérifier la signature (le secret est celui de l'API) : il se contente de reconnaître la forme.
 */
export function hasLegacySessionCookie(cookieHeader: string | null): boolean {
  if (!cookieHeader) return false;
  for (const part of cookieHeader.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name !== "laccord_session") continue;
    let value = rest.join("=");
    try {
      value = decodeURIComponent(value);
    } catch {
      return false;
    }
    return LEGACY_VALUE.test(value);
  }
  return false;
}

/**
 * Convertit UNE fois, en amont de tout le rendu, un ancien cookie en session : un appel léger à l'API qui renvoie le cookie renouvelé
 * (relayé au navigateur et réutilisé par tous les appels suivants de la même requête, voir `cookieHeaderFor`). Sans cet appel, la
 * mise en page et la page, qui chargent en parallèle avec l'ancien cookie, déclencheraient chacune une conversion.
 * Un échec (API injoignable, grâce terminée) n'empêche rien : le rendu continue et l'API répondra elle-même 401 au besoin.
 */
export async function convertLegacySessionOnce(event: Pick<RequestEvent, "request" | "cookies">): Promise<void> {
  if (!hasLegacySessionCookie(event.request.headers.get("cookie"))) return;
  try {
    await apiFetch(event, "/auth/me", { method: "GET" });
  } catch {
    // Voir ci-dessus.
  }
}
