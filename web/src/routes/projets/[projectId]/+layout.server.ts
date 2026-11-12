import { error, redirect } from "@sveltejs/kit";
import type { LayoutServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { getProjectOnce } from "$lib/server/requestCache";
import { ApiError } from "$lib/server/apiClient";
import { crumbsForProjectPage, subpageLabelForProject } from "$lib/breadcrumb";

/**
 * Charge le projet une seule fois pour la page du projet et ses sous-pages, et
 * fournit le fil d'Ariane (Accueil > Groupe > Projet > page). Un projet
 * introuvable ou sans accès (R-311) donne `forbidden` : la page affiche un
 * message, sans rien révéler du projet.
 */
export const load: LayoutServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  try {
    const project = await getProjectOnce(event, event.params.projectId);
    const membership = user.memberships.find((m) => m.groupId === project.groupId);
    const group = { id: project.groupId, name: membership?.groupName ?? "" };
    const sub = subpageLabelForProject(event.url.pathname);
    return {
      forbidden: false as const,
      project,
      group,
      breadcrumb: crumbsForProjectPage(group, { id: project.id, name: project.name }, sub ?? undefined),
    };
  } catch (err) {
    // 403 (non-membre, suspendu) et 404 se traduisent pareil : l'existence du projet n'est pas révélée.
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      error(404, { message: "Ce projet est introuvable ou vous n'y avez pas accès." });
    }
    throw err;
  }
};
