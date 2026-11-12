import { error, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { contribData, readViewer } from "$lib/server/sujetContext";
import { creationNames, pageCreation } from "$lib/server/sujetContrib";

/**
 * Page de repli de la boîte « Que voulez-vous ajouter ? » d'un sujet (sans JavaScript, ou lien ouvert dans un nouvel onglet). `?onglet=` et
 * `?type=` sont validés côté serveur (liste blanche) et ne donnent AUCUN droit : les lignes absentes le sont pour de bon.
 */
export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  const viewer = await readViewer(event, user, event.params.sujetId);
  if (!viewer) error(404, { message: "Ce sujet est introuvable, ou vous n'y avez pas accès." });
  const data = await contribData(event, viewer);
  return {
    sujetId: viewer.sujet.id,
    sujetTitle: viewer.sujet.title,
    ...data,
    hideBreadcrumb: true,
  };
};

export const actions: Actions = {
  [creationNames.pour]: pageCreation("pour"),
  [creationNames.contre]: pageCreation("contre"),
  [creationNames.question]: pageCreation("question"),
  [creationNames.probleme]: pageCreation("probleme"),
  [creationNames.choix]: pageCreation("choix"),
};
