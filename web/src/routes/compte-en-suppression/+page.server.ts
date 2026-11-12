import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";

/**
 * Écran affiché à la reconnexion pendant le délai de 30 jours (R-1335) : la session ne permet que d'annuler la suppression ou de se
 * déconnecter. Si aucune suppression n'est en cours, on retourne à l'accueil.
 */
export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.suppression) throw redirect(303, "/a-faire");
  return { suppression: user.suppression };
};

export const actions: Actions = {
  cancel: async (event) => {
    try {
      await api.cancelDeletion(event);
    } catch (err) {
      if (err instanceof ApiError) return fail(err.status === 404 ? 404 : 400, { error: err.status === 404 ? "Aucune suppression n'est en cours." : err.message });
      throw err;
    }
    throw redirect(303, "/a-faire");
  },
};
