import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { sanctionNiveauSchema, signalementActionSchema } from "@laccord/api/contract";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const membership = user.memberships.find((m) => m.groupId === event.params.id);
  const groupName = membership?.groupName ?? "";
  const isAdmin = membership?.role === "ADMINISTRATEUR" && membership?.status === "ACTIF";
  const isAdminOrModo = isAdmin || (membership?.role === "MODERATEUR" && membership?.status === "ACTIF");

  if (!isAdminOrModo) error(403, { message: "Le centre de modération est réservé aux administrateurs et aux modérateurs du groupe." });

  const [signalements, sanctions, journal, memberNames] = await Promise.all([
    api.listSignalements(event, event.params.id),
    api.listSanctionsForGroup(event, event.params.id),
    api.getModerationJournal(event, event.params.id),
    api.listGroupMemberNames(event, event.params.id),
  ]);

  // Les signalements en attente d'abord, les plus anciens en premier au sein de chaque groupe.
  signalements.sort((a, b) => {
    const aPending = a.statut === "EN_ATTENTE" ? 0 : 1;
    const bPending = b.statut === "EN_ATTENTE" ? 0 : 1;
    if (aPending !== bPending) return aPending - bPending;
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });

  return {
    groupId: event.params.id,
    groupName,
    isAdmin,
    isAdminOrModo: true,
    signalements,
    sanctions,
    journal,
    memberNames,
  };
};

function apiFail(err: unknown, context?: string) {
  if (err instanceof ApiError) {
    return fail(err.status === 403 || err.status === 404 || err.status === 409 ? err.status : 400, {
      error: err.message,
      context,
    });
  }
  throw err;
}

export const actions: Actions = {
  traiterSignalement: async (event) => {
    const form = await event.request.formData();
    const signalementId = String(form.get("signalementId") ?? "");
    const parsedAction = signalementActionSchema.safeParse(form.get("action"));
    const motif = String(form.get("motif") ?? "").trim();
    if (!parsedAction.success) return fail(400, { error: "Action invalide.", context: signalementId });
    try {
      await api.treatSignalement(event, signalementId, { action: parsedAction.data, motif: motif || undefined });
    } catch (err) {
      return apiFail(err, signalementId);
    }
    return { treated: signalementId };
  },

  revelerIdentite: async (event) => {
    const form = await event.request.formData();
    const signalementId = String(form.get("signalementId") ?? "");
    try {
      const result = await api.revealIdentite(event, signalementId);
      return { revealed: { signalementId, authorName: result.authorName ?? "(nom non renseigné)" } };
    } catch (err) {
      return apiFail(err, signalementId);
    }
  },

  appliquerSanction: async (event) => {
    const form = await event.request.formData();
    const targetUserId = String(form.get("targetUserId") ?? "");
    const parsedNiveau = sanctionNiveauSchema.safeParse(form.get("niveau"));
    const motif = String(form.get("motif") ?? "").trim();
    const dureeJoursRaw = String(form.get("dureeJours") ?? "").trim();
    const sujetId = String(form.get("sujetId") ?? "").trim();

    if (!targetUserId) return fail(400, { error: "Le membre ciblé est obligatoire.", context: "sanction" });
    if (!parsedNiveau.success) return fail(400, { error: "Niveau de sanction invalide.", context: "sanction" });
    if (motif.length === 0) return fail(400, { error: "Le motif de la sanction est obligatoire.", context: "sanction" });

    const dureeJours = dureeJoursRaw ? Number(dureeJoursRaw) : undefined;
    try {
      await api.applySanction(event, event.params.id, {
        targetUserId,
        niveau: parsedNiveau.data,
        motif,
        dureeJours,
        sujetId: sujetId || undefined,
      });
    } catch (err) {
      return apiFail(err, "sanction");
    }
    return { sanctionApplied: true };
  },

  examinerContestation: async (event) => {
    const form = await event.request.formData();
    const sanctionId = String(form.get("sanctionId") ?? "");
    const decision = String(form.get("decision") ?? "");
    const reponse = String(form.get("reponse") ?? "").trim();
    const nouvelleDureeJoursRaw = String(form.get("nouvelleDureeJours") ?? "").trim();
    if (decision !== "MAINTENUE" && decision !== "REDUITE" && decision !== "ANNULEE") {
      return fail(400, { error: "Décision invalide.", context: sanctionId });
    }
    if (reponse.length === 0) return fail(400, { error: "La réponse à la contestation est obligatoire.", context: sanctionId });
    try {
      await api.examineContestation(event, sanctionId, {
        decision,
        reponse,
        nouvelleDureeJours: nouvelleDureeJoursRaw ? Number(nouvelleDureeJoursRaw) : undefined,
      });
    } catch (err) {
      return apiFail(err, sanctionId);
    }
    return { contestationExamined: sanctionId };
  },
};
