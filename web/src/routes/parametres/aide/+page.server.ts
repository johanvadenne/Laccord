import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { crumbsForSettings } from "$lib/breadcrumb";

/** Paramètres, section Aide : revoir la découverte guidée (R-1721), questions fréquentes. */
export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  return { breadcrumb: crumbsForSettings("Aide") };
};

export const actions: Actions = {
  resetDiscovery: async (event) => {
    try {
      await api.resetDiscovery(event);
    } catch (err) {
      if (err instanceof ApiError) return fail(400, { error: err.message });
      throw err;
    }
    return { reset: true };
  },
};
