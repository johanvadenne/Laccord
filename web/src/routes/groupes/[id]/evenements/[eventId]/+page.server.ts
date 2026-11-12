import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { crumbsForEvents } from "$lib/breadcrumb";
import { isRequestableResponse, RESPONSE_LABELS } from "$lib/events";
import { hasUnsafeTextChars } from "@laccord/api/contract";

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
    // 403 (non-membre) et 404 (inconnu, ou proposition d'un autre) : même réponse, rien n'est révélé.
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      error(404, { message: "Cet événement est introuvable, ou vous n'y avez pas accès." });
    }
    throw err;
  }
  // Un événement d'un autre groupe ne s'ouvre pas sous l'adresse de celui-ci.
  if (evenement.groupId !== groupId) error(404, { message: "Cet événement est introuvable." });

  const participants =
    evenement.statut === "PUBLIE" || evenement.statut === "ANNULE"
      ? await api.getEventParticipants(event, eventId).catch((err: unknown) => {
          if (err instanceof ApiError) return null;
          throw err;
        })
      : null;

  const membership = user.memberships.find((m) => m.groupId === groupId);
  const group = { id: groupId, name: membership?.groupName ?? "" };
  // Fiches des membres (liens vers les noms) : un échec n'empêche pas d'afficher la page.
  const memberNames = await api.listGroupMemberNames(event, groupId).catch(() => []);
  const flags = event.url.searchParams;
  return {
    group,
    memberNames,
    evenement,
    participants,
    now: new Date().toISOString(),
    created: flags.get("cree") === "1",
    proposed: flags.get("propose") === "1",
    modified: flags.get("modifie") === "1",
    noNotice: flags.get("sansavis") === "1",
    // Annuler : la confirmation (texte conservé) est une vue de la page choisie par le serveur (sans JavaScript aussi) ; jamais pour qui ne peut pas annuler.
    confirmCancel: evenement.canCancel && flags.get("annuler") === "1",
    breadcrumb: crumbsForEvents(group, [{ label: "Agenda", href: `/groupes/${groupId}?onglet=agenda` }, { label: evenement.titre }]),
  };
};

type Scope = "reponse" | "gestion";

function failFrom(err: unknown, scope: Scope) {
  if (err instanceof ApiError) {
    const status = err.status === 403 || err.status === 404 || err.status === 409 || err.status === 429 ? err.status : 400;
    return fail(status, { scope, error: err.message });
  }
  throw err;
}

const INVALID_IDS = "Adresse invalide : cet événement est introuvable.";

/** Identifiants de chemin vérifiés au DÉBUT de chaque action. */
function pathIds(event: { params: { id: string; eventId: string } }): { groupId: string; eventId: string } | null {
  const { id, eventId } = event.params;
  return isValidId(id) && isValidId(eventId) ? { groupId: id, eventId } : null;
}

export const actions: Actions = {
  // Réponse : le bouton enfoncé porte la valeur (`reponse`), le champ « Nombre de personnes » son nombre.
  repondre: async (event) => {
    const ids = pathIds(event);
    if (!ids) return fail(400, { scope: "reponse" as const, error: INVALID_IDS });
    const form = await event.request.formData();
    const reponse = form.get("reponse");
    if (!isRequestableResponse(reponse)) return fail(400, { scope: "reponse" as const, error: "Choisissez « Je viens », « Peut-être » ou « Je ne viens pas »." });
    const raw = form.get("personnes");
    const text = typeof raw === "string" ? raw.trim() : "";
    const personnes = text === "" ? 1 : Number(text);
    if (!Number.isInteger(personnes) || personnes < 1 || personnes > 20) {
      return fail(400, { scope: "reponse" as const, error: "Le nombre de personnes doit être un nombre entier compris entre 1 et 20." });
    }
    try {
      const result = await api.respondToEvent(event, ids.eventId, { reponse, personnes });
      const mine = result.maReponse;
      let message = `Réponse enregistrée : ${RESPONSE_LABELS[reponse]}${reponse === "NE_VIENT_PAS" ? "" : ` (${personnes} ${personnes > 1 ? "personnes" : "personne"})`}.`;
      if (mine?.reponse === "EN_ATTENTE") {
        message = `L'événement est complet : vous êtes en liste d'attente${mine.positionAttente ? `, rang ${mine.positionAttente}` : ""}. Vous serez prévenu dès qu'une place se libère.`;
      }
      return { scope: "reponse" as const, message };
    } catch (err) {
      return failFrom(err, "reponse");
    }
  },

  annuler: async (event) => {
    const ids = pathIds(event);
    if (!ids) return fail(400, { scope: "gestion" as const, error: INVALID_IDS });
    const form = await event.request.formData();
    const raw = form.get("motif");
    const motif = typeof raw === "string" ? raw.trim() : "";
    if (hasUnsafeTextChars(motif)) return fail(400, { scope: "gestion" as const, error: "Le motif contient un caractère non autorisé." });
    if (motif.length > 500) return fail(400, { scope: "gestion" as const, error: "Le motif est limité à 500 caractères." });
    try {
      await api.cancelEvent(event, ids.eventId, motif === "" ? null : motif);
    } catch (err) {
      return failFrom(err, "gestion");
    }
    return { scope: "gestion" as const, message: "L'événement est annulé. Les participants sont prévenus." };
  },

  // L'auteur retire sa proposition tant qu'elle est en attente de validation.
  retirer: async (event) => {
    const ids = pathIds(event);
    if (!ids) return fail(400, { scope: "gestion" as const, error: INVALID_IDS });
    try {
      await api.withdrawEvent(event, ids.eventId);
    } catch (err) {
      return failFrom(err, "gestion");
    }
    throw redirect(303, `/groupes/${encodeURIComponent(ids.groupId)}/agenda?retiree=1`);
  },

  // Organisateur, administrateur ou modérateur : retire une réponse ou une place en liste d'attente (la personne est prévenue).
  retirerReponse: async (event) => {
    const ids = pathIds(event);
    if (!ids) return fail(400, { scope: "gestion" as const, error: INVALID_IDS });
    const form = await event.request.formData();
    const raw = form.get("userId");
    const userId = typeof raw === "string" ? raw : "";
    if (!isValidId(userId)) return fail(400, { scope: "gestion" as const, error: "Personne inconnue : rechargez la page." });
    try {
      await api.removeEventResponse(event, ids.eventId, userId);
    } catch (err) {
      return failFrom(err, "gestion");
    }
    return { scope: "gestion" as const, message: "La réponse est retirée. La personne est prévenue et la liste d'attente avance." };
  },

  valider: async (event) => {
    const ids = pathIds(event);
    if (!ids) return fail(400, { scope: "gestion" as const, error: INVALID_IDS });
    try {
      await api.validateEvent(event, ids.eventId);
    } catch (err) {
      return failFrom(err, "gestion");
    }
    return { scope: "gestion" as const, message: "La proposition est validée : l'événement est publié et son auteur en devient l'organisateur." };
  },

  refuser: async (event) => {
    const ids = pathIds(event);
    if (!ids) return fail(400, { scope: "gestion" as const, error: INVALID_IDS });
    const form = await event.request.formData();
    const raw = form.get("motif");
    const motif = typeof raw === "string" ? raw.trim() : "";
    if (motif === "") return fail(400, { scope: "gestion" as const, error: "Le motif du refus est obligatoire : il est envoyé à l'auteur de la proposition." });
    if (hasUnsafeTextChars(motif)) return fail(400, { scope: "gestion" as const, error: "Le motif contient un caractère non autorisé." });
    if (motif.length > 500) return fail(400, { scope: "gestion" as const, error: "Le motif est limité à 500 caractères." });
    try {
      await api.refuseEvent(event, ids.eventId, motif);
    } catch (err) {
      return failFrom(err, "gestion");
    }
    return { scope: "gestion" as const, message: "La proposition est refusée. Le motif est envoyé à son auteur." };
  },
};
