import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  const { token } = event.params;

  try {
    const info = await api.getInvitationPublicInfo(event, token);
    const existingMembership = user?.memberships.find((m) => m.groupId === info.groupId) ?? null;
    return { token, groupName: info.groupName, invalid: null, user, existingMembership };
  } catch (err) {
    const message =
      err instanceof ApiError
        ? err.message
        : "Cette invitation n'est plus valide. Demandez-en une nouvelle à l'administrateur du groupe.";
    return { token, groupName: null, invalid: message, user, existingMembership: null };
  }
};

export const actions: Actions = {
  default: async (event) => {
    try {
      const result = await api.joinInvitation(event, event.params.token);
      return { joined: true, status: result.status };
    } catch (err) {
      if (err instanceof ApiError) {
        return fail(400, { error: err.message });
      }
      throw err;
    }
  },
};
