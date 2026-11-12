import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { crumbsForSettings } from "$lib/breadcrumb";

/** « Mes appareils connectés » : sessions actives de la personne, déconnexion d'un appareil ou de tous, avec confirmation. */
export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  const { sessions } = await api.listAuthSessions(event);
  // Étape de confirmation : ?confirmer=<id de session> ou ?confirmer=tous (jamais exécutée par un simple GET).
  const asked = event.url.searchParams.get("confirmer");
  const confirming = asked === "tous" ? "tous" : sessions.some((s) => s.id === asked) ? asked : null;
  return { sessions, confirming, breadcrumb: crumbsForSettings("Sécurité") };
};

function apiFail(err: unknown) {
  if (err instanceof ApiError) return fail(err.status === 404 ? 404 : 400, { error: err.status === 404 ? "Cet appareil est déjà déconnecté." : err.message });
  throw err;
}

export const actions: Actions = {
  revoke: async (event) => {
    const form = await event.request.formData();
    const sessionId = form.get("sessionId");
    if (typeof sessionId !== "string" || sessionId.length === 0) return fail(400, { error: "Requête invalide." });
    try {
      const result = await api.revokeAuthSession(event, sessionId);
      // Déconnecter l'appareil courant = se déconnecter : le cookie a été supprimé par l'API (relayé par apiFetch).
      if (result.current) throw redirect(303, "/connexion");
    } catch (err) {
      if (err instanceof ApiError) return apiFail(err);
      throw err;
    }
    return { revoked: true };
  },

  revokeAll: async (event) => {
    try {
      await api.logoutAllSessions(event);
    } catch (err) {
      if (err instanceof ApiError) return apiFail(err);
      throw err;
    }
    throw redirect(303, "/connexion");
  },
};
