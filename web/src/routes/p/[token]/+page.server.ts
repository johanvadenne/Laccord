import type { PageServerLoad } from "./$types";
import { publicApi } from "$lib/server/publicApi";
import { throwPublic } from "$lib/server/publicErrors";

/**
 * Lien public en LECTURE SEULE (tranche 12), sans compte ni cookie : l'élément (titre, texte, date, lieu, statut) et rien d'autre.
 * Jeton inconnu, expiré, désactivé : la même page neutre (404). Le jeton n'est jamais journalisé ni envoyé en Referer.
 */
export const load: PageServerLoad = async (event) => {
  try {
    const lien = await publicApi.getPublicLink(event, event.params.token);
    return { lien, joinHref: `/p/${encodeURIComponent(event.params.token)}/rejoindre` };
  } catch (err) {
    return throwPublic(event, err);
  }
};
