import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { crumbsForGroupPage } from "$lib/breadcrumb";

/**
 * Confirmation du transfert de l'administration : une vraie page (jamais une boîte modale), sans saisie à retaper (la saisie du nom du groupe est
 * réservée à la suppression d'un groupe, doc/gestion-des-groupes.md §3.1). L'API fait le transfert en une seule transaction.
 */
export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  const groupId = event.params.id;
  if (!isValidId(groupId)) error(404, { message: "Ce groupe est introuvable." });
  const membership = user.memberships.find((m) => m.groupId === groupId);
  if (!(membership?.role === "ADMINISTRATEUR" && membership.status === "ACTIF")) {
    error(403, { message: "Seul un administrateur du groupe peut transférer l'administration." });
  }
  const target = event.url.searchParams.get("userId");
  if (!isValidId(target) || target === user.id) throw redirect(303, `/groupes/${groupId}/parametres/transfert?choix=manquant`);
  try {
    const card = await api.getMemberCard(event, groupId, target);
    const group = { id: groupId, name: membership.groupName };
    return {
      groupId,
      groupName: membership.groupName,
      targetUserId: target,
      targetName: card.name ?? "ce membre",
      breadcrumb: [
        ...crumbsForGroupPage(group, "x").slice(0, 2),
        { label: "Paramètres", href: `/groupes/${groupId}/parametres` },
        { label: "Transférer l'administration", href: `/groupes/${groupId}/parametres/transfert` },
        { label: "Confirmation" },
      ],
    };
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 403)) throw redirect(303, `/groupes/${groupId}/parametres/transfert?choix=manquant`);
    throw err;
  }
};

export const actions: Actions = {
  default: async (event) => {
    const groupId = event.params.id;
    if (!isValidId(groupId)) return fail(400, { error: "Adresse invalide : ce groupe est introuvable." });
    const form = await event.request.formData();
    const target = form.get("userId");
    if (!isValidId(target)) return fail(400, { error: "Choisissez la personne à qui transférer l'administration." });
    try {
      await api.transferAdministration(event, groupId, target);
    } catch (err) {
      if (err instanceof ApiError) {
        const status = err.status === 403 || err.status === 404 || err.status === 409 ? err.status : 400;
        return fail(status, { error: err.message });
      }
      throw err;
    }
    throw redirect(303, `/groupes/${groupId}/parametres?transfert=ok`);
  },
};
