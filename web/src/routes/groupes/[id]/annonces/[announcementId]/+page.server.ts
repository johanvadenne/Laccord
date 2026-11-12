import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { crumbsForAnnouncements } from "$lib/breadcrumb";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const groupId = event.params.id;
  const announcementId = event.params.announcementId;
  if (!isValidId(announcementId)) error(404, { message: "Cette annonce est introuvable." });

  let annonce;
  try {
    annonce = await api.getAnnouncement(event, announcementId);
  } catch (err) {
    // 403 (non-membre) et 404 (inconnue, programmée ou retirée pour ce membre) : même réponse, rien n'est révélé.
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      error(404, { message: "Cette annonce est introuvable, retirée, ou pas encore publiée." });
    }
    throw err;
  }
  // Une annonce d'un autre groupe ne s'ouvre pas sous l'adresse de celui-ci.
  if (annonce.groupId !== groupId) error(404, { message: "Cette annonce est introuvable." });

  const readers = annonce.canSeeReaders
    ? await api.getAnnouncementReaders(event, announcementId).catch((err: unknown) => {
        if (err instanceof ApiError) return null;
        throw err;
      })
    : null;

  const membership = user.memberships.find((m) => m.groupId === groupId);
  const group = { id: groupId, name: membership?.groupName ?? "" };
  // Fiches des membres (liens vers les noms) : un échec n'empêche pas d'afficher la page.
  const memberNames = await api.listGroupMemberNames(event, groupId).catch(() => []);
  return {
    group,
    memberNames,
    annonce,
    readers,
    userId: user.id,
    justPublished: event.url.searchParams.get("publiee") === "1",
    // Retirer : la confirmation (texte conservé) est une vraie vue de la page, choisie par le serveur (sans JavaScript aussi) ; jamais pour qui ne gère pas.
    confirmRetire: annonce.canManage && event.url.searchParams.get("retirer") === "1",
    breadcrumb: crumbsForAnnouncements(group, [{ label: "Annonces", href: `/groupes/${groupId}?onglet=annonces` }, { label: annonce.titre }]),
  };
};

function failFrom(err: unknown, scope: "lecture" | "gestion") {
  if (err instanceof ApiError) {
    const status = err.status === 403 || err.status === 404 || err.status === 409 ? err.status : 400;
    return fail(status, { scope, error: err.message });
  }
  throw err;
}

/** Identifiants de chemin vérifiés au DÉBUT de chaque action (jamais transmis à l'API ni recopiés dans une adresse sans contrôle). */
function pathIds(event: { params: { id: string; announcementId: string } }): { groupId: string; announcementId: string } | null {
  const { id, announcementId } = event.params;
  return isValidId(id) && isValidId(announcementId) ? { groupId: id, announcementId } : null;
}

const INVALID_IDS = "Adresse invalide : cette annonce est introuvable.";

export const actions: Actions = {
  // « J'ai lu » : idempotent, renvoie un message pour la région `role="status"` (le focus reste sur le bouton).
  confirmerLecture: async (event) => {
    const ids = pathIds(event);
    if (!ids) return fail(400, { scope: "lecture" as const, error: INVALID_IDS });
    try {
      const result = await api.confirmAnnouncementRead(event, ids.announcementId);
      return { scope: "lecture" as const, message: result.alreadyConfirmed ? "Votre lecture était déjà confirmée." : "Merci, votre lecture est confirmée." };
    } catch (err) {
      return failFrom(err, "lecture");
    }
  },

  epingler: async (event) => {
    const ids = pathIds(event);
    if (!ids) return fail(400, { scope: "gestion" as const, error: INVALID_IDS });
    try {
      await api.pinAnnouncement(event, ids.announcementId, true);
    } catch (err) {
      return failFrom(err, "gestion");
    }
    return { scope: "gestion" as const, message: "L'annonce est épinglée : elle reste à la une jusqu'à sa date de fin." };
  },

  desepingler: async (event) => {
    const ids = pathIds(event);
    if (!ids) return fail(400, { scope: "gestion" as const, error: INVALID_IDS });
    try {
      await api.pinAnnouncement(event, ids.announcementId, false);
    } catch (err) {
      return failFrom(err, "gestion");
    }
    return { scope: "gestion" as const, message: "L'annonce n'est plus épinglée." };
  },

  retirer: async (event) => {
    const ids = pathIds(event);
    if (!ids) return fail(400, { scope: "gestion" as const, error: INVALID_IDS });
    try {
      await api.retireAnnouncement(event, ids.announcementId);
    } catch (err) {
      return failFrom(err, "gestion");
    }
    throw redirect(303, `/groupes/${encodeURIComponent(ids.groupId)}/annonces?retiree=1`);
  },
};
