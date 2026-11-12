import { error, redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { isValidId } from "$lib/server/apiPath";
import { isRole } from "$lib/roles";
import { crumbsForGroupPage } from "$lib/breadcrumb";

/** Transférer l'administration (zone sensible des paramètres) : choix d'UN membre actif, avant la page de confirmation. */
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
  const participants = await api.listParticipants(event, groupId);
  // Les autres administrateurs ne sont pas proposés : ils le sont déjà (transférer à l'un d'eux n'a pas de sens ; on peut seulement se retirer en changeant son propre rôle).
  const candidates = participants
    .filter((p) => p.userId !== user.id && isRole(p.role) && p.role !== "ADMINISTRATEUR")
    .map((p) => ({ userId: p.userId, name: p.name, role: p.role, suspended: p.suspended }));
  const otherAdmins = participants.filter((p) => p.userId !== user.id && p.role === "ADMINISTRATEUR").length;
  const missing = event.url.searchParams.get("choix") === "manquant";
  const group = { id: groupId, name: membership.groupName };
  return {
    groupId,
    groupName: membership.groupName,
    candidates,
    otherAdmins,
    error: missing ? "Choisissez la personne à qui transférer l'administration." : null,
    breadcrumb: [...crumbsForGroupPage(group, "x").slice(0, 2), { label: "Paramètres", href: `/groupes/${groupId}/parametres` }, { label: "Transférer l'administration" }],
  };
};
