import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { downloadExportFile, NEUTRAL_LINK_MESSAGE, PublicApiError, RATE_LIMITED_MESSAGE } from "$lib/server/publicApi";

/**
 * Téléchargement d'un fichier de l'export de données par son lien (R-1332). Page PUBLIQUE par jeton : aucune session lue ; le jeton ne
 * quitte jamais ce serveur que dans l'en-tête X-Access-Token de l'appel à l'API. Tout lien indisponible (inconnu, expiré, révoqué, épuisé)
 * donne la même réponse neutre. Jamais mis en cache.
 */
export const GET: RequestHandler = async (event) => {
  const file = event.params.fichier;
  if (file !== "donnees" && file !== "lisez-moi") error(404, { message: NEUTRAL_LINK_MESSAGE, neutral: true });
  let upstream: Response | null;
  try {
    upstream = await downloadExportFile(event, event.params.token, file);
  } catch (err) {
    if (err instanceof PublicApiError && err.status === 429) error(429, { message: RATE_LIMITED_MESSAGE, retryAfter: err.retryAfter ?? undefined });
    throw err;
  }
  if (!upstream) error(404, { message: NEUTRAL_LINK_MESSAGE, neutral: true });
  const headers = new Headers();
  for (const name of ["content-type", "content-disposition"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set("cache-control", "no-store");
  headers.set("x-content-type-options", "nosniff");
  headers.set("x-robots-tag", "noindex, nofollow");
  return new Response(upstream.body, { status: 200, headers });
};
