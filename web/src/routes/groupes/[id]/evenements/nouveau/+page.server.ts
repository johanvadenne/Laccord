import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { crumbsForEvents } from "$lib/breadcrumb";
import { readEventFormValues, toCreateBody } from "$lib/eventForm";
import { eventFormData } from "$lib/server/creationData";
import { creationHref, eventErrorField } from "$lib/creationResult";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const groupId = event.params.id;
  const membership = user.memberships.find((m) => m.groupId === groupId);
  if (membership?.status !== "ACTIF") {
    error(403, { message: "Seul un membre actif du groupe peut créer ou proposer un événement." });
  }
  // R-1087 : un administrateur ou un modérateur publie ; un membre simple propose (validation requise).
  const mode = membership.role === "MEMBRE" ? ("proposer" as const) : ("publier" as const);

  const data = await eventFormData(event, groupId, event.url.searchParams.get("projet"));
  const group = { id: groupId, name: membership.groupName };
  return {
    group,
    mode,
    initial: data.initial,
    projects: data.projects,
    breadcrumb: crumbsForEvents(group, [
      { label: "Agenda", href: `/groupes/${groupId}/agenda` },
      { label: mode === "proposer" ? "Proposer un événement" : "Nouvel événement" },
    ]),
  };
};

export const actions: Actions = {
  // Création (administrateur, modérateur) ou proposition (membre simple) : l'API tranche d'après le rôle réel ; le champ
  // `mode` ne choisit que la route, jamais un droit.
  enregistrer: async (event) => {
    const groupId = event.params.id;
    if (!isValidId(groupId)) return fail(400, { error: "Adresse invalide : ce groupe est introuvable." });
    const form = await event.request.formData();
    const values = readEventFormValues(form);
    const propose = form.get("mode") === "proposer";
    if (values.projectId !== "" && !isValidId(values.projectId)) return fail(400, { values, error: "Rattachement invalide." });

    const built = toCreateBody(values);
    if (!built.ok) return fail(400, { values, error: built.error, field: eventErrorField(built.error) });

    let created;
    try {
      created = propose ? await api.proposeEvent(event, groupId, built.body) : await api.createEvent(event, groupId, built.body);
    } catch (err) {
      if (err instanceof ApiError) {
        const status = err.status === 403 || err.status === 404 || err.status === 429 ? err.status : 400;
        const message =
          err.code === "PROJECT_CLOSED"
            ? "Ce projet est clos : on ne peut plus lui rattacher d'événement."
            : err.status === 403
              ? "Vous ne pouvez pas créer d'événement dans ce groupe."
              : err.message;
        return fail(status, { values, error: message });
      }
      throw err;
    }
    throw redirect(303, creationHref(groupId, propose ? "proposition" : "evenement", created.id));
  },
};
