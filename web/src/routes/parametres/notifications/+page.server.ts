import { fail, redirect } from "@sveltejs/kit";
import { groupNotificationModeSchema, notificationCanalEmailSchema } from "@laccord/api/contract";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { crumbsForSettings } from "$lib/breadcrumb";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const preferences = await api.getNotificationPreferences(event);
  const modeByGroupId = new Map(preferences.groups.map((g) => [g.groupId, g.mode]));

  const groups = user.memberships.map((m) => ({
    groupId: m.groupId,
    groupName: m.groupName,
    mode: modeByGroupId.get(m.groupId) ?? "DEFAUT",
  }));

  return { general: preferences.general, groups, breadcrumb: crumbsForSettings("Notifications") };
};

function apiFail(err: unknown) {
  if (err instanceof ApiError) return fail(err.status === 403 ? 403 : 400, { error: err.message });
  throw err;
}

export const actions: Actions = {
  setGeneral: async (event) => {
    const form = await event.request.formData();
    const parsed = notificationCanalEmailSchema.safeParse(form.get("canalEmail"));
    if (!parsed.success) return fail(400, { error: "Préférence invalide." });
    try {
      await api.setGeneralNotificationPreference(event, parsed.data);
    } catch (err) {
      return apiFail(err);
    }
    return { generalUpdated: true };
  },

  setGroup: async (event) => {
    const form = await event.request.formData();
    const groupId = form.get("groupId");
    const parsedMode = groupNotificationModeSchema.safeParse(form.get("mode"));
    if (typeof groupId !== "string" || groupId.length === 0 || !parsedMode.success) {
      return fail(400, { error: "Requête invalide." });
    }
    try {
      await api.setGroupNotificationPreference(event, groupId, parsedMode.data);
    } catch (err) {
      return apiFail(err);
    }
    return { groupUpdated: groupId };
  },
};
