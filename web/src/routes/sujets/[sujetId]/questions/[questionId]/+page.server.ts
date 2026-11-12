import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { getSujetOnce } from "$lib/server/requestCache";
import { ApiError } from "$lib/server/apiClient";
import { manualClosureOutcomeSchema, questionResponseTextSchema } from "@laccord/api/contract";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const { sujetId, questionId } = event.params;

  let question;
  try {
    question = await api.getQuestion(event, questionId);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      return { forbidden: true, question: null, sujet: null, responses: [], userId: user.id, memberNames: [] } as const;
    }
    throw err;
  }

  const sujet = await getSujetOnce(event, sujetId).catch(() => null);
  const responses = await api.listQuestionResponses(event, questionId);

  const membership = sujet ? user.memberships.find((m) => m.groupId === sujet.groupId) : undefined;
  const isAdminOrModo =
    membership?.status === "ACTIF" && (membership.role === "ADMINISTRATEUR" || membership.role === "MODERATEUR");
  const isAuthor = question.authorUserId === user.id;

  // R-25 : pas d'anonymisation — résout les noms des membres du groupe pour
  // afficher le vrai auteur de la question et de chaque réponse.
  const memberNames = sujet ? await api.listGroupMemberNames(event, sujet.groupId).catch(() => []) : [];

  return {
    forbidden: false as const,
    question,
    sujet,
    responses,
    userId: user.id,
    isAuthor,
    isAdminOrModo,
    memberNames,
  };
};

function apiFail(err: unknown) {
  if (err instanceof ApiError) {
    const status = err.status === 403 || err.status === 404 || err.status === 409 ? err.status : 400;
    return fail(status, { error: err.message });
  }
  throw err;
}

export const actions: Actions = {
  interesse: async (event) => {
    try {
      await api.markQuestionInterest(event, event.params.questionId);
    } catch (err) {
      return apiFail(err);
    }
    return { interested: true };
  },

  repondre: async (event) => {
    const form = await event.request.formData();
    const text = String(form.get("text") ?? "");
    const parsed = questionResponseTextSchema.safeParse(text);
    if (!parsed.success) {
      return fail(400, { error: parsed.error.issues[0]?.message ?? "Réponse invalide." });
    }
    try {
      await api.respondToQuestion(event, event.params.questionId, { text: parsed.data });
    } catch (err) {
      return apiFail(err);
    }
    return { responded: true };
  },

  soutenir: async (event) => {
    const form = await event.request.formData();
    const responseId = String(form.get("responseId") ?? "");
    try {
      await api.supportResponse(event, responseId);
    } catch (err) {
      return apiFail(err);
    }
    return { supported: responseId };
  },

  retenir: async (event) => {
    const form = await event.request.formData();
    const responseId = String(form.get("responseId") ?? "");
    try {
      await api.retainResponse(event, event.params.questionId, responseId);
    } catch (err) {
      return apiFail(err);
    }
    return { retained: responseId };
  },

  cloturer: async (event) => {
    const form = await event.request.formData();
    const outcomeRaw = String(form.get("outcome") ?? "");
    const retainedResponseId = String(form.get("retainedResponseId") ?? "").trim();
    const comment = String(form.get("comment") ?? "").trim();
    const parsedOutcome = manualClosureOutcomeSchema.safeParse(outcomeRaw);
    if (!parsedOutcome.success) {
      return fail(400, { error: "Issue de clôture invalide." });
    }
    try {
      await api.closeQuestionManually(event, event.params.questionId, {
        outcome: parsedOutcome.data,
        retainedResponseId: retainedResponseId || undefined,
        comment: comment || undefined,
      });
    } catch (err) {
      return apiFail(err);
    }
    return { closed: true };
  },
};
