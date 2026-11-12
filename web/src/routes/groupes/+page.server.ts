import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { SERVICE_UNAVAILABLE_MESSAGE } from "$lib/server/networkError";
import { getHomeOnce } from "$lib/server/requestCache";

export const load: PageServerLoad = async (event) => {
  const { user, apiDown } = await event.parent();
  // API injoignable (voir +layout.server.ts) : l'accueil affiche son état d'erreur avec « Réessayer », sans rediriger.
  if (apiDown) {
    return { groupes: [], generatedAt: null as string | null, loadError: SERVICE_UNAVAILABLE_MESSAGE, departed: false };
  }
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const departed = event.url.searchParams.get("depart") === "1";

  // Une seule lecture agrégée (GET /accueil) : groupes triés, indicateurs et
  // lignes d'information déjà calculés côté API (R-211, R-220, R-230/R-231).
  try {
    const home = await getHomeOnce(event);
    return { groupes: home.groupes, generatedAt: home.generatedAt as string | null, loadError: null as string | null, departed };
  } catch (err) {
    // Erreur de chargement : message clair et bouton « Réessayer » (fiche accueil, section 8).
    const message = err instanceof ApiError ? err.message : SERVICE_UNAVAILABLE_MESSAGE;
    return { groupes: [], generatedAt: null as string | null, loadError: message, departed };
  }
};

function failFrom(err: unknown) {
  if (err instanceof ApiError) {
    return fail(err.status === 403 || err.status === 404 || err.status === 409 ? err.status : 400, { error: err.message });
  }
  throw err;
}

/** Identifiant de groupe du formulaire, ou `null` s'il n'a pas la forme d'un identifiant (SEC-1 : jamais transmis à l'API). */
async function groupIdOf(event: Parameters<Actions[string]>[0]): Promise<string | null> {
  const form = await event.request.formData();
  const value = form.get("groupId");
  return isValidId(value) ? value : null;
}

const INVALID_ID = () => fail(400, { error: "Identifiant de groupe invalide." });

export const actions: Actions = {
  // R-240 : efface les nouveautés du groupe, jamais ses actions attendues.
  lire: async (event) => {
    const groupId = await groupIdOf(event);
    if (groupId === null) return INVALID_ID();
    try {
      await api.markAllNotificationsRead(event, groupId);
    } catch (err) {
      return failFrom(err);
    }
    return { message: "Les nouveautés de ce groupe sont marquées comme lues." };
  },

  epingler: async (event) => {
    const groupId = await groupIdOf(event);
    if (groupId === null) return INVALID_ID();
    try {
      await api.pinGroup(event, groupId);
    } catch (err) {
      return failFrom(err);
    }
    return { message: "Groupe épinglé en haut de la liste." };
  },

  desepingler: async (event) => {
    const groupId = await groupIdOf(event);
    if (groupId === null) return INVALID_ID();
    try {
      await api.unpinGroup(event, groupId);
    } catch (err) {
      return failFrom(err);
    }
    return { message: "Groupe désépinglé." };
  },

  // R-225 : alternative accessible au glisser-déposer.
  monter: async (event) => {
    const groupId = await groupIdOf(event);
    if (groupId === null) return INVALID_ID();
    try {
      await api.moveGroup(event, groupId, "UP");
    } catch (err) {
      return failFrom(err);
    }
    return { message: "Groupe épinglé monté d'un cran." };
  },

  descendre: async (event) => {
    const groupId = await groupIdOf(event);
    if (groupId === null) return INVALID_ID();
    try {
      await api.moveGroup(event, groupId, "DOWN");
    } catch (err) {
      return failFrom(err);
    }
    return { message: "Groupe épinglé descendu d'un cran." };
  },

  annuler: async (event) => {
    const groupId = await groupIdOf(event);
    if (groupId === null) return INVALID_ID();
    try {
      await api.cancelMembershipRequest(event, groupId);
    } catch (err) {
      return failFrom(err);
    }
    return { message: "Votre demande d'adhésion est annulée." };
  },

  acquitter: async (event) => {
    const groupId = await groupIdOf(event);
    if (groupId === null) return INVALID_ID();
    try {
      await api.acknowledgeRefusal(event, groupId);
    } catch (err) {
      return failFrom(err);
    }
    return { message: "C'est noté : le groupe est retiré de votre liste." };
  },
};
