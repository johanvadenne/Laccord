import type { Handle, HandleServerError } from "@sveltejs/kit";
import { convertLegacySessionOnce } from "$lib/server/legacySession";
import { isNetworkError, SERVICE_UNAVAILABLE_MESSAGE } from "$lib/server/networkError";
import { isSameOriginRequest } from "$lib/server/originGuard";
import { PUBLIC_PAGE_HEADERS } from "$lib/server/publicHeaders";
import { displayAttributes } from "$lib/display";
import { isPublicPath } from "$lib/publicRoutes";
import { isNoStorePath, NO_STORE_HEADERS } from "$lib/server/noStorePaths";

export const handle: Handle = async ({ event, resolve }) => {
  // Choix assumé : une requête non sûre SANS `Origin` ET SANS `Sec-Fetch-Site` est acceptée. Tout navigateur
  // moderne envoie l'un des deux ; leur absence désigne un client hors navigateur (curl, script, test), qui ne porte
  // pas de cookie de session ambiant à détourner (la protection CSRF vise précisément ce cas). Voir originGuard.ts.
  if (!isSameOriginRequest(event.request, event.url.origin)) {
    return new Response("Requête refusée : origine non autorisée.", {
      status: 403,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  // Ancien cookie de session : converti UNE fois ici, avant le rendu (le cookie renouvelé est réutilisé par tous les appels de la requête).
  await convertLegacySessionOnce(event);
  // Thème et palette : attributs posés sur <html> dès le rendu serveur (le load de la mise en page les calcule). Hors pages connectées : défaut.
  const response = await resolve(event, {
    transformPageChunk: ({ html }) => html.replace("%displayattrs%", event.locals.displayAttrs ?? displayAttributes(null)),
  });
  // Tout le site : le Referer ne quitte jamais l'application (liens sortants éventuels : rel=noreferrer en plus).
  response.headers.set("referrer-policy", "same-origin");
  // Pages des personnes sans compte : jamais mises en cache ni indexées, aucun Referer (tranche 12).
  if (isPublicPath(event.url.pathname)) {
    for (const [name, value] of Object.entries(PUBLIC_PAGE_HEADERS)) response.headers.set(name, value);
  }
  // Vote final secret : jamais de cache, posé ici une seule fois (page, __data.json et réponses d'action).
  if (isNoStorePath(event.url.pathname)) {
    for (const [name, value] of Object.entries(NO_STORE_HEADERS)) response.headers.set(name, value);
  }
  return response;
};

/** Une API injoignable pendant une action ou une route serveur : message français plutôt que « Internal Error ». */
export const handleError: HandleServerError = ({ error }) => {
  if (isNetworkError(error)) {
    console.error("[hooks] API injoignable", error);
    return { message: SERVICE_UNAVAILABLE_MESSAGE, unavailable: true };
  }
  return undefined;
};
