import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { crumbsForAnnouncements } from "$lib/breadcrumb";
import { readFormValues, toUpdateBody, type AnnouncementFormValues } from "$lib/announcementForm";
import { scheduledLabel, toLocalInput } from "$lib/announcements";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const groupId = event.params.id;
  const announcementId = event.params.announcementId;
  if (!isValidId(announcementId)) error(404, { message: "Cette annonce est introuvable." });

  let annonce;
  try {
    annonce = await api.getAnnouncement(event, announcementId);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      error(404, { message: "Cette annonce est introuvable, retirée, ou pas encore publiée." });
    }
    throw err;
  }
  if (annonce.groupId !== groupId) error(404, { message: "Cette annonce est introuvable." });
  if (!annonce.canEdit) error(403, { message: "Seul un administrateur ou l'auteur de l'annonce peut la modifier." });

  const [settings, projects] = await Promise.all([api.getAnnouncementSettings(event, groupId), api.listProjects(event, groupId)]);
  const membership = user.memberships.find((m) => m.groupId === groupId);
  const isAdmin = membership?.status === "ACTIF" && membership.role === "ADMINISTRATEUR";
  const reschedulable = annonce.statut === "PROGRAMMEE";
  // Les projets proposés : ceux en cours, plus le projet actuel (même clos, pour ne pas le perdre de vue).
  const options = projects.filter((p) => p.status === "EN_COURS" || p.id === annonce.projectId).map((p) => ({ id: p.id, name: p.name }));

  const initial: AnnouncementFormValues = {
    titre: annonce.titre,
    texte: annonce.texte,
    niveau: annonce.niveau,
    projectId: annonce.projectId ?? "",
    publish: reschedulable ? "later" : "now",
    publishAtLocal: toLocalInput(annonce.publishAt),
    endMode: annonce.endsAt ? "date" : "none",
    endsAtLocal: annonce.endsAt ? toLocalInput(annonce.endsAt) : toLocalInput(new Date(Date.now() + settings.dureeParDefautJours * 86_400_000)),
    readConfirmationRequired: annonce.readConfirmationRequired,
  };
  const group = { id: groupId, name: membership?.groupName ?? "" };
  return {
    group,
    annonce: { id: annonce.id, titre: annonce.titre, niveau: annonce.niveau, statut: annonce.statut, publishAt: annonce.publishAt },
    breadcrumb: crumbsForAnnouncements(group, [
      { label: "Annonces", href: `/groupes/${groupId}/annonces` },
      { label: annonce.titre, href: `/groupes/${groupId}/annonces/${annonce.id}` },
      { label: "Modifier" },
    ]),
    projects: options,
    initial,
    reschedulable,
    publishedNote: reschedulable ? null : `Cette annonce est déjà publiée : sa date de publication ne peut plus changer. ${annonce.statut === "PROGRAMMEE" ? scheduledLabel(annonce.publishAt) : ""}`.trim(),
    canUrgent: !!isAdmin || settings.moderateursPeuventPublierUrgent,
    readDefaults: settings.confirmationLectureParDefaut,
  };
};

export const actions: Actions = {
  enregistrer: async (event) => {
    const announcementId = event.params.announcementId;
    const groupId = event.params.id;
    if (!isValidId(groupId)) return fail(400, { error: "Adresse invalide : ce groupe est introuvable." });
    if (!isValidId(announcementId)) return fail(400, { error: "Identifiant d'annonce invalide." });
    const form = await event.request.formData();
    const values = readFormValues(form);
    const confirmed = form.get("confirmeUrgent") === "1";
    if (values.projectId !== "" && !isValidId(values.projectId)) return fail(400, { values, error: "Rattachement invalide." });

    // Le niveau d'origine et le caractère reprogrammable viennent de l'API, jamais du formulaire.
    let current;
    try {
      current = await api.getAnnouncement(event, announcementId);
    } catch (err) {
      if (err instanceof ApiError) return fail(err.status === 403 || err.status === 404 ? err.status : 400, { values, error: err.message });
      throw err;
    }
    const built = toUpdateBody(values, { reschedulable: current.statut === "PROGRAMMEE", confirmeUrgent: confirmed });
    if (!built.ok) return fail(400, { values, error: built.error });
    if (values.niveau === "URGENT" && current.niveau !== "URGENT" && !confirmed) return { values, confirmUrgent: true as const };

    try {
      await api.updateAnnouncement(event, announcementId, built.body);
    } catch (err) {
      if (err instanceof ApiError) {
        const status = err.status === 403 || err.status === 404 || err.status === 409 ? err.status : 400;
        return fail(status, { values, error: err.message });
      }
      throw err;
    }
    throw redirect(303, `/groupes/${encodeURIComponent(groupId)}/annonces/${encodeURIComponent(announcementId)}`);
  },

  revenir: async (event) => {
    const form = await event.request.formData();
    return { values: readFormValues(form) };
  },
};
