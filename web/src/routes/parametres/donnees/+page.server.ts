import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { isValidId } from "$lib/server/apiPath";
import { ApiError } from "$lib/server/apiClient";
import { crumbsForSettings } from "$lib/breadcrumb";

/** Paramètres, section Mes données : copie de ses données (R-1330 à R-1332) et accès à la suppression du compte. */
export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  const exportStatus = await api.getExportStatus(event);
  return { exportStatus, breadcrumb: crumbsForSettings("Mes données") };
};

export const actions: Actions = {
  requestExport: async (event) => {
    try {
      await api.requestExport(event);
    } catch (err) {
      if (err instanceof ApiError) return fail(err.status === 409 || err.status === 429 ? err.status : 400, { error: err.message });
      throw err;
    }
    return { requested: true };
  },

  revokeExport: async (event) => {
    const form = await event.request.formData();
    const exportId = form.get("exportId");
    if (!isValidId(exportId)) return fail(400, { error: "Requête invalide." });
    try {
      await api.revokeExport(event, exportId);
    } catch (err) {
      if (err instanceof ApiError) return fail(err.status === 404 ? 404 : 400, { error: err.status === 404 ? "Cette demande n'est plus active." : err.message });
      throw err;
    }
    return { revoked: true };
  },
};
