import { redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { publicApi } from "$lib/server/publicApi";
import { failPublic } from "$lib/server/publicErrors";

/**
 * Confirmation de « Supprimer mes données » (tranche 12). La page est IDENTIQUE pour tout jeton (aucun appel à l'API au chargement :
 * pas d'oracle, et le droit de faire effacer ses données vaut aussi pour un lien expiré ou révoqué). L'effacement n'a lieu qu'à la
 * confirmation (POST) ; l'API répond toujours pareil.
 */
export const load: PageServerLoad = async (event) => ({ token: event.params.token });

export const actions: Actions = {
  confirmer: async (event) => {
    try {
      await publicApi.eraseMyData(event, event.params.token);
    } catch (err) {
      return failPublic(event, err, "donnees");
    }
    throw redirect(303, `/i/${encodeURIComponent(event.params.token)}/supprime`);
  },
};
