import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { dialogPayload, paramsOf } from "$lib/server/addData";

// Réponse propre à la session : jamais mise en cache, et un cache intermédiaire ne doit pas la servir à un autre cookie.
const HEADERS = { "cache-control": "no-store", vary: "Cookie" } as const;

/**
 * Données JSON de la boîte « Ajouter » (même URL que la page de repli : SvelteKit répond ici quand le navigateur n'attend pas du HTML).
 * Mêmes contrôles que les pages de repli ; lecture seule, aucune création.
 */
export const GET: RequestHandler = async (event) => {
  try {
    const me = await api.me(event);
    const payload = await dialogPayload(event, me.memberships, paramsOf(event.url));
    return json(payload, { headers: HEADERS });
  } catch (err) {
    if (err instanceof ApiError) {
      return json({ error: err.code, message: err.message }, { status: err.status, headers: HEADERS });
    }
    console.error("[ajouter] erreur inattendue", err);
    return json({ error: "UNAVAILABLE", message: "Le serveur ne répond pas." }, { status: 502, headers: HEADERS });
  }
};
