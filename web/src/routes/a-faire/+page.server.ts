import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { SERVICE_UNAVAILABLE_MESSAGE } from "$lib/server/networkError";
import { getTodoOnce } from "$lib/server/requestCache";

/**
 * Accueil « À faire maintenant » (tranche 18) : la liste transversale vient de l'UNIQUE appel `GET /accueil/a-faire`.
 * La coquille (pastille, groupes) vient du layout. Les droits sont ceux de l'API : rien n'est décidé ici.
 */
export const load: PageServerLoad = async (event) => {
  const { user, apiDown, nav } = await event.parent();
  if (apiDown) return { todo: null, loadError: SERVICE_UNAVAILABLE_MESSAGE, noGroup: false };
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  try {
    const todo = await getTodoOnce(event);
    return { todo, loadError: null as string | null, noGroup: !nav.failed && nav.groupes.length === 0 };
  } catch (err) {
    const message = err instanceof ApiError ? err.message : SERVICE_UNAVAILABLE_MESSAGE;
    return { todo: null, loadError: message, noGroup: false };
  }
};

const INVALID = "Cette action n'est pas valide. Rechargez la page.";

/** Le code d'erreur de l'API qui veut dire « la fiche demande plus qu'un simple choix » : on propose le lien « Répondre ». */
function needsFiche(err: ApiError): boolean {
  return err.status === 409;
}

export const actions: Actions = {
  /**
   * « Je viens » / « Je ne viens pas » en un clic. Jamais de réponse à moitié valide : avant d'enregistrer « Je viens », on relit la fiche ;
   * si l'événement est complet ou n'accepte plus de réponse, rien n'est enregistré et la carte propose « Répondre » (la fiche).
   * Une réponse « Je ne viens pas » n'occupe aucune place : elle n'exige que d'être dans la fenêtre de réponse.
   */
  repondre: async (event) => {
    const form = await event.request.formData();
    const eventId = form.get("eventId");
    const reponse = form.get("reponse");
    if (!isValidId(eventId) || (reponse !== "VIENT" && reponse !== "NE_VIENT_PAS")) return fail(400, { scope: "reponse" as const, eventId: null, error: INVALID });
    try {
      const detail = await api.getEvent(event, eventId);
      if (!detail.canRespond) {
        return fail(409, { scope: "reponse" as const, eventId, fiche: true, error: "On ne peut plus répondre ici. Ouvrez l'événement pour voir pourquoi." });
      }
      if (reponse === "VIENT" && detail.complet) {
        return fail(409, { scope: "reponse" as const, eventId, fiche: true, error: "L'événement est complet. Ouvrez-le pour voir vos options." });
      }
      const result = await api.respondToEvent(event, eventId, { reponse, personnes: 1 });
      if (result.maReponse?.reponse === "EN_ATTENTE") {
        return { scope: "reponse" as const, eventId, message: "L'événement vient d'être complet : vous êtes en liste d'attente." };
      }
      return { scope: "reponse" as const, eventId, message: reponse === "VIENT" ? "Réponse enregistrée : vous venez." : "Réponse enregistrée : vous ne venez pas." };
    } catch (err) {
      if (err instanceof ApiError) {
        const status = err.status === 403 || err.status === 404 || err.status === 409 || err.status === 429 ? err.status : 400;
        return fail(status, { scope: "reponse" as const, eventId, fiche: needsFiche(err), error: err.message });
      }
      throw err;
    }
  },

  /** « J'ai lu » : l'action existante de confirmation de lecture d'une annonce (aucun autre champ n'est exigé). */
  lire: async (event) => {
    const form = await event.request.formData();
    const announcementId = form.get("announcementId");
    if (!isValidId(announcementId)) return fail(400, { scope: "lecture" as const, announcementId: null, error: INVALID });
    try {
      await api.confirmAnnouncementRead(event, announcementId);
      return { scope: "lecture" as const, announcementId, message: "Lecture confirmée." };
    } catch (err) {
      if (err instanceof ApiError) {
        const status = err.status === 403 || err.status === 404 || err.status === 409 || err.status === 429 ? err.status : 400;
        return fail(status, { scope: "lecture" as const, announcementId, error: err.message });
      }
      throw err;
    }
  },
};
