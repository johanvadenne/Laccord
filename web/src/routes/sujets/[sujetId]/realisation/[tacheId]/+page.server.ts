import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { getSujetOnce } from "$lib/server/requestCache";
import { ApiError } from "$lib/server/apiClient";
import { tacheLieuTexteSchema } from "@laccord/api/contract";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  const sujetId = event.params.sujetId;
  const tacheId = event.params.tacheId;

  let sujet;
  try {
    sujet = await getSujetOnce(event, sujetId);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      return { forbidden: true, sujet: null, detail: null } as const;
    }
    throw err;
  }

  const membership = user.memberships.find((m) => m.groupId === sujet.groupId);
  const isActive = membership?.status === "ACTIF";
  const isAdminOrModo = isActive && (membership?.role === "ADMINISTRATEUR" || membership?.role === "MODERATEUR");

  let detail;
  try {
    detail = await api.getTacheDetail(event, tacheId);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      return { forbidden: true, sujet, detail: null } as const;
    }
    throw err;
  }

  const creneaux = detail.tache.type === "BENEVOLES" ? await api.listCreneaux(event, tacheId).catch(() => []) : [];
  const memberNames = await api.listGroupMemberNames(event, sujet.groupId).catch(() => []);
  const canManage = isAdminOrModo || detail.isResponsable;

  return { forbidden: false as const, sujet, detail, creneaux, isActive, isAdminOrModo, canManage, userId: user.id, memberNames };
};

function apiFail(err: unknown, fallbackStatus = 400) {
  if (err instanceof ApiError) {
    const status = err.status === 403 || err.status === 404 || err.status === 409 ? err.status : fallbackStatus;
    return fail(status, { error: err.message });
  }
  throw err;
}

export const actions: Actions = {
  changerStatut: async (event) => {
    const form = await event.request.formData();
    const statut = String(form.get("statut") ?? "A_FAIRE") as "A_FAIRE" | "EN_COURS" | "FAIT";
    try {
      await api.updateTacheStatut(event, event.params.tacheId, { statut });
    } catch (err) {
      return apiFail(err);
    }
    return { statutChanged: statut };
  },

  proposerLieu: async (event) => {
    const form = await event.request.formData();
    const niveau = String(form.get("niveau") ?? "VILLE") as "PAYS" | "REGION" | "DEPARTEMENT" | "VILLE" | "ADRESSE";
    const lieuTexte = String(form.get("lieuTexte") ?? "");
    const nomLieu = String(form.get("nomLieu") ?? "").trim();
    const precisions = String(form.get("precisions") ?? "").trim();
    const parsed = tacheLieuTexteSchema.safeParse(lieuTexte);
    if (!parsed.success) {
      return fail(400, { error: parsed.error.issues[0]?.message ?? "Lieu invalide.", context: "lieu" });
    }
    try {
      await api.setTacheLieu(event, event.params.tacheId, { niveau, lieuTexte: parsed.data, nomLieu: nomLieu || undefined, precisions: precisions || undefined });
    } catch (err) {
      return apiFail(err);
    }
    return { lieuSet: true };
  },

  creerCreneau: async (event) => {
    const form = await event.request.formData();
    const debut = String(form.get("debut") ?? "");
    const fin = String(form.get("fin") ?? "");
    const placesDisponibles = Number(form.get("placesDisponibles") ?? 0);
    if (!debut || !fin || !Number.isFinite(placesDisponibles) || placesDisponibles < 1) {
      return fail(400, { error: "Créneau invalide : date de début, de fin et nombre de places sont obligatoires.", context: "creneau" });
    }
    try {
      await api.createCreneau(event, event.params.tacheId, { debut, fin, placesDisponibles: Math.trunc(placesDisponibles) });
    } catch (err) {
      return apiFail(err);
    }
    return { creneauCreated: true };
  },

  inscrireCreneau: async (event) => {
    const form = await event.request.formData();
    const creneauId = String(form.get("creneauId") ?? "");
    const quantite = Number(form.get("quantite") ?? 1);
    try {
      await api.inscrireCreneau(event, creneauId, { quantite: Number.isFinite(quantite) && quantite >= 1 ? Math.trunc(quantite) : 1 });
    } catch (err) {
      return apiFail(err);
    }
    return { inscrit: creneauId };
  },

  proposerAide: async (event) => {
    try {
      await api.proposerAide(event, event.params.tacheId);
    } catch (err) {
      return apiFail(err);
    }
    return { aideProposed: true };
  },

  repondreAide: async (event) => {
    const form = await event.request.formData();
    const aideId = String(form.get("aideId") ?? "");
    const accept = String(form.get("accept") ?? "") === "true";
    try {
      await api.respondToAide(event, aideId, { accept });
    } catch (err) {
      return apiFail(err);
    }
    return { aideResponded: aideId };
  },

  ajouterNouvelle: async (event) => {
    const form = await event.request.formData();
    const texte = String(form.get("texte") ?? "").trim();
    if (texte.length === 0) {
      return fail(400, { error: "Le texte de la mise à jour est obligatoire.", context: "nouvelle" });
    }
    try {
      await api.addTacheNouvelle(event, event.params.tacheId, { texte });
    } catch (err) {
      return apiFail(err);
    }
    return { nouvelleAdded: true };
  },
};
