import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { readViewer } from "$lib/server/sujetContext";

/**
 * Page de confirmation de l'action grave « Clore le débat » (tranche 20, A-4) : même schéma que `/projets/<id>/cloturer`. Seul l'administrateur
 * du groupe, au statut Débat, y accède ; l'API refuse de toute façon. L'ancienne adresse `/sujets/<id>?/clotureDebat` reste appelable.
 */
export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  const viewer = await readViewer(event, user, event.params.sujetId);
  if (!viewer) error(404, { message: "Ce sujet est introuvable, ou vous n'y avez pas accès." });
  if (!viewer.isAdmin) error(403, { message: "Seul un administrateur du groupe peut clore le débat." });
  if (viewer.sujet.status !== "DEBAT") throw redirect(303, `/sujets/${encodeURIComponent(viewer.sujet.id)}`);
  return { sujetId: viewer.sujet.id, sujetTitle: viewer.sujet.title, hideBreadcrumb: true };
};

export const actions: Actions = {
  default: async (event) => {
    try {
      await api.closeDebat(event, event.params.sujetId);
    } catch (err) {
      if (err instanceof ApiError) {
        // 409 : déjà clos (autre onglet, autre administrateur) -> même résultat pour la personne.
        if (err.status === 409) throw redirect(303, `/sujets/${encodeURIComponent(event.params.sujetId)}`);
        return fail(err.status === 403 ? 403 : 400, { error: err.message });
      }
      throw err;
    }
    throw redirect(303, `/sujets/${encodeURIComponent(event.params.sujetId)}/compte-rendu?publie=cloture`);
  },
};
