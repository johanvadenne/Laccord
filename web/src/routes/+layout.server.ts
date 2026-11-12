import { error, redirect } from "@sveltejs/kit";
import { displayAttributes } from "$lib/display";
import type { LayoutServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isNetworkError, SERVICE_UNAVAILABLE_MESSAGE } from "$lib/server/networkError";
import { usesPublicChrome } from "$lib/publicRoutes";
import { EMPTY_NAV, FAILED_NAV, navFromHome, type NavData } from "$lib/nav";
import { getHomeOnce } from "$lib/server/requestCache";

const PENDING_DELETION_PATH = "/compte-en-suppression";

async function readNav(event: Parameters<typeof getHomeOnce>[0]): Promise<NavData> {
  try {
    return navFromHome(await getHomeOnce(event));
  } catch (err) {
    console.error("[layout] accueil illisible : menus réduits", err instanceof Error ? err.message : err);
    return FAILED_NAV;
  }
}

export const load: LayoutServerLoad = async (event) => {
  // Pages publiques (tranche 12) : aucune session lue, aucun appel à l'API ici (chaque page publique appelle l'API avec son jeton).
  if (usesPublicChrome(event.route.id)) return { user: null, unreadCount: 0, apiDown: false, nav: EMPTY_NAV };
  try {
    const me = await api.me(event);
    const locals = event.locals as App.Locals | undefined; // absent dans certains tests qui appellent load() avec un évènement minimal
    if (locals) locals.displayAttrs = displayAttributes(me.preferences);
    // Suppression du compte demandée (30 jours) : seule la page d'annulation est accessible ; aucun appel qui serait refusé par l'API.
    if (me.suppression) {
      if (event.url.pathname !== PENDING_DELETION_PATH && event.url.pathname !== "/deconnexion") redirect(303, PENDING_DELETION_PATH);
      return { user: me, unreadCount: 0, apiDown: false, nav: EMPTY_NAV };
    }
    // Tranche 6 : valeur initiale du compteur de la cloche (R-1600/1601) —
    // les mises à jour en direct passent ensuite par le flux SSE
    // (/notifications/sse, voir +layout.svelte), jamais par un re-fetch.
    // Tranche 18 : la coquille (pastille « À faire », menu et colonne des groupes) vient de l'UNIQUE lecture de l'accueil par requête de page
    // (partagée avec /groupes par requestCache). Si elle échoue, la page s'affiche quand même, avec des menus réduits à « Tous mes groupes ».
    const [{ unreadCount }, nav] = await Promise.all([api.getUnreadNotificationCount(event), readNav(event)]);
    return { user: me, unreadCount, apiDown: false, nav };
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      return { user: null, unreadCount: 0, apiDown: false, nav: EMPTY_NAV };
    }
    if (isNetworkError(err)) {
      console.error("[layout] API injoignable", err);
      // L'accueil affiche lui-même son état d'erreur avec « Réessayer » ; ailleurs, page d'erreur 503 en français.
      if (event.route.id === "/groupes" || event.route.id === "/a-faire") return { user: null, unreadCount: 0, apiDown: true, nav: FAILED_NAV };
      error(503, { message: SERVICE_UNAVAILABLE_MESSAGE, unavailable: true });
    }
    throw err;
  }
};
