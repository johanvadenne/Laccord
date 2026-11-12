import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const membership = user.memberships.find((m) => m.groupId === event.params.id);
  const groupName = membership?.groupName ?? "";
  if (!membership) {
    return { groupId: event.params.id, groupName, isMember: false as const, sanctions: [] };
  }

  // Volontairement accessible même si le membre est actuellement Suspendu :
  // c'est précisément quand on doit pouvoir consulter/contester sa sanction.
  const sanctions = await api.listOwnSanctions(event, event.params.id);
  return { groupId: event.params.id, groupName, isMember: true as const, sanctions };
};

function apiFail(err: unknown) {
  if (err instanceof ApiError) return fail(err.status === 403 || err.status === 404 || err.status === 409 ? err.status : 400, { error: err.message });
  throw err;
}

export const actions: Actions = {
  contester: async (event) => {
    const form = await event.request.formData();
    const sanctionId = String(form.get("sanctionId") ?? "");
    const commentaire = String(form.get("commentaire") ?? "").trim();
    if (commentaire.length === 0) {
      return fail(400, { error: "Le commentaire de contestation est obligatoire.", context: sanctionId });
    }
    try {
      await api.contestSanction(event, sanctionId, { commentaire });
    } catch (err) {
      return apiFail(err);
    }
    return { contested: sanctionId };
  },
};
