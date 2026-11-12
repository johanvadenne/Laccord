import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { crumbsForEvents } from "$lib/breadcrumb";
import { eventToFormValues, readEventFormValues, readInitialValues, toUpdateBody } from "$lib/eventForm";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const groupId = event.params.id;
  const eventId = event.params.eventId;
  if (!isValidId(groupId) || !isValidId(eventId)) error(404, { message: "Cet événement est introuvable." });

  let evenement;
  try {
    evenement = await api.getEvent(event, eventId);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      error(404, { message: "Cet événement est introuvable, ou vous n'y avez pas accès." });
    }
    throw err;
  }
  if (evenement.groupId !== groupId) error(404, { message: "Cet événement est introuvable." });
  if (!evenement.canEdit) {
    error(403, { message: "Cet événement ne peut plus être modifié (annulé, terminé, refusé), ou vous n'en êtes pas l'organisateur." });
  }

  const projects = await api.listProjects(event, groupId);
  const initial = eventToFormValues(evenement);
  const membership = user.memberships.find((m) => m.groupId === groupId);
  const group = { id: groupId, name: membership?.groupName ?? "" };
  return {
    group,
    evenement: { id: evenement.id, titre: evenement.titre, statut: evenement.statut },
    initial,
    projects: projects.map((p) => ({ id: p.id, name: p.name })),
    breadcrumb: crumbsForEvents(group, [
      { label: "Agenda", href: `/groupes/${groupId}/agenda` },
      { label: evenement.titre, href: `/groupes/${groupId}/evenements/${eventId}` },
      { label: "Modifier" },
    ]),
  };
};

export const actions: Actions = {
  enregistrer: async (event) => {
    const groupId = event.params.id;
    const eventId = event.params.eventId;
    if (!isValidId(groupId) || !isValidId(eventId)) return fail(400, { error: "Adresse invalide : cet événement est introuvable." });
    const form = await event.request.formData();
    const values = readEventFormValues(form);
    if (values.projectId !== "" && !isValidId(values.projectId)) return fail(400, { values, error: "Rattachement invalide." });
    const built = toUpdateBody(values, readInitialValues(form));
    if (!built.ok) return fail(400, { values, error: built.error });
    let noNotice = false;
    try {
      const updated = await api.updateEvent(event, eventId, built.body);
      noNotice = updated.avisNonEnvoye === true;
    } catch (err) {
      if (err instanceof ApiError) {
        const status = err.status === 403 || err.status === 404 || err.status === 409 ? err.status : 400;
        return fail(status, { values, error: err.message });
      }
      throw err;
    }
    throw redirect(303, `/groupes/${encodeURIComponent(groupId)}/evenements/${encodeURIComponent(eventId)}?modifie=1${noNotice ? "&sansavis=1" : ""}`);
  },
};
