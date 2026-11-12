import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";

/**
 * Données de l'accueil en JSON, pour les mises à jour en direct (R-221) : la
 * page les relit quand le flux SSE signale un changement. Même contrôle d'accès
 * que le chargement initial (le cookie de session est relayé à l'API).
 */
// Réponse propre à la session : jamais mise en cache, et un cache intermédiaire ne doit pas la servir à un autre cookie.
const HEADERS = { "cache-control": "no-store", vary: "Cookie" } as const;

export const GET: RequestHandler = async (event) => {
  try {
    // Tranche 18 : `?liste=a-faire` relit la liste « À faire maintenant » (même contrôle d'accès, même cookie relayé à l'API).
    const body = event.url.searchParams.get("liste") === "a-faire" ? await api.getTodo(event) : await api.getHome(event);
    return json(body, { headers: HEADERS });
  } catch (err) {
    if (err instanceof ApiError) {
      return json({ error: err.code, message: err.message }, { status: err.status, headers: HEADERS });
    }
    // Erreur inattendue (réseau, bug) : journalisée côté serveur, message neutre côté client.
    console.error("[accueil/donnees] erreur inattendue lors de la lecture de l'accueil", err);
    return json({ error: "UNAVAILABLE", message: "Le serveur ne répond pas." }, { status: 502, headers: HEADERS });
  }
};
