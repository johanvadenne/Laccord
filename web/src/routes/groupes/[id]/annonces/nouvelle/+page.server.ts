import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { crumbsForAnnouncements } from "$lib/breadcrumb";
import { readFormValues, toCreateBody } from "$lib/announcementForm";
import { announcementFormData } from "$lib/server/creationData";
import { announcementErrorField, creationHref } from "$lib/creationResult";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const groupId = event.params.id;
  const membership = user.memberships.find((m) => m.groupId === groupId);
  const isAdmin = membership?.status === "ACTIF" && membership.role === "ADMINISTRATEUR";
  const isAdminOrModo = isAdmin || (membership?.status === "ACTIF" && membership.role === "MODERATEUR");
  if (!isAdminOrModo) {
    error(403, { message: "Seuls les administrateurs et les modérateurs du groupe peuvent publier une annonce." });
  }

  const data = await announcementFormData(event, groupId, !!isAdmin, event.url.searchParams.get("projet"));
  const group = { id: groupId, name: membership?.groupName ?? "" };
  return {
    group,
    breadcrumb: crumbsForAnnouncements(group, [{ label: "Annonces", href: `/groupes/${groupId}/annonces` }, { label: "Nouvelle annonce" }]),
    projects: data.projects,
    initial: data.initial,
    canUrgent: data.canUrgent,
    readDefaults: data.readDefaults,
  };
};

export const actions: Actions = {
  // Publier : un niveau URGENT passe d'abord par l'étape de confirmation (R-1021), puis seulement est envoyé avec
  // `confirmeUrgent` (l'API refuse de toute façon une annonce urgente non confirmée).
  publier: async (event) => {
    const groupId = event.params.id;
    if (!isValidId(groupId)) return fail(400, { error: "Adresse invalide : ce groupe est introuvable." });
    const form = await event.request.formData();
    const values = readFormValues(form);
    const confirmed = form.get("confirmeUrgent") === "1";
    if (values.projectId !== "" && !isValidId(values.projectId)) return fail(400, { values, error: "Rattachement invalide." });

    const built = toCreateBody(values, confirmed);
    if (!built.ok) return fail(400, { values, error: built.error, field: announcementErrorField(built.error) });
    if (values.niveau === "URGENT" && !confirmed) return { values, confirmUrgent: true as const };

    let created;
    try {
      created = await api.createAnnouncement(event, groupId, built.body);
    } catch (err) {
      if (err instanceof ApiError) {
        const status = err.status === 403 || err.status === 404 ? err.status : 400;
        return fail(status, { values, error: err.message });
      }
      throw err;
    }
    throw redirect(303, creationHref(groupId, values.publish === "later" ? "programmee" : "annonce", created.id));
  },

  // « Revenir au formulaire » depuis l'étape de confirmation : on rend les valeurs saisies, sans rien envoyer.
  revenir: async (event) => {
    const form = await event.request.formData();
    return { values: readFormValues(form) };
  },
};
