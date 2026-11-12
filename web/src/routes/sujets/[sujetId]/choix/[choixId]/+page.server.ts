import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { getSujetOnce } from "$lib/server/requestCache";
import { ApiError } from "$lib/server/apiClient";
import { choixItemTextSchema, choixOptionLabelSchema } from "@laccord/api/contract";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const { choixId } = event.params;

  let choix;
  try {
    choix = await api.getChoix(event, choixId);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      return {
        forbidden: true,
        choix: null,
        sujet: null,
        options: [],
        balance: {},
        results: null,
        avisRapide: null,
        userId: user.id,
        memberNames: [],
        isAdminOrModo: false,
        isAuthor: false,
      } as const;
    }
    throw err;
  }

  const sujet = await getSujetOnce(event, choix.sujetId).catch(() => null);
  const [options, balance, results, avisRapide] = await Promise.all([
    api.listChoixOptions(event, choixId),
    api.getChoixBalance(event, choixId),
    api.getChoixResults(event, choixId),
    api.getChoixAvisRapideSummary(event, choixId),
  ]);

  const membership = sujet ? user.memberships.find((m) => m.groupId === sujet.groupId) : undefined;
  const isAdminOrModo = membership?.status === "ACTIF" && (membership.role === "ADMINISTRATEUR" || membership.role === "MODERATEUR");
  const isAuthor = choix.authorUserId === user.id;
  const memberNames = sujet ? await api.listGroupMemberNames(event, sujet.groupId).catch(() => []) : [];

  return {
    forbidden: false as const,
    choix,
    sujet,
    options,
    balance,
    results,
    avisRapide,
    userId: user.id,
    memberNames,
    isAdminOrModo,
    isAuthor,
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
  ajouterOption: async (event) => {
    const form = await event.request.formData();
    const label = String(form.get("label") ?? "");
    const parsed = choixOptionLabelSchema.safeParse(label);
    if (!parsed.success) {
      return fail(400, { error: parsed.error.issues[0]?.message ?? "Option invalide.", context: "option" });
    }
    try {
      await api.addChoixOption(event, event.params.choixId, { label: parsed.data });
    } catch (err) {
      return apiFail(err, "option");
    }
    return { optionAdded: true };
  },

  ajouterItem: async (event) => {
    const form = await event.request.formData();
    const optionId = String(form.get("optionId") ?? "");
    const type = String(form.get("type") ?? "") === "INCONVENIENT" ? "INCONVENIENT" : "AVANTAGE";
    const text = String(form.get("text") ?? "");
    const parsed = choixItemTextSchema.safeParse(text);
    if (!parsed.success) {
      return fail(400, { error: parsed.error.issues[0]?.message ?? "Texte invalide.", context: `item-${optionId}-${type}` });
    }
    try {
      await api.addAvantageInconvenient(event, optionId, { type, text: parsed.data });
    } catch (err) {
      return apiFail(err, `item-${optionId}-${type}`);
    }
    return { itemAdded: optionId };
  },

  reagirItem: async (event) => {
    const form = await event.request.formData();
    const itemId = String(form.get("itemId") ?? "");
    const type = String(form.get("type") ?? "") === "PAS_D_ACCORD" ? "PAS_D_ACCORD" : "D_ACCORD";
    try {
      await api.reactToChoixItem(event, itemId, { type });
    } catch (err) {
      return apiFail(err);
    }
    return { reacted: itemId };
  },

  avisRapide: async (event) => {
    const form = await event.request.formData();
    const optionId = String(form.get("optionId") ?? "").trim();
    const jeNeSaisPas = optionId.length === 0;
    try {
      await api.giveChoixAvisRapide(event, event.params.choixId, {
        optionId: jeNeSaisPas ? null : optionId,
        jeNeSaisPas,
      });
    } catch (err) {
      return apiFail(err);
    }
    return { avisRapideGiven: true };
  },

  demarrerVote: async (event) => {
    try {
      await api.startChoixVote(event, event.params.choixId);
    } catch (err) {
      return apiFail(err);
    }
    return { voteStarted: true };
  },

  voter: async (event) => {
    const form = await event.request.formData();
    const choixId = event.params.choixId;

    let optionIds: string[] = [];
    let lesDeuxConvient = false;
    let aucuneConvient = false;

    const options = await api.listChoixOptions(event, choixId).catch(() => []);
    if (options.length <= 2) {
      const simpleChoice = String(form.get("simpleChoice") ?? "");
      if (simpleChoice === "") {
        return fail(400, { error: "Choisissez une option, « Les deux me conviennent », ou « Aucune ne me convient »." });
      }
      if (simpleChoice === "LES_DEUX") lesDeuxConvient = true;
      else if (simpleChoice === "AUCUNE") aucuneConvient = true;
      else optionIds = [simpleChoice];
    } else {
      optionIds = form.getAll("approvedOptions").map((v) => String(v));
      aucuneConvient = form.get("aucuneConvientApprobation") === "on";
      if (optionIds.length > 0 && aucuneConvient) {
        return fail(400, { error: "Cochez une ou plusieurs options, ou « Aucune ne me convient », mais pas les deux." });
      }
      if (optionIds.length === 0 && !aucuneConvient) {
        return fail(400, { error: "Cochez une ou plusieurs options, ou « Aucune ne me convient »." });
      }
    }

    try {
      await api.castChoixVote(event, choixId, { optionIds, lesDeuxConvient, aucuneConvient });
    } catch (err) {
      return apiFail(err);
    }
    return { voted: true };
  },
};
