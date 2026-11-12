import { error, redirect } from "@sveltejs/kit";
import type { LayoutServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { getSujetOnce, getProjectOnce } from "$lib/server/requestCache";
import { ApiError } from "$lib/server/apiClient";
import { crumbsForSujetPage, subpageLabelForSujet } from "$lib/breadcrumb";

/**
 * Contexte commun à la page d'un sujet et à toutes ses sous-pages (compte
 * rendu, points d'accord, vote final, réalisation, choix, problèmes,
 * questions) : fil d'Ariane Accueil > Groupe > Projet > Sujet > page, et état
 * « projet clos » (lecture seule, R-320) pour afficher le bandeau et
 * désactiver les formulaires d'un seul endroit.
 */
export const load: LayoutServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  try {
    const sujet = await getSujetOnce(event, event.params.sujetId);
    const project = await getProjectOnce(event, sujet.projectId);
    const group = { id: sujet.groupId, name: user.memberships.find((m) => m.groupId === sujet.groupId)?.groupName ?? "" };
    const sub = subpageLabelForSujet(event.url.pathname);
    return {
      projectClosedAt: sujet.projectClosedAt,
      projectHref: `/projets/${project.id}`,
      projectName: project.name,
      breadcrumb: crumbsForSujetPage(group, { id: project.id, name: project.name }, { id: sujet.id, title: sujet.title }, sub),
    };
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      // Non-membre, suspendu, proposition en attente d'un autre membre ou sujet inconnu : même 404 neutre.
      error(404, { message: "Ce sujet est introuvable, ou vous n'y avez pas accès." });
    }
    throw err;
  }
};
