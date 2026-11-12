import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { getTodoOnce } from "$lib/server/requestCache";
import { crumbsForGroupPage } from "$lib/breadcrumb";
import { parseGroupTab } from "$lib/groupTab";
import { loadAgendaTab, loadAnnouncementsTab, parseCreation } from "$lib/server/groupTabData";
import { todoHere } from "$lib/groupTodo";
import { normalizeForSearch } from "$lib/textHelpers";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const groupId = event.params.id;
  const membership = user.memberships.find((m) => m.groupId === groupId) ?? null;
  const group = { id: groupId, name: membership?.groupName ?? "" };
  const breadcrumb = crumbsForGroupPage(group);
  // Anciennes adresses conservées : ?onglet=clos -> Projets (filtre Clos), ?onglet=participants -> Membres.
  const { tab, filter } = parseGroupTab(event.url.searchParams.get("onglet"), event.url.searchParams.get("filtre"));
  const q = (event.url.searchParams.get("q") ?? "").trim();

  // Non-membre : 404 (même réponse qu'un groupe inexistant, on ne révèle pas son existence).
  if (!membership || membership.status === "PARTI" || membership.status === "INVITE") {
    error(404, { message: "Ce groupe est introuvable, ou vous n'en faites pas (ou plus) partie." });
  }
  if (membership.status === "EN_ATTENTE") {
    return { state: "attente" as const, group, breadcrumb, tab, filter, q };
  }

  const role = membership.role;
  const isAdmin = role === "ADMINISTRATEUR";
  const isAdminOrModo = isAdmin || role === "MODERATEUR";

  let projects;
  try {
    projects = await api.listProjects(event, groupId);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      // Membre suspendu (la suspension se lit côté API) ou accès retiré.
      error(403, {
        message: "Votre participation à ce groupe est suspendue pour le moment : vous ne pouvez pas en consulter les projets.",
        sanctionsHref: `/groupes/${groupId}/mes-sanctions`,
      });
    }
    throw err;
  }

  const open = projects
    .filter((p) => p.status === "EN_COURS")
    // Projets avec une action attendue d'abord ; à égalité, les plus récents (fiche, section 3).
    .sort((a, b) => b.actionsAttendues - a.actionsAttendues || b.createdAt.localeCompare(a.createdAt));
  const needle = normalizeForSearch(q);
  const closed = projects
    .filter((p) => p.status === "CLOS")
    // R-323 : du plus récemment clos au plus ancien.
    .sort((a, b) => (b.closedAt ?? "").localeCompare(a.closedAt ?? ""))
    .filter((p) => !needle || normalizeForSearch(p.name).includes(needle));
  const closedTotal = projects.filter((p) => p.status === "CLOS").length;

  // Onglets Annonces et Agenda (tranche 22) : mêmes lectures que les pages /annonces, /agenda et /sondages, 5 lignes au plus.
  // Une panne de l'API ne s'affiche jamais comme « rien à lire » : elle devient un état d'erreur de l'onglet.
  const creation = parseCreation(event.url.searchParams);
  let annoncesTab: Awaited<ReturnType<typeof loadAnnouncementsTab>> | null = null;
  let agendaTab: Awaited<ReturnType<typeof loadAgendaTab>> | null = null;
  let tabFailed = false;
  try {
    if (tab === "annonces") annoncesTab = await loadAnnouncementsTab(event, groupId, isAdminOrModo, creation?.highlightId ?? null);
    if (tab === "agenda") agendaTab = await loadAgendaTab(event, groupId, isAdminOrModo, creation?.highlightId ?? null);
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    tabFailed = true;
  }
  const soft = <T,>(promise: Promise<T>, fallback: T): Promise<T> =>
    promise.catch((err: unknown) => {
      if (err instanceof ApiError) return fallback;
      throw err;
    });
  const softOrNull = <T,>(promise: Promise<T>): Promise<T | null> => soft<T | null>(promise, null);

  // Quatre lectures INDÉPENDANTES, lancées ensemble.
  // - Demandes d'adhésion : administrateur actif seulement (le compteur de l'onglet Membres se lit sur toutes les pages). Seuls 403 et 404
  //   (accès retiré, suspension) donnent « aucune demande » ; une panne (5xx, réseau) devient un état d'erreur, jamais « aucune demande ».
  // - Membres : l'onglet Membres seulement.
  // - Carte « À faire ici » : les actions DU GROUPE dans la liste « À faire » de l'accueil (mise en cache par requête). Un confort, jamais bloquant.
  // - Carte « Prochaines étapes » (R-1725) : administrateurs seulement ; une panne de l'API ne l'empêche pas d'afficher le groupe.
  let requestsFailed = false;
  const [requests, participants, todo, steps] = await Promise.all([
    isAdmin
      ? api.listMembershipRequests(event, groupId).catch((err: unknown) => {
          if (!(err instanceof ApiError)) throw err;
          if (err.status === 403 || err.status === 404) return [];
          requestsFailed = true;
          return [];
        })
      : Promise.resolve([]),
    tab === "membres" ? api.listParticipants(event, groupId) : Promise.resolve([]),
    tab === "projets" ? softOrNull(getTodoOnce(event).then((t) => todoHere(t.actions, groupId))) : Promise.resolve(null),
    isAdmin && tab === "projets" ? softOrNull(api.getCreatorSteps(event, groupId)) : Promise.resolve(null),
  ]);

  return {
    state: "actif" as const,
    // Le bouton de retour de l'en-tête remplace le fil d'Ariane sur cette page (pas de doublon visible).
    hideBreadcrumb: true,
    steps,
    todo,
    group,
    breadcrumb,
    tab,
    filter,
    q,
    role,
    isAdmin,
    isAdminOrModo,
    open,
    closed,
    closedTotal,
    annoncesTab,
    agendaTab,
    tabFailed,
    creation: tab === "annonces" || tab === "agenda" ? creation : null,
    participants,
    requests,
    requestsFailed,
    userId: user.id,
  };
};

function failFrom(err: unknown) {
  if (err instanceof ApiError) {
    return fail(err.status === 403 || err.status === 404 || err.status === 409 ? err.status : 400, { error: err.message });
  }
  throw err;
}

export const actions: Actions = {
  // Ferme la carte « Prochaines étapes » (administrateur).
  fermerEtapes: async (event) => {
    if (!isValidId(event.params.id)) return fail(400, { error: "Adresse invalide : ce groupe est introuvable." });
    try {
      await api.closeCreatorSteps(event, event.params.id);
    } catch (err) {
      return failFrom(err);
    }
    return { message: "La carte « Prochaines étapes » est fermée." };
  },

  // Demandes d'adhésion (administrateur) : onglet Participants.
  valider: async (event) => {
    const form = await event.request.formData();
    const membershipId = form.get("membershipId");
    if (!isValidId(membershipId)) return fail(400, { error: "Identifiant de demande invalide." });
    try {
      await api.validateMembership(event, event.params.id, membershipId);
    } catch (err) {
      return failFrom(err);
    }
    return { message: "La demande d'adhésion est acceptée." };
  },

  refuser: async (event) => {
    const form = await event.request.formData();
    const membershipId = form.get("membershipId");
    if (!isValidId(membershipId)) return fail(400, { error: "Identifiant de demande invalide." });
    try {
      await api.refuseMembership(event, event.params.id, membershipId);
    } catch (err) {
      return failFrom(err);
    }
    return { message: "La demande d'adhésion est refusée." };
  },

  // Demandeur : annule sa propre demande en attente.
  annuler: async (event) => {
    try {
      await api.cancelMembershipRequest(event, event.params.id);
    } catch (err) {
      return failFrom(err);
    }
    throw redirect(303, "/groupes");
  },
};
