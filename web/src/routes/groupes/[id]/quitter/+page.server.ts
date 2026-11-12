import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const membership = user.memberships.find((m) => m.groupId === event.params.id) ?? null;
  const isMember = membership?.status === "ACTIF" || membership?.status === "SUSPENDU";
  return {
    groupId: event.params.id,
    groupName: membership?.groupName ?? "",
    isMember,
    isAdmin: isMember && membership?.role === "ADMINISTRATEUR",
  };
};

export const actions: Actions = {
  // R-300 : cette action n'est atteignable qu'après la page de confirmation ci-dessus.
  default: async (event) => {
    try {
      await api.leaveGroup(event, event.params.id);
    } catch (err) {
      if (err instanceof ApiError) {
        // R-301 : le dernier administrateur est refusé avec un message explicite (code LAST_ADMIN).
        return fail(err.status === 409 ? 409 : err.status === 403 || err.status === 404 ? err.status : 400, {
          error: err.message,
          lastAdmin: err.code === "LAST_ADMIN",
        });
      }
      throw err;
    }
    // ?depart=1 : l'accueil confirme le départ (message en role="status").
    throw redirect(303, "/groupes?depart=1");
  },
};
