import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { isRole } from "$lib/roles";
import { crumbsForGroupPage } from "$lib/breadcrumb";
import { ROLE_FLASH_COOKIE } from "$lib/roleFlash";

/**
 * Confirmation du changement de rôle d'un membre (tranche 17, doc §4.2 « Attribuer les rôles : administrateurs »).
 * Étape 1 (GET) : le formulaire de la fiche arrive ici avec `?role=` ; cette page dit ce qui va changer. Étape 2 (POST) : l'action
 * exécute. Aucune saisie à retaper, aucun JavaScript requis. L'API reste seule juge des droits et de la règle du dernier administrateur.
 */
export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  const { id: groupId, userId } = event.params;
  if (!isValidId(groupId) || !isValidId(userId)) error(404, { message: "Cette personne n'a pas de fiche dans ce groupe." });
  const membership = user.memberships.find((m) => m.groupId === groupId);
  if (!(membership?.role === "ADMINISTRATEUR" && membership.status === "ACTIF")) {
    error(403, { message: "Seul un administrateur du groupe peut gérer les rôles." });
  }
  const requested = event.url.searchParams.get("role");
  if (!isRole(requested)) throw redirect(303, `/groupes/${groupId}/membres/${userId}#role`);
  try {
    const card = await api.getMemberCard(event, groupId, userId);
    if (!isRole(card.role)) error(404, { message: "Cette personne n'a pas de fiche dans ce groupe." });
    const group = { id: groupId, name: membership.groupName };
    return {
      groupId,
      userId,
      groupName: membership.groupName,
      name: card.name ?? "ce membre",
      self: card.self,
      currentRole: card.role,
      requestedRole: requested,
      breadcrumb: [
        ...crumbsForGroupPage(group, "x").slice(0, 2),
        { label: "Participants", href: `/groupes/${groupId}?onglet=participants` },
        { label: card.name ?? "Membre", href: `/groupes/${groupId}/membres/${userId}` },
        { label: "Changer le rôle" },
      ],
    };
  } catch (err) {
    if (err instanceof ApiError) {
      if (err.status === 404) error(404, { message: "Cette personne n'a pas de fiche dans ce groupe." });
      if (err.status === 403) error(403, { message: "Seuls les membres actifs du groupe peuvent consulter cette page." });
    }
    throw err;
  }
};

export const actions: Actions = {
  default: async (event) => {
    const { id: groupId, userId } = event.params;
    if (!isValidId(groupId) || !isValidId(userId)) return fail(400, { error: "Adresse invalide : cette personne est introuvable." });
    const form = await event.request.formData();
    const role = form.get("role");
    if (!isRole(role)) return fail(400, { error: "Choisissez l'un des trois rôles : administrateur, modérateur ou membre." });
    let unchanged = false;
    try {
      const result = await api.changeMemberRole(event, groupId, userId, role);
      unchanged = result.previousRole === result.role;
    } catch (err) {
      if (err instanceof ApiError) {
        // Le message de l'API est relayé tel quel (dernier administrateur, cible non active, droits perdus entre-temps...).
        const status = err.status === 403 || err.status === 404 || err.status === 409 ? err.status : 400;
        return fail(status, { error: err.message, lastAdmin: err.code === "LAST_ADMIN" });
      }
      throw err;
    }
    event.cookies.set(ROLE_FLASH_COOKIE, unchanged ? "inchange" : "modifie", { path: "/", httpOnly: true, sameSite: "lax", maxAge: 60 });
    throw redirect(303, `/groupes/${groupId}/membres/${userId}#role`);
  },
};
