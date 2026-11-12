import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { crumbsForPolls } from "$lib/breadcrumb";
import { parsePollAnswer } from "$lib/server/pollAnswerForm";
import type { PollParticipantsResponseDto } from "@laccord/api/contract";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const groupId = event.params.id;
  const pollId = event.params.pollId;
  if (!isValidId(groupId) || !isValidId(pollId)) error(404, { message: "Ce sondage est introuvable." });

  let sondage;
  try {
    sondage = await api.getPoll(event, pollId);
  } catch (err) {
    // 403 (non-membre) et 404 (inconnu) : même réponse, rien n'est révélé.
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      error(404, { message: "Ce sondage est introuvable, ou vous n'y avez pas accès." });
    }
    throw err;
  }
  // Un sondage d'un autre groupe ne s'ouvre pas sous l'adresse de celui-ci.
  if (sondage.groupId !== groupId) error(404, { message: "Ce sondage est introuvable." });

  // Les résultats sont décidés par l'API (visibilité, anonymat, seuil) : le web n'en calcule ni n'en cache aucun.
  const resultats = await api.getPollResults(event, pollId);
  const participants: PollParticipantsResponseDto | null = sondage.canSeeNames
    ? await api.getPollParticipants(event, pollId).catch((err: unknown) => {
        if (err instanceof ApiError) return null;
        throw err;
      })
    : null;
  const projects = sondage.canCreateDebate
    ? (await api.listProjects(event, groupId)).filter((p) => p.status === "EN_COURS").map((p) => ({ id: p.id, name: p.name }))
    : [];

  const membership = user.memberships.find((m) => m.groupId === groupId);
  const group = { id: groupId, name: membership?.groupName ?? "" };
  // Fiches des membres (liens vers les noms) : un échec n'empêche pas d'afficher la page.
  const memberNames = await api.listGroupMemberNames(event, groupId).catch(() => []);
  const flags = event.url.searchParams;
  return {
    group,
    memberNames,
    sondage,
    resultats,
    participants,
    projects,
    now: new Date().toISOString(),
    created: flags.get("cree") === "1",
    // Gestion (terminer, transformer en sujet ou en événement) : une vue de la page choisie par le serveur, liste blanche ET droit de l'API (sans JavaScript aussi).
    gerer: ((): "terminer" | "sujet" | "evenement" | null => {
      const wanted = flags.get("gerer");
      if (wanted === "terminer" && sondage.canClose) return "terminer";
      if (wanted === "sujet" && sondage.canCreateDebate) return "sujet";
      if (wanted === "evenement" && sondage.canCreateEvent) return "evenement";
      return null;
    })(),
    breadcrumb: crumbsForPolls(group, [{ label: "Sondages", href: `/groupes/${groupId}?onglet=agenda&vue=sondages` }, { label: sondage.question }]),
  };
};

type Scope = "reponse" | "gestion" | "passerelle";

function failFrom(err: unknown, scope: Scope) {
  if (err instanceof ApiError) {
    const status = err.status === 403 || err.status === 404 || err.status === 409 || err.status === 429 ? err.status : 400;
    const message =
      err.code === "POLL_CLOSED"
        ? "Ce sondage est terminé : on ne peut plus répondre."
        : err.code === "PROJECT_CLOSED"
          ? "Ce projet est clos : on ne peut plus y rattacher de sujet ni d'événement."
          : err.status === 429
            ? "Trop d'actions en peu de temps. Réessayez dans un instant."
            : err.message;
    return fail(status, { scope, error: message });
  }
  throw err;
}

const INVALID_IDS = "Adresse invalide : ce sondage est introuvable.";

/** Identifiants de chemin vérifiés au DÉBUT de chaque action. */
function pathIds(event: { params: { id: string; pollId: string } }): { groupId: string; pollId: string } | null {
  const { id, pollId } = event.params;
  return isValidId(id) && isValidId(pollId) ? { groupId: id, pollId } : null;
}

export const actions: Actions = {
  // Réponse : question à choix (`choix`, une ou plusieurs options) ou dates (`valeur_<option>` = OUI / SI_BESOIN / NON).
  repondre: async (event) => {
    const ids = pathIds(event);
    if (!ids) return fail(400, { scope: "reponse" as const, error: INVALID_IDS });
    const form = await event.request.formData();
    const parsed = parsePollAnswer(form);
    if (!parsed.ok) return fail(400, { scope: "reponse" as const, error: parsed.error });
    const reponses = parsed.reponses;
    try {
      const result = await api.respondToPoll(event, ids.pollId, reponses);
      const message = result.anonyme
        ? "Réponse enregistrée. Elle reste anonyme et vous pouvez la modifier jusqu'à la fin du sondage."
        : "Réponse enregistrée. Vous pouvez la modifier jusqu'à la fin du sondage.";
      return { scope: "reponse" as const, message };
    } catch (err) {
      return failFrom(err, "reponse");
    }
  },

  cloturer: async (event) => {
    const ids = pathIds(event);
    if (!ids) return fail(400, { scope: "gestion" as const, error: INVALID_IDS });
    try {
      await api.closePoll(event, ids.pollId);
    } catch (err) {
      return failFrom(err, "gestion");
    }
    return { scope: "gestion" as const, message: "Le sondage est clôturé. Les résultats sont annoncés aux membres du groupe." };
  },

  // Passerelle vers le débat : crée un sujet dans le projet choisi (question + résumé des réponses).
  creerDebat: async (event) => {
    const ids = pathIds(event);
    if (!ids) return fail(400, { scope: "passerelle" as const, error: INVALID_IDS });
    const form = await event.request.formData();
    const projectId = form.get("projectId");
    if (!isValidId(projectId)) return fail(400, { scope: "passerelle" as const, error: "Choisissez le projet où ouvrir le sujet." });
    try {
      const result = await api.createPollDebate(event, ids.pollId, projectId);
      return {
        scope: "passerelle" as const,
        message: result.created ? "Le sujet de débat est créé : il reprend la question et le résumé des réponses." : "Le sujet de débat existe déjà pour ce sondage.",
        sujetId: result.sujetId,
      };
    } catch (err) {
      return failFrom(err, "passerelle");
    }
  },

  // « Créer l'événement » à la date retenue (en cas d'égalité, l'organisateur choisit parmi les meilleures dates).
  creerEvenement: async (event) => {
    const ids = pathIds(event);
    if (!ids) return fail(400, { scope: "passerelle" as const, error: INVALID_IDS });
    const form = await event.request.formData();
    const raw = form.get("optionId");
    const optionId = typeof raw === "string" && raw !== "" ? raw : undefined;
    if (optionId !== undefined && !isValidId(optionId)) return fail(400, { scope: "passerelle" as const, error: "Date inconnue : rechargez la page." });
    try {
      const result = await api.createPollEvent(event, ids.pollId, { optionId });
      return {
        scope: "passerelle" as const,
        message: result.created ? "L'événement est créé à la date retenue : les membres sont prévenus." : "L'événement existe déjà pour ce sondage.",
        eventId: result.eventId,
      };
    } catch (err) {
      return failFrom(err, "passerelle");
    }
  },
};
