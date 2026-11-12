import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";

/**
 * R-232 : « les nouveautés disparaissent à l'ouverture du groupe ». Appelé par
 * la page du groupe une fois qu'elle est réellement affichée — jamais depuis
 * un `load`, qui peut être exécuté par un simple survol (préchargement). Les
 * actions attendues, elles, ne sont pas concernées (R-233).
 */
export const POST: RequestHandler = async (event) => {
  if (!isValidId(event.params.id)) {
    return json({ error: "INVALID_INPUT", message: "Identifiant de groupe invalide." }, { status: 400, headers: { "cache-control": "no-store" } });
  }
  try {
    await api.markAllNotificationsRead(event, event.params.id);
    const { unreadCount } = await api.getUnreadNotificationCount(event);
    return json({ unreadCount }, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    if (err instanceof ApiError) {
      return json({ error: err.code, message: err.message }, { status: err.status, headers: { "cache-control": "no-store" } });
    }
    return json({ error: "UNAVAILABLE", message: "Le serveur ne répond pas." }, { status: 502 });
  }
};
