import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { anonymatModeSchema } from "@laccord/api/contract";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const membership = user.memberships.find((m) => m.groupId === event.params.id);
  const isMember = membership?.status === "ACTIF" || membership?.status === "SUSPENDU";
  const isActive = membership?.status === "ACTIF";
  const isAdmin = membership?.role === "ADMINISTRATEUR" && isActive;
  const isAdminOrModo = isAdmin || (membership?.role === "MODERATEUR" && isActive);
  const groupName = membership?.groupName ?? "";
  // Tranche 17 : message de retour du transfert de l'administration (la personne n'est alors plus administrateur).
  const transferred = event.url.searchParams.get("transfert") === "ok";

  // Fiche page groupe, section 2 : « Mes notifications » et « Quitter le groupe » sont visibles de tous les
  // membres ; les réglages du groupe (confidentialité, modération) ne le sont que des administrateurs.
  if (!isAdmin) {
    return { groupId: event.params.id, groupName, isMember: !!isMember, isAdmin: false as const, isAdminOrModo: !!isAdminOrModo, group: null, annonces: null, sondages: null, transferred };
  }

  const [groups, annonces, sondages] = await Promise.all([
    api.listGroups(event),
    api.getAnnouncementSettings(event, event.params.id),
    api.getPollSettings(event, event.params.id),
  ]);
  const group = groups.find((g) => g.id === event.params.id) ?? null;
  return { groupId: event.params.id, groupName, isMember: true, isAdmin: true as const, isAdminOrModo: true, group, annonces, sondages, transferred };
};

/**
 * Échec d'une action : `section` dit quelle section reste ouverte (le serveur pose `open`, repli sans JavaScript) ; `field` désigne le champ
 * fautif (aria-invalid, focus) ; `values` rend la saisie (jamais perdue après une erreur).
 */
type Section = "anonymat" | "noms" | "moderation" | "annonces" | "sondages";
function apiFail(err: unknown, section: Section, values?: Record<string, string>) {
  if (err instanceof ApiError) return fail(err.status === 403 || err.status === 400 ? err.status : 400, { error: err.message, section, values });
  throw err;
}
const badAddress = (section: Section) => fail(400, { error: "Adresse invalide : ce groupe est introuvable.", section });

export const actions: Actions = {
  updateAnonymatMode: async (event) => {
    const form = await event.request.formData();
    const parsed = anonymatModeSchema.safeParse(form.get("mode"));
    if (!parsed.success) return fail(400, { error: "Mode d'anonymat invalide.", section: "anonymat" as Section, field: "mode" });
    try {
      await api.updateGroupAnonymatMode(event, event.params.id, parsed.data);
    } catch (err) {
      return apiFail(err, "anonymat");
    }
    return { anonymatModeUpdated: true, section: "anonymat" as Section };
  },

  // Noms des membres (R-1242) : exiger le nom et le prénom efface les noms choisis dans le groupe. Journalisé (R-1240).
  updateNomsExiges: async (event) => {
    if (!isValidId(event.params.id)) return badAddress("noms");
    const form = await event.request.formData();
    const value = form.get("nomPrenomExiges") === "on";
    try {
      await api.setNomPrenomExiges(event, event.params.id, value);
    } catch (err) {
      return apiFail(err, "noms");
    }
    return { nomsExigesUpdated: value, section: "noms" as Section };
  },

  // Annonces (R-1020, R-1022, R-1030, R-1043) : réservé aux administrateurs (l'API le vérifie aussi).
  updateAnnonces: async (event) => {
    if (!isValidId(event.params.id)) return badAddress("annonces");
    const form = await event.request.formData();
    const duree = Number(form.get("dureeParDefautJours"));
    if (!Number.isInteger(duree) || duree < 1 || duree > 365) {
      return fail(400, {
        error: "La durée d'une annonce doit être un nombre entier de jours, de 1 à 365.",
        section: "annonces" as Section,
        field: "dureeParDefautJours",
        values: { dureeParDefautJours: String(form.get("dureeParDefautJours") ?? "") },
      });
    }
    try {
      await api.updateAnnouncementSettings(event, event.params.id, {
        moderateursPeuventPublierUrgent: form.get("moderateursPeuventPublierUrgent") === "on",
        confirmationLectureParDefaut: {
          INFORMATION: form.get("lectureInformation") === "on",
          IMPORTANT: form.get("lectureImportant") === "on",
          URGENT: form.get("lectureUrgent") === "on",
        },
        dureeParDefautJours: duree,
      });
    } catch (err) {
      return apiFail(err, "annonces", { dureeParDefautJours: String(duree) });
    }
    return { annoncesUpdated: true, section: "annonces" as Section };
  },

  // Sondages (§8) : durée par défaut et seuil de suggestion de débat (R-1091). Réservé aux administrateurs (l'API le vérifie aussi).
  updateSondages: async (event) => {
    if (!isValidId(event.params.id)) return badAddress("sondages");
    const form = await event.request.formData();
    const rawDuree = String(form.get("dureeParDefautJours") ?? "").trim();
    const rawSeuil = String(form.get("seuilDebatPct") ?? "").trim();
    const rawAnon = String(form.get("seuilAnonymeMin") ?? "").trim();
    const typed = { dureeParDefautJours: rawDuree, seuilDebatPct: rawSeuil, seuilAnonymeMin: rawAnon };
    const anonMin = /^[0-9]{1,3}$/.test(rawAnon) ? Number(rawAnon) : Number.NaN;
    const duree = /^[0-9]{1,3}$/.test(rawDuree) ? Number(rawDuree) : Number.NaN;
    const seuil = /^[0-9]{1,3}$/.test(rawSeuil) ? Number(rawSeuil) : Number.NaN;
    if (!Number.isInteger(duree) || duree < 1 || duree > 90) {
      return fail(400, { error: "La durée d'un sondage doit être un nombre entier de jours, de 1 à 90.", section: "sondages" as Section, field: "dureeParDefautJours", values: typed });
    }
    if (!Number.isInteger(seuil) || seuil < 50 || seuil > 99) {
      return fail(400, { error: "Le seuil de débat doit être un nombre entier, de 50 à 99 %.", section: "sondages" as Section, field: "seuilDebatPct", values: typed });
    }
    if (!Number.isInteger(anonMin) || anonMin < 3 || anonMin > 50) {
      return fail(400, { error: "Le minimum de répondants doit être un nombre entier, de 3 à 50.", section: "sondages" as Section, field: "seuilAnonymeMin", values: typed });
    }
    try {
      await api.updatePollSettings(event, event.params.id, { dureeParDefautJours: duree, seuilDebatPct: seuil, seuilAnonymeMin: anonMin });
    } catch (err) {
      return apiFail(err, "sondages", typed);
    }
    return { sondagesUpdated: true, section: "sondages" as Section };
  },

  updateSeuilMasquageAuto: async (event) => {
    const form = await event.request.formData();
    const seuil = Number(form.get("seuil"));
    if (!Number.isInteger(seuil) || seuil < 1) {
      return fail(400, { error: "Le seuil de masquage doit être un nombre entier, d'au moins 1.", section: "moderation" as Section, field: "seuil", values: { seuil: String(form.get("seuil") ?? "") } });
    }
    try {
      await api.updateSeuilMasquageAuto(event, event.params.id, seuil);
    } catch (err) {
      return apiFail(err, "moderation", { seuil: String(seuil) });
    }
    return { seuilUpdated: true, section: "moderation" as Section };
  },
};
