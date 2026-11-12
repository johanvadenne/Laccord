import { redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";
import { isDirectCreation } from "$lib/addOptions";
import { listPayload, paramsOf } from "$lib/server/addData";

/**
 * Page de repli de la boîte « Que voulez-vous ajouter ? » (sans JavaScript, ou lien ouvert dans un nouvel onglet). Le contexte
 * (`?groupe=`, `?projet=`) est validé côté serveur ; un contexte inconnu ou sans droit est ignoré, sans erreur.
 */
export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  const payload = await listPayload(event, user.memberships, paramsOf(event.url));
  if (payload.view !== "liste") throw new Error("payload inattendu");
  // « Ajouter » depuis l'onglet Annonces ou Agenda : sans JavaScript, on va droit à la page du formulaire (si la ligne est permise à ce rôle ;
  // sinon la liste s'affiche). Le contexte et le droit viennent du serveur, jamais de l'adresse.
  const direct = paramsOf(event.url).ajout;
  if (isDirectCreation(direct)) {
    const row = payload.rows.find((r) => r.key === direct);
    if (row) throw redirect(303, row.href);
  }
  return {
    rows: payload.rows,
    group: payload.group,
    choose: payload.choose,
    breadcrumb: payload.group
      ? [{ label: "Accueil", href: "/a-faire" }, { label: payload.group.name, href: `/groupes/${payload.group.id}` }, { label: "Ajouter" }]
      : [{ label: "Accueil", href: "/a-faire" }, { label: "Ajouter" }],
  };
};
