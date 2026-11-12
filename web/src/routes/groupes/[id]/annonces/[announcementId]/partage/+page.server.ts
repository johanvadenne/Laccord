import { error, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { createLinkAction, disableLinkAction } from "$lib/server/externalActions";
import { crumbsForAnnouncements } from "$lib/breadcrumb";
import { toLocalInput } from "$lib/announcements";

/** Partage d'une annonce par lien public en lecture seule (tranche 12). Les droits sont décidés par l'API. */
export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const groupId = event.params.id;
  const announcementId = event.params.announcementId;
  if (!isValidId(groupId) || !isValidId(announcementId)) error(404, { message: "Cette annonce est introuvable." });

  try {
    const annonce = await api.getAnnouncement(event, announcementId);
    if (annonce.groupId !== groupId) error(404, { message: "Cette annonce est introuvable." });
    if (!annonce.canManage) error(403, { message: "Seul un administrateur ou un modérateur peut partager une annonce par lien public." });
    const liens = await api.listPublicLinks(event, "ANNONCE", announcementId);
    const membership = user.memberships.find((m) => m.groupId === groupId);
    const group = { id: groupId, name: membership?.groupName ?? "" };
    return {
      group,
      annonce,
      liens,
      minDate: toLocalInput(new Date()).slice(0, 10),
      breadcrumb: crumbsForAnnouncements(group, [
        { label: "Annonces", href: `/groupes/${groupId}/annonces` },
        { label: annonce.titre, href: `/groupes/${groupId}/annonces/${announcementId}` },
        { label: "Partage" },
      ]),
    };
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      error(404, { message: "Cette annonce est introuvable, ou vous n'avez pas le droit de la partager." });
    }
    throw err;
  }
};

export const actions: Actions = {
  creerLien: (event) => createLinkAction(event, "ANNONCE", event.params.announcementId),
  desactiverLien: (event) => disableLinkAction(event),
};
