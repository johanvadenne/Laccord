import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { getSujetOnce } from "$lib/server/requestCache";
import { ApiError } from "$lib/server/apiClient";
import {
  manualProblemeClosureOutcomeSchema,
  problemeAvisValeurSchema,
  solutionReplyTextSchema,
  solutionTitleSchema,
  type SolutionReplyDto,
} from "@laccord/api/contract";

type SolutionRepliesBySolutionId = Record<string, SolutionReplyDto[]>;

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const { problemeId } = event.params;

  let probleme;
  try {
    probleme = await api.getProbleme(event, problemeId);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      return {
        forbidden: true,
        probleme: null,
        sujet: null,
        solutions: [],
        avisSummary: null,
        userId: user.id,
        memberNames: [],
        solutionReplies: {} as SolutionRepliesBySolutionId,
        isAdminOrModo: false,
      } as const;
    }
    throw err;
  }

  const sujet = await getSujetOnce(event, probleme.sujetId).catch(() => null);
  const [solutions, avisSummary] = await Promise.all([
    api.listSolutions(event, problemeId),
    api.getProblemeAvisSummary(event, problemeId),
  ]);

  const membership = sujet ? user.memberships.find((m) => m.groupId === sujet.groupId) : undefined;
  const isAdminOrModo = membership?.status === "ACTIF" && (membership.role === "ADMINISTRATEUR" || membership.role === "MODERATEUR");

  const memberNames = sujet ? await api.listGroupMemberNames(event, sujet.groupId).catch(() => []) : [];

  const solutionReplies: SolutionRepliesBySolutionId = {};
  await Promise.all(
    solutions
      .filter((s) => s.replyCount > 0)
      .map(async (s) => {
        solutionReplies[s.id] = await api.listSolutionReplies(event, s.id);
      }),
  );

  return {
    forbidden: false as const,
    probleme,
    sujet,
    solutions,
    avisSummary,
    userId: user.id,
    memberNames,
    solutionReplies,
    isAdminOrModo,
  };
};

function apiFail(err: unknown, context?: string) {
  if (err instanceof ApiError) {
    const status = err.status === 403 || err.status === 404 || err.status === 409 ? err.status : 400;
    return fail(status, { error: err.message, context });
  }
  throw err;
}

export const actions: Actions = {
  avis: async (event) => {
    const form = await event.request.formData();
    const parsed = problemeAvisValeurSchema.safeParse(form.get("valeur"));
    if (!parsed.success) return fail(400, { error: "Avis invalide." });
    try {
      await api.giveProblemeAvis(event, event.params.problemeId, { valeur: parsed.data });
    } catch (err) {
      return apiFail(err);
    }
    return { avisGiven: true };
  },

  proposerSolution: async (event) => {
    const form = await event.request.formData();
    const title = String(form.get("title") ?? "");
    const detail = String(form.get("detail") ?? "").trim();
    const parsed = solutionTitleSchema.safeParse(title);
    if (!parsed.success) {
      return fail(400, { error: parsed.error.issues[0]?.message ?? "Solution invalide.", context: "solution" });
    }
    try {
      await api.createSolution(event, event.params.problemeId, { title: parsed.data, detail: detail || undefined });
    } catch (err) {
      return apiFail(err, "solution");
    }
    return { solutionCreated: true };
  },

  soutenir: async (event) => {
    const form = await event.request.formData();
    const solutionId = String(form.get("solutionId") ?? "");
    try {
      await api.supportSolution(event, solutionId);
    } catch (err) {
      return apiFail(err);
    }
    return { supported: solutionId };
  },

  ameliorer: async (event) => {
    const form = await event.request.formData();
    const solutionId = String(form.get("solutionId") ?? "");
    const title = String(form.get("title") ?? "");
    const detail = String(form.get("detail") ?? "").trim();
    const parsed = solutionTitleSchema.safeParse(title);
    if (!parsed.success) {
      return fail(400, { error: parsed.error.issues[0]?.message ?? "Amélioration invalide.", context: `improve-${solutionId}` });
    }
    try {
      await api.proposeImprovement(event, solutionId, { title: parsed.data, detail: detail || undefined });
    } catch (err) {
      return apiFail(err, `improve-${solutionId}`);
    }
    return { improved: solutionId };
  },

  repondreSolution: async (event) => {
    const form = await event.request.formData();
    const solutionId = String(form.get("solutionId") ?? "");
    const text = String(form.get("text") ?? "");
    const parsed = solutionReplyTextSchema.safeParse(text);
    if (!parsed.success) {
      return fail(400, { error: parsed.error.issues[0]?.message ?? "Texte invalide.", context: `reply-${solutionId}` });
    }
    try {
      await api.replyToSolution(event, solutionId, { text: parsed.data });
    } catch (err) {
      return apiFail(err, `reply-${solutionId}`);
    }
    return { replied: solutionId };
  },

  cloturer: async (event) => {
    const form = await event.request.formData();
    const outcomeRaw = String(form.get("outcome") ?? "");
    const retainedSolutionId = String(form.get("retainedSolutionId") ?? "").trim();
    const comment = String(form.get("comment") ?? "").trim();
    const parsedOutcome = manualProblemeClosureOutcomeSchema.safeParse(outcomeRaw);
    if (!parsedOutcome.success) {
      return fail(400, { error: "Issue de clôture invalide." });
    }
    try {
      await api.closeProblemeManually(event, event.params.problemeId, {
        outcome: parsedOutcome.data,
        retainedSolutionId: retainedSolutionId || undefined,
        comment: comment || undefined,
      });
    } catch (err) {
      return apiFail(err);
    }
    return { closed: true };
  },
};
