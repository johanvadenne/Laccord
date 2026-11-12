import { fail, redirect } from "@sveltejs/kit";
import { displayNameSchema } from "@laccord/api/contract";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { isValidId } from "$lib/server/apiPath";
import { ApiError } from "$lib/server/apiClient";
import { crumbsForSettings } from "$lib/breadcrumb";

/** Paramètres, section Profil : nom principal (R-1300) et nom par groupe (R-1301 à R-1304). */
export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  const { groupes } = await api.getGroupNames(event);
  return { groupes, breadcrumb: crumbsForSettings() };
};

function firstIssue(raw: FormDataEntryValue | null): { ok: true; value: string } | { ok: false; message: string } {
  const parsed = displayNameSchema.safeParse(typeof raw === "string" ? raw : "");
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, message: parsed.error.issues[0]?.message ?? "Nom invalide." };
}

function apiFail(err: unknown, scope: string) {
  if (err instanceof ApiError) return fail(err.status === 409 ? 409 : err.status === 403 ? 403 : 400, { error: err.message, scope });
  throw err;
}

export const actions: Actions = {
  name: async (event) => {
    const form = await event.request.formData();
    const name = firstIssue(form.get("name"));
    if (!name.ok) return fail(400, { error: name.message, scope: "name" });
    try {
      await api.updateProfile(event, name.value);
    } catch (err) {
      return apiFail(err, "name");
    }
    return { nameUpdated: true };
  },

  groupName: async (event) => {
    const form = await event.request.formData();
    const groupId = form.get("groupId");
    if (!isValidId(groupId)) return fail(400, { error: "Requête invalide.", scope: "group" });
    const raw = form.get("name");
    const clear = form.get("clear") !== null || (typeof raw === "string" && raw.trim().length === 0);
    let name: string | null = null;
    if (!clear) {
      const checked = firstIssue(raw);
      if (!checked.ok) return fail(400, { error: checked.message, scope: "group", groupId });
      name = checked.value;
    }
    try {
      await api.setGroupName(event, groupId, name);
    } catch (err) {
      const failure = apiFail(err, "group");
      return failure;
    }
    return { groupUpdated: groupId, cleared: name === null };
  },
};
