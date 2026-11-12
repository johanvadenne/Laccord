import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { getSujetOnce } from "$lib/server/requestCache";
import { ApiError } from "$lib/server/apiClient";
import { compteRenduNoteTextSchema, compteRenduSignalementCommentaireSchema } from "@laccord/api/contract";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  const sujetId = event.params.sujetId;
  // Arrivée après « Clore le débat » : la page confirme la clôture (message annoncé et focalisé), puis la personne relit.
  const publishedMessage = event.url.searchParams.get("publie") === "cloture" ? "Le débat est clos. Relisez le compte rendu avant sa publication." : null;

  let sujet;
  try {
    sujet = await getSujetOnce(event, sujetId);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      return { forbidden: true, sujet: null, publishedMessage: null, hideBreadcrumb: true } as const;
    }
    throw err;
  }

  const membership = user.memberships.find((m) => m.groupId === sujet.groupId);
  const isActive = membership?.status === "ACTIF";
  const isAdmin = isActive && membership?.role === "ADMINISTRATEUR";

  let view;
  try {
    view = await api.getCompteRendu(event, sujetId);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      return { forbidden: false as const, sujet, isActive, isAdmin, view: null, noCompteRendu: true as const, userId: user.id, memberNames: [], publishedMessage, hideBreadcrumb: true };
    }
    throw err;
  }

  const memberNames = await api.listGroupMemberNames(event, sujet.groupId).catch(() => []);

  return { forbidden: false as const, sujet, isActive, isAdmin, view, noCompteRendu: false as const, memberNames, userId: user.id, publishedMessage, hideBreadcrumb: true };
};

function apiFail(err: unknown, fallbackStatus = 400) {
  if (err instanceof ApiError) {
    const status = err.status === 403 || err.status === 404 || err.status === 409 ? err.status : fallbackStatus;
    return fail(status, { error: err.message });
  }
  throw err;
}

export const actions: Actions = {
  ajouterNote: async (event) => {
    const form = await event.request.formData();
    const compteRenduId = String(form.get("compteRenduId") ?? "");
    const type = String(form.get("type") ?? "NOTE") as "INTRODUCTION" | "CONCLUSION" | "NOTE";
    const text = String(form.get("text") ?? "");
    const parsed = compteRenduNoteTextSchema.safeParse(text);
    if (!parsed.success) {
      return fail(400, { error: parsed.error.issues[0]?.message ?? "Texte invalide.", context: "note" });
    }
    try {
      await api.addCompteRenduNote(event, compteRenduId, { type, text: parsed.data });
    } catch (err) {
      return apiFail(err);
    }
    return { noteAdded: true };
  },

  retirerLigne: async (event) => {
    const form = await event.request.formData();
    const compteRenduId = String(form.get("compteRenduId") ?? "");
    const sectionCle = String(form.get("sectionCle") ?? "");
    const ligneCle = String(form.get("ligneCle") ?? "");
    try {
      await api.retireLigneCompteRendu(event, compteRenduId, { sectionCle, ligneCle });
    } catch (err) {
      return apiFail(err);
    }
    return { ligneRetiree: ligneCle };
  },

  signaler: async (event) => {
    const form = await event.request.formData();
    const compteRenduId = String(form.get("compteRenduId") ?? "");
    const sectionCle = String(form.get("sectionCle") ?? "");
    const motif = String(form.get("motif") ?? "AUTRE") as "ERREUR" | "OUBLI" | "REFORMULATION" | "AUTRE";
    const commentaire = String(form.get("commentaire") ?? "");
    const parsed = compteRenduSignalementCommentaireSchema.safeParse(commentaire);
    if (!parsed.success) {
      return fail(400, { error: parsed.error.issues[0]?.message ?? "Commentaire invalide.", context: `signal-${sectionCle}` });
    }
    try {
      await api.reportCompteRenduSignalement(event, compteRenduId, { sectionCle, motif, commentaire: parsed.data });
    } catch (err) {
      return apiFail(err);
    }
    return { signalementCreated: sectionCle };
  },

  repondreSignalement: async (event) => {
    const form = await event.request.formData();
    const signalementId = String(form.get("signalementId") ?? "");
    const reponseStatut = String(form.get("reponseStatut") ?? "CORRIGE") as "CORRIGE" | "NON_CORRIGE";
    const reponseAdmin = String(form.get("reponseAdmin") ?? "");
    if (reponseAdmin.trim().length === 0) {
      return fail(400, { error: "La réponse est obligatoire.", context: `reponse-${signalementId}` });
    }
    try {
      await api.respondToSignalement(event, signalementId, { reponseStatut, reponseAdmin });
    } catch (err) {
      return apiFail(err);
    }
    return { signalementAnswered: signalementId };
  },

  approuver: async (event) => {
    const form = await event.request.formData();
    const compteRenduId = String(form.get("compteRenduId") ?? "");
    try {
      await api.approveAndPublishCompteRendu(event, compteRenduId);
    } catch (err) {
      return apiFail(err);
    }
    return { approved: true };
  },
};
