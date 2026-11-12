import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { crumbsForSettings } from "$lib/breadcrumb";
import { isPalette, isTheme } from "$lib/display";

/** Paramètres, section Affichage : thème, palette, bulles (doc/parametres-utilisateur.md §5, interface-ecran-accueil.md §9). */
export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  const preferences = await api.getPreferences(event);
  return { preferences, breadcrumb: crumbsForSettings("Affichage") };
};

export const actions: Actions = {
  save: async (event) => {
    const form = await event.request.formData();
    const theme = form.get("theme");
    const palette = form.get("palette");
    if (!isTheme(theme) || !isPalette(palette)) return fail(400, { error: "Choisissez un thème et une palette parmi ceux proposés." });
    // Une case décochée n'envoie rien : l'absence vaut « désactivé ».
    const bullesNouveautes = form.get("bullesNouveautes") !== null;
    const bullesActions = form.get("bullesActions") !== null;
    try {
      await api.updatePreferences(event, { theme, palette, bullesNouveautes, bullesActions });
    } catch (err) {
      if (err instanceof ApiError) return fail(400, { error: err.message });
      throw err;
    }
    return { saved: true, bullesActions };
  },
};
