import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";

/**
 * Enregistre l'ouverture d'une annonce (« Vu par X personnes »). Appelé par la page de l'annonce une fois qu'elle est
 * réellement affichée — jamais depuis un `load`, qui peut être exécuté par un simple survol (préchargement).
 * Idempotent côté API ; jamais enregistré pour l'auteur ni pour une annonce non publiée.
 */
export const POST: RequestHandler = async (event) => {
  const headers = { "cache-control": "no-store" };
  if (!isValidId(event.params.id) || !isValidId(event.params.announcementId)) {
    return json({ error: "INVALID_INPUT", message: "Identifiant d'annonce invalide." }, { status: 400, headers });
  }
  try {
    const result = await api.recordAnnouncementView(event, event.params.announcementId);
    return json(result, { headers });
  } catch (err) {
    if (err instanceof ApiError) return json({ error: err.code, message: err.message }, { status: err.status, headers });
    return json({ error: "UNAVAILABLE", message: "Le serveur ne répond pas." }, { status: 502, headers });
  }
};
