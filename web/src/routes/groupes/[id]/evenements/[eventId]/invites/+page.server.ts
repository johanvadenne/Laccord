import { error, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { createLinkAction, disableLinkAction, inviteAction, invitationAction } from "$lib/server/externalActions";
import { crumbsForEvents } from "$lib/breadcrumb";
import { toLocalInput } from "$lib/announcements";

/** Invités extérieurs et lien public d'un événement (tranche 12). Les droits (administrateur, modérateur, organisateur) sont décidés par l'API. */
export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const groupId = event.params.id;
  const eventId = event.params.eventId;
  if (!isValidId(groupId) || !isValidId(eventId)) error(404, { message: "Cet événement est introuvable." });

  try {
    const evenement = await api.getEvent(event, eventId);
    if (evenement.groupId !== groupId) error(404, { message: "Cet événement est introuvable." });
    // Le lien public est réservé aux administrateurs et modérateurs : un simple organisateur de l'événement peut inviter, pas partager.
    const [liens, invitations, totaux] = await Promise.all([
      api.listPublicLinks(event, "EVENEMENT", eventId).catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 403) return null;
        throw err;
      }),
      api.listExternalInvitations(event, "EVENEMENT", eventId),
      api.getExternalTotals(event, "EVENEMENT", eventId),
    ]);
    const membership = user.memberships.find((m) => m.groupId === groupId);
    const group = { id: groupId, name: membership?.groupName ?? "" };
    return {
      group,
      evenement,
      liens,
      invitations,
      totaux,
      now: new Date().toISOString(),
      minDate: toLocalInput(new Date()).slice(0, 10),
      breadcrumb: crumbsForEvents(group, [
        { label: "Agenda", href: `/groupes/${groupId}/agenda` },
        { label: evenement.titre, href: `/groupes/${groupId}/evenements/${eventId}` },
        { label: "Invités extérieurs" },
      ]),
    };
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      error(404, { message: "Cet événement est introuvable, ou vous n'avez pas le droit d'y inviter des personnes extérieures." });
    }
    throw err;
  }
};

export const actions: Actions = {
  creerLien: (event) => createLinkAction(event, "EVENEMENT", event.params.eventId),
  desactiverLien: (event) => disableLinkAction(event),
  inviter: (event) => inviteAction(event, "EVENEMENT", event.params.eventId),
  renvoyer: (event) => invitationAction(event, "renvoyer"),
  revoquer: (event) => invitationAction(event, "revoquer"),
};
