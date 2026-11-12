import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { INVITE_REFUS, readInvitations } from "$lib/server/addData";

async function requireActiveAdminMembership(event: Parameters<PageServerLoad>[0]) {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const membership = user.memberships.find((m) => m.groupId === event.params.id);
  return { user, membership };
}

export const load: PageServerLoad = async (event) => {
  const { user, membership } = await requireActiveAdminMembership(event);
  const isAdmin = membership?.role === "ADMINISTRATEUR" && membership?.status === "ACTIF";
  if (!isAdmin) error(403, { message: "Seul un administrateur du groupe peut inviter de nouveaux membres." });
  // Cette page porte des jetons d'invitation : jamais mise en cache (ni par le navigateur au bouton Retour, ni par un intermédiaire).
  event.setHeaders({ "cache-control": "no-store" });
  // TOUS les liens ACTIFS (route de lecture, administrateur seulement). Jamais de création ici : « Créer un lien » est une action explicite.
  const { invitations, listFailed, denied } = await readInvitations(event, event.params.id);
  if (denied) error(403, { message: INVITE_REFUS });
  return {
    groupId: event.params.id,
    groupName: membership?.groupName ?? "",
    isAdmin,
    userName: user.name,
    invitations,
    listFailed,
  };
};

export const actions: Actions = {
  generate: async (event) => {
    try {
      const invitation = await api.createInvitation(event, event.params.id);
      return { invitation };
    } catch (err) {
      if (err instanceof ApiError) {
        return fail(err.status === 403 ? 403 : 400, { error: err.message });
      }
      throw err;
    }
  },

  revoke: async (event) => {
    const form = await event.request.formData();
    const invitationId = String(form.get("invitationId") ?? "");
    try {
      await api.revokeInvitation(event, event.params.id, invitationId);
      return { revoked: true };
    } catch (err) {
      if (err instanceof ApiError) {
        return fail(err.status === 403 ? 403 : 400, { error: err.message });
      }
      throw err;
    }
  },
};
