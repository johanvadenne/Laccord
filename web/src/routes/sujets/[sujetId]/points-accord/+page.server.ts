import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { getSujetOnce } from "$lib/server/requestCache";
import { ApiError } from "$lib/server/apiClient";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  const sujetId = event.params.sujetId;

  let sujet;
  let others;
  try {
    sujet = await getSujetOnce(event, sujetId);
    others = await api.listOtherPointsAccord(event, sujetId);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      return { forbidden: true, sujet: null, others: [], isAdminOrModo: false, hideBreadcrumb: true } as const;
    }
    throw err;
  }

  const membership = user.memberships.find((m) => m.groupId === sujet.groupId);
  const isAdminOrModo = membership?.status === "ACTIF" && (membership.role === "ADMINISTRATEUR" || membership.role === "MODERATEUR");

  return { forbidden: false as const, sujet, others, isAdminOrModo, hideBreadcrumb: true };
};

export const actions: Actions = {
  validerPointAccord: async (event) => {
    const form = await event.request.formData();
    const argumentId = String(form.get("argumentId") ?? "");
    try {
      await api.validatePointAccord(event, argumentId);
    } catch (err) {
      if (err instanceof ApiError) {
        const status = err.status === 403 || err.status === 404 || err.status === 409 ? err.status : 400;
        return fail(status, { error: err.message });
      }
      throw err;
    }
    return { validated: argumentId };
  },
};
