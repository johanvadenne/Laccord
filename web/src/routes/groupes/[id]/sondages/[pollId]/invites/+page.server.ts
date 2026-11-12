import { error, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { inviteAction, invitationAction } from "$lib/server/externalActions";
import { crumbsForPolls } from "$lib/breadcrumb";

/** Invités extérieurs d'un sondage (tranche 12). Les droits (administrateur ou modérateur actif) sont décidés par l'API. */
export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const groupId = event.params.id;
  const pollId = event.params.pollId;
  if (!isValidId(groupId) || !isValidId(pollId)) error(404, { message: "Ce sondage est introuvable." });

  try {
    const sondage = await api.getPoll(event, pollId);
    if (sondage.groupId !== groupId) error(404, { message: "Ce sondage est introuvable." });
    const invitations = await api.listExternalInvitations(event, "SONDAGE", pollId);
    const membership = user.memberships.find((m) => m.groupId === groupId);
    const group = { id: groupId, name: membership?.groupName ?? "" };
    return {
      group,
      sondage,
      invitations,
      now: new Date().toISOString(),
      breadcrumb: crumbsForPolls(group, [
        { label: "Sondages", href: `/groupes/${groupId}/sondages` },
        { label: sondage.question, href: `/groupes/${groupId}/sondages/${pollId}` },
        { label: "Invités extérieurs" },
      ]),
    };
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      error(404, { message: "Ce sondage est introuvable, ou vous n'avez pas le droit d'y inviter des personnes extérieures." });
    }
    throw err;
  }
};

export const actions: Actions = {
  inviter: (event) => inviteAction(event, "SONDAGE", event.params.pollId),
  renvoyer: (event) => invitationAction(event, "renvoyer"),
  revoquer: (event) => invitationAction(event, "revoquer"),
};
