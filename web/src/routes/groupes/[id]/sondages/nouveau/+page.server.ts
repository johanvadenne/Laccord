import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { crumbsForPolls } from "$lib/breadcrumb";
import { readPollFormValues, toCreateBody } from "$lib/pollForm";
import { pollFormData } from "$lib/server/creationData";
import { creationHref, pollErrorField } from "$lib/creationResult";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const groupId = event.params.id;
  if (!isValidId(groupId)) error(404, { message: "Ce groupe est introuvable." });
  const membership = user.memberships.find((m) => m.groupId === groupId);
  // R-1110 : seuls les administrateurs et modérateurs actifs créent un sondage (l'API le vérifie aussi).
  if (membership?.status !== "ACTIF" || membership.role === "MEMBRE") {
    error(403, { message: "Seuls les administrateurs et les modérateurs du groupe peuvent créer un sondage." });
  }

  const data = await pollFormData(event, groupId, event.url.searchParams.get("projet"), event.url.searchParams.get("type"));
  const group = { id: groupId, name: membership.groupName };
  return {
    group,
    initial: data.initial,
    projects: data.projects,
    defaultDays: data.defaultDays,
    anonMin: data.anonMin,
    breadcrumb: crumbsForPolls(group, [{ label: "Sondages", href: `/groupes/${groupId}/sondages` }, { label: "Nouveau sondage" }]),
  };
};

export const actions: Actions = {
  enregistrer: async (event) => {
    const groupId = event.params.id;
    if (!isValidId(groupId)) return fail(400, { error: "Adresse invalide : ce groupe est introuvable." });
    const form = await event.request.formData();
    const values = readPollFormValues(form);
    if (values.projectId !== "" && !isValidId(values.projectId)) return fail(400, { values, error: "Rattachement invalide." });

    const built = toCreateBody(values);
    if (!built.ok) return fail(400, { values, error: built.error, field: pollErrorField(built.error) });

    let created;
    try {
      created = await api.createPoll(event, groupId, built.body);
    } catch (err) {
      if (err instanceof ApiError) {
        const status = err.status === 403 || err.status === 404 || err.status === 429 ? err.status : 400;
        const message =
          err.code === "PROJECT_CLOSED"
            ? "Ce projet est clos : on ne peut plus lui rattacher de sondage."
            : err.status === 403
              ? "Vous ne pouvez pas créer de sondage dans ce groupe."
              : err.status === 429
                ? "Vous avez créé beaucoup de sondages en peu de temps. Réessayez un peu plus tard."
                : err.message;
        return fail(status, { values, error: message });
      }
      throw err;
    }
    throw redirect(303, creationHref(groupId, "sondage", created.id));
  },
};
