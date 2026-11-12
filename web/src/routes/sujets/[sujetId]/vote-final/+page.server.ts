import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { getSujetOnce } from "$lib/server/requestCache";
import { ApiError } from "$lib/server/apiClient";
import { voteFinalValeurSchema } from "@laccord/api/contract";
import { minimizeResults } from "$lib/voteFinalView";
import { deadlinePhrase } from "$lib/sujetView";

/**
 * Vote final SECRET (R-80 à R-84). Le web ne recrée aucun lien entre une personne et la valeur de son vote : la lecture est MINIMISÉE avant
 * d'être envoyée au navigateur (voir `minimizeResults`), la page, son `__data.json` et les réponses d'action ne sont jamais mis en cache (en-tête posé par le hook `handle`, voir `noStorePaths.ts`), le vote passe par un
 * `POST` (corps), et rien de ce qui concerne un vote n'est écrit dans une adresse, une redirection, un message ou un journal.
 */

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  const sujetId = event.params.sujetId;

  let sujet;
  try {
    sujet = await getSujetOnce(event, sujetId);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      return { forbidden: true, sujet: null, results: null, pending: null, isActive: false, isAdmin: false, points: [], deadline: null, hideBreadcrumb: true } as const;
    }
    throw err;
  }

  const membership = user.memberships.find((m) => m.groupId === sujet.groupId);
  const isActive = membership?.status === "ACTIF";
  const isAdmin = isActive && membership?.role === "ADMINISTRATEUR";

  // 503 (conversion des anciens votes ou dépouillement en attente) : message clair et « réessayez », jamais une page vide ni une erreur technique.
  let pending: string | null = null;
  const results = await api.getVoteFinalResults(event, sujetId).catch((err: unknown) => {
    if (err instanceof ApiError && err.status === 503) pending = err.message;
    return null;
  });
  // « Ce que le débat a retenu » : les points d'accord seulement (aucune donnée de vote).
  const points = await api
    .listTopPointsAccord(event, sujetId)
    .then((p) => p.top.slice(0, 3).map((point) => ({ text: point.argumentText })))
    .catch(() => []);

  return {
    forbidden: false as const,
    // Seuls les champs affichés : jamais l'objet entier du sujet.
    sujet: { id: sujet.id, title: sujet.title, status: sujet.status },
    results: results ? minimizeResults(results, isAdmin) : null,
    pending: pending as string | null,
    isActive,
    isAdmin,
    points,
    deadline: sujet.status === "VOTE_FINAL" ? deadlinePhrase(sujet.voteFinalDeadline, new Date()) : null,
    hideBreadcrumb: true,
  };
};

function apiFail(err: unknown, commentaire: string, extra: { context?: string } = {}, fallbackStatus = 400) {
  if (err instanceof ApiError) {
    const status = err.status === 403 || err.status === 404 || err.status === 409 || err.status === 503 ? err.status : fallbackStatus;
    // La saisie conservée est le commentaire seulement : jamais la valeur du vote.
    return fail(status, { error: err.message, field: null, commentaire, ...extra });
  }
  throw err;
}

export const actions: Actions = {
  voter: async (event) => {
    const form = await event.request.formData();
    const commentaire = String(form.get("commentaire") ?? "").trim();
    const parsed = voteFinalValeurSchema.safeParse(form.get("valeur"));
    if (!parsed.success) return fail(400, { error: "Choisissez Pour, Contre ou Abstention.", field: "valeur", commentaire });
    try {
      await api.castVoteFinal(event, event.params.sujetId, { valeur: parsed.data, commentaire: commentaire || undefined });
    } catch (err) {
      return apiFail(err, commentaire);
    }
    // Le retour d'action ne répète PAS la valeur choisie : la présélection du formulaire (relecture du serveur) est la seule trace.
    return { voted: true };
  },

  masquerCommentaire: async (event) => {
    const form = await event.request.formData();
    const voteId = String(form.get("voteId") ?? "");
    const motif = String(form.get("motif") ?? "").trim();
    if (motif.length === 0) {
      return fail(400, { error: "Indiquez le motif du masquage.", field: `motif-${voteId}`, context: `mask-${voteId}`, commentaire: "" });
    }
    try {
      await api.maskVoteComment(event, voteId, { motif });
    } catch (err) {
      return apiFail(err, "", { context: `mask-${voteId}` });
    }
    return { masked: voteId };
  },
};
