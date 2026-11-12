import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const membership = user.memberships.find((m) => m.groupId === event.params.id);
  const isAdmin = membership?.role === "ADMINISTRATEUR" && membership?.status === "ACTIF";
  const groupName = membership?.groupName ?? "";

  if (!isAdmin) error(403, { message: "Seul un administrateur du groupe peut traiter les demandes d'adhésion." });

  let requests;
  try {
    requests = await api.listMembershipRequests(event, event.params.id);
  } catch (err) {
    // Administrateur suspendu par sanction : le statut stocké reste Actif, seul le refus de l'API le révèle.
    if (err instanceof ApiError && err.status === 403) error(403, { message: "Votre participation à ce groupe est suspendue pour le moment." });
    throw err;
  }
  return { groupId: event.params.id, groupName, isAdmin: true, requests };
};

export const actions: Actions = {
  validate: async (event) => {
    const form = await event.request.formData();
    const membershipId = form.get("membershipId");
    if (!isValidId(membershipId)) return fail(400, { error: "Identifiant de demande invalide." });

    try {
      await api.validateMembership(event, event.params.id, membershipId);
    } catch (err) {
      if (err instanceof ApiError) {
        return fail(err.status === 403 ? 403 : 400, { error: err.message });
      }
      throw err;
    }
    return { validated: membershipId };
  },

  // Refus d'une demande : le demandeur en est informé (message unique sur son accueil).
  refuse: async (event) => {
    const form = await event.request.formData();
    const membershipId = form.get("membershipId");
    if (!isValidId(membershipId)) return fail(400, { error: "Identifiant de demande invalide." });

    try {
      await api.refuseMembership(event, event.params.id, membershipId);
    } catch (err) {
      if (err instanceof ApiError) {
        return fail(err.status === 403 ? 403 : 400, { error: err.message });
      }
      throw err;
    }
    return { refused: membershipId };
  },
};
