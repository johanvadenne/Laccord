import { error, redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { crumbsForGroupPage } from "$lib/breadcrumb";
import { ROLE_FLASH_COOKIE } from "$lib/roleFlash";

/**
 * Fiche d'un membre (doc/fiche-membre-et-decouverte.md partie A). Aucune fiche pour un membre anonyme, un ancien membre, une demande en
 * attente ou un compte supprimé : l'API répond 404 (identique pour tous ces cas), jamais une page vide.
 */
export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  const { id: groupId, userId } = event.params;
  if (!isValidId(groupId) || !isValidId(userId)) error(404, { message: "Cette personne n'a pas de fiche dans ce groupe." });
  const membership = user.memberships.find((m) => m.groupId === groupId);
  // Tranche 17 : la section « Rôle dans le groupe » n'existe que pour un administrateur actif (l'API refuse de toute façon les autres).
  const isAdmin = membership?.role === "ADMINISTRATEUR" && membership.status === "ACTIF";
  // Message de retour d'un changement de rôle : cookie à usage unique posé par l'action (jamais une adresse que l'on pourrait forger ni rejouer).
  const flash = event.cookies.get(ROLE_FLASH_COOKIE);
  if (flash !== undefined) event.cookies.delete(ROLE_FLASH_COOKIE, { path: "/" });
  const roleMessage = (flash === "modifie" || flash === "inchange") && membership?.status === "ACTIF" ? flash : null;
  try {
    const card = await api.getMemberCard(event, groupId, userId);
    // Y a-t-il un AUTRE administrateur actif que cette personne ? (sinon elle ne peut pas être rétrogradée : on le dit avant de proposer le choix.)
    const hasOtherAdmin = isAdmin
      ? await api
          .listParticipants(event, groupId)
          .then((people) => people.some((p) => p.role === "ADMINISTRATEUR" && p.userId !== userId))
          .catch((err: unknown) => {
            if (err instanceof ApiError) return true; // en cas de doute, l'API tranche au moment de la confirmation
            throw err;
          })
      : true;
    const group = { id: groupId, name: membership?.groupName ?? "Groupe" };
    return {
      card,
      groupId,
      canManageRole: isAdmin && !card.suspended,
      suspendedTarget: isAdmin && card.suspended,
      onlyAdmin: !hasOtherAdmin,
      roleMessage,
      breadcrumb: [...crumbsForGroupPage(group, "x").slice(0, 2), { label: "Participants", href: `/groupes/${groupId}?onglet=participants` }, { label: "Fiche d'un membre" }],
    };
  } catch (err) {
    if (err instanceof ApiError) {
      if (err.status === 404) error(404, { message: "Cette personne n'a pas de fiche dans ce groupe." });
      if (err.status === 403) error(403, { message: "Seuls les membres actifs du groupe peuvent consulter la fiche d'un membre." });
    }
    throw err;
  }
};
