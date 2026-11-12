import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { getSujetOnce } from "$lib/server/requestCache";
import { ApiError } from "$lib/server/apiClient";
import { tacheTitreSchema } from "@laccord/api/contract";
import { responsableActions } from "$lib/server/sujetContrib";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  const sujetId = event.params.sujetId;

  let sujet;
  try {
    sujet = await getSujetOnce(event, sujetId);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      return { forbidden: true, sujet: null, hideBreadcrumb: true } as const;
    }
    throw err;
  }

  const membership = user.memberships.find((m) => m.groupId === sujet.groupId);
  const isActive = membership?.status === "ACTIF";
  const isAdmin = isActive && membership?.role === "ADMINISTRATEUR";
  const isAdminOrModo = isActive && (membership?.role === "ADMINISTRATEUR" || membership?.role === "MODERATEUR");

  const [responsables, taches, memberNames] = await Promise.all([
    api.listResponsables(event, sujetId).catch(() => []),
    api.listTaches(event, sujetId).catch(() => []),
    api.listGroupMemberNames(event, sujet.groupId).catch(() => []),
  ]);

  const ownResponsable = responsables.find((r) => r.userId === user.id) ?? null;
  const isResponsable = responsables.some((r) => r.userId === user.id && r.statut === "ACCEPTE");

  return { forbidden: false as const, sujet, isActive, isAdmin, isAdminOrModo, responsables, taches, memberNames, userId: user.id, ownResponsable, isResponsable, hideBreadcrumb: true };
};

function apiFail(err: unknown, context?: string, fallbackStatus = 400) {
  if (err instanceof ApiError) {
    const status = err.status === 403 || err.status === 404 || err.status === 409 ? err.status : fallbackStatus;
    return fail(status, { error: err.message, context });
  }
  throw err;
}

export const actions: Actions = {
  designer: async (event) => {
    const form = await event.request.formData();
    const userId = String(form.get("userId") ?? "").trim();
    if (userId.length === 0) return fail(400, { error: "Choisissez un membre à désigner.", context: "responsable" });
    try {
      await api.designateResponsable(event, event.params.sujetId, { userId });
    } catch (err) {
      return apiFail(err, "responsable");
    }
    return { designated: userId };
  },

  ...responsableActions,

  creerTache: async (event) => {
    const form = await event.request.formData();
    const titre = String(form.get("titre") ?? "");
    const type = String(form.get("type") ?? "SIMPLE") as "SIMPLE" | "LIEU" | "BENEVOLES";
    const description = String(form.get("description") ?? "").trim();
    const chercheDeLAide = form.get("chercheDeLAide") === "on";
    const parsed = tacheTitreSchema.safeParse(titre);
    if (!parsed.success) {
      return fail(400, { error: parsed.error.issues[0]?.message ?? "Titre invalide.", context: "tache" });
    }
    try {
      await api.createTache(event, event.params.sujetId, { titre: parsed.data, type, description: description || undefined, chercheDeLAide });
    } catch (err) {
      return apiFail(err, "tache");
    }
    return { tacheCreated: true };
  },

  confirmerTermine: async (event) => {
    try {
      await api.confirmerTermine(event, event.params.sujetId);
    } catch (err) {
      return apiFail(err);
    }
    return { confirmed: true };
  },
};
