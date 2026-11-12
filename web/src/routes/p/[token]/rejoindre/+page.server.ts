import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { rememberNext } from "$lib/server/nextRedirect";
import { isPublicTokenShape, publicApi, PublicApiError } from "$lib/server/publicApi";
import { throwPublic } from "$lib/server/publicErrors";
import { env } from "$env/dynamic/private";

/**
 * « Rejoindre le groupe dans l'application » depuis un lien public (tranche 12) : connexion / inscription, puis demande d'adhésion
 * « en attente » (validation par un administrateur). La destination est mémorisée dans un cookie court à liste blanche stricte
 * (nextRedirect.ts) : aucun paramètre d'URL libre, donc aucune redirection ouverte.
 */
export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  let groupe: string;
  try {
    groupe = (await publicApi.getPublicLink(event, event.params.token)).groupe;
  } catch (err) {
    return throwPublic(event, err);
  }
  // AUCUN cookie ici : un GET (survol, préchargement, robot) ne doit rien poser. La destination n'est mémorisée qu'au CLIC (action `connexion`).
  return { groupe, user };
};

export const actions: Actions = {
  // Clic sur « Se connecter pour rejoindre » (POST) : mémorise la destination (liste blanche stricte) puis va à la connexion.
  connexion: async (event) => {
    if (!isPublicTokenShape(event.params.token)) throw redirect(303, "/connexion");
    rememberNext(event.cookies, `/p/${event.params.token}/rejoindre`, env.NODE_ENV === "production");
    throw redirect(303, "/connexion");
  },

  rejoindre: async (event) => {
    try {
      const result = await api.joinFromPublicLink(event, event.params.token);
      return { joined: true as const, groupe: result.groupe, statut: result.statut };
    } catch (err) {
      if (err instanceof ApiError) {
        // Lien devenu indisponible entre-temps : la même page neutre que partout ailleurs.
        if (err.status === 404) return throwPublic(event, new PublicApiError(404, { error: err.code, message: err.message }, null));
        if (err.status === 401) return fail(401, { error: "Votre session a expiré : reconnectez-vous puis réessayez." });
        const status = err.status === 403 || err.status === 409 || err.status === 429 ? err.status : 400;
        return fail(status, { error: err.status === 429 ? "Trop de demandes en peu de temps. Réessayez dans un instant." : err.message });
      }
      throw err;
    }
  },
};
