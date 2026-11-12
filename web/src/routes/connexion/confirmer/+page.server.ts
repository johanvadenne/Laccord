import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { postAuthDestination } from "$lib/server/postAuthRedirect";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (user) throw redirect(303, user.name ? "/a-faire" : "/bienvenue");

  const token = event.url.searchParams.get("token");
  if (!token) {
    return { token: null, email: null, error: "Ce lien de connexion n'est pas valide." };
  }

  // R-114 : on consulte seulement l'état du lien ici, on ne le consomme jamais
  // par ce simple chargement de page (protection contre les anti-virus de
  // messagerie qui pré-visitent les liens automatiquement).
  try {
    const info = await api.verifyLinkInfo(event, token);
    return { token, email: info.email, error: null };
  } catch (err) {
    const message = err instanceof ApiError ? err.message : "Ce lien de connexion n'est pas valide.";
    return { token, email: null, error: message };
  }
};

export const actions: Actions = {
  default: async (event) => {
    const form = await event.request.formData();
    const token = String(form.get("token") ?? "");

    try {
      const session = await api.consumeLink(event, { token });
      throw redirect(303, postAuthDestination(session, event.cookies));
    } catch (err) {
      if (err instanceof ApiError) {
        return fail(400, { error: err.message });
      }
      throw err;
    }
  },
};
