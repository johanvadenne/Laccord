import { redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { publicApi } from "$lib/server/publicApi";
import { failPublic } from "$lib/server/publicErrors";

/**
 * « Ne plus jamais m'écrire » (tranche 12). Ouvrir la page ne change RIEN (les messageries et antivirus visitent les liens) et n'appelle
 * même pas l'API : elle est identique pour tout jeton (aucun oracle). L'opposition n'est enregistrée que par l'envoi du formulaire
 * (POST) ; l'API répond TOUJOURS pareil, avec un jeton d'opposition dédié (sans durée) comme avec un jeton d'invitation.
 */
export const load: PageServerLoad = async (event) => ({ token: event.params.token });

export const actions: Actions = {
  confirmer: async (event) => {
    try {
      await publicApi.confirmOptOut(event, event.params.token);
    } catch (err) {
      return failPublic(event, err, "opposition");
    }
    throw redirect(303, `/ne-plus-ecrire/${encodeURIComponent(event.params.token)}/fait`);
  },
};
