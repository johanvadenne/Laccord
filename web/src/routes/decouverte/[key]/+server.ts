import { json, redirect } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { sanitizeInternalPath } from "$lib/server/safeInternalPath";

const KEYS = new Set(["SUJET", "PARTICIPER", "VOTE", "PROJET", "POINT_ACCORD", "TACHE"]);

/**
 * « Compris » sur une explication de la découverte (R-1720 : une seule fois). Appelé en JavaScript (réponse JSON) ou par un formulaire natif
 * (redirection vers la page d'origine, chemin interne seulement). Idempotent côté API.
 */
export const POST: RequestHandler = async (event) => {
  const key = event.params.key;
  const wantsJson = (event.request.headers.get("accept") ?? "").includes("application/json");
  // Protection CSRF : le controle d'origine de hooks.server.ts laisse passer une requete SANS Origin ni Sec-Fetch-Site (client hors navigateur).
  // Ici on exige donc, en JavaScript, un en-tete personnalise (impossible a poser depuis un autre site sans autorisation CORS) et, pour un
  // formulaire natif, l'en-tete Origin (toujours envoye par un navigateur sur un POST).
  const headers = event.request.headers;
  if (wantsJson ? headers.get("x-laccord-request") !== "1" : !headers.get("origin") && !headers.get("sec-fetch-site")) {
    return new Response("Requête refusée.", { status: 403, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  if (!KEYS.has(key)) {
    return wantsJson ? json({ error: "Explication inconnue." }, { status: 400 }) : new Response("Explication inconnue.", { status: 400 });
  }
  try {
    await api.markDiscoverySeen(event, key);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) throw redirect(303, "/connexion");
    // Une erreur de l'API est relayee avec son statut (4xx) ; une panne (5xx, API injoignable) reste une erreur serveur, jamais un 400.
    if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
      return wantsJson ? json({ error: err.message }, { status: err.status }) : new Response("Erreur.", { status: err.status });
    }
    throw err;
  }
  if (wantsJson) return json({ seen: true });
  const form = await event.request.formData().catch(() => null);
  const back = form?.get("retour");
  throw redirect(303, sanitizeInternalPath(typeof back === "string" ? back : "/groupes", "/groupes"));
};
