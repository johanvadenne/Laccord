import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";

const FINISHED = new Set(["TERMINE", "PAS_RETENU", "REFUSE", "REFUSE_AU_VOTE"]);

export const load: PageServerLoad = async (event) => {
  const { user, project, forbidden } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (forbidden || !project) error(404, { message: "Ce projet est introuvable ou vous n'y avez pas accès." });

  const membership = user.memberships.find((m) => m.groupId === project.groupId);
  const allowed = membership?.status === "ACTIF" && (membership.role === "ADMINISTRATEUR" || membership.role === "MODERATEUR");
  if (!allowed) error(403, { message: "Seul un administrateur ou un modérateur peut clore ce projet." });

  // R-451 : clore un projet qui contient encore des sujets non terminés affiche un avertissement qui les liste.
  const sujets = await api.listSujets(event, project.id);
  const unfinished = sujets.filter((s) => !FINISHED.has(s.status)).map((s) => ({ id: s.id, title: s.title }));
  return { project, unfinished };
};

export const actions: Actions = {
  default: async (event) => {
    try {
      await api.closeProject(event, event.params.projectId);
    } catch (err) {
      if (err instanceof ApiError) {
        // 409 : déjà clos (autre onglet, autre administrateur) -> même résultat pour l'utilisateur.
        if (err.status === 409) throw redirect(303, `/projets/${event.params.projectId}`);
        return fail(err.status === 403 ? 403 : 400, { error: err.message });
      }
      throw err;
    }
    throw redirect(303, `/projets/${event.params.projectId}`);
  },
};
