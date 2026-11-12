import { redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { normalizeForSearch } from "$lib/textHelpers";
import { groupSujetsByStage, regroupForProject } from "$lib/projectSections";

/** R-435 : à partir de ce nombre de sujets (hors terminés), la recherche est proposée (repliée : jamais de champ visible d'emblée). */
const SEARCH_THRESHOLD = 6;

const FINISHED = new Set(["TERMINE", "PAS_RETENU", "REFUSE", "REFUSE_AU_VOTE"]);

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  // Le projet (et le fil d'Ariane) viennent de +layout.server.ts : un seul appel API pour la page et ses sous-pages.
  const { project, forbidden, group } = await event.parent();
  if (forbidden || !project) {
    return { forbidden: true as const, userId: user.id };
  }

  const membership = user.memberships.find((m) => m.groupId === project.groupId);
  const isAdminOrModo = membership?.status === "ACTIF" && (membership.role === "ADMINISTRATEUR" || membership.role === "MODERATEUR");
  const closed = project.status === "CLOS";
  const q = (event.url.searchParams.get("q") ?? "").trim();

  const [allSujets, actions, annonces, evenements, sondages] = await Promise.all([
    api.listSujets(event, project.id),
    closed
      ? Promise.resolve([])
      : api.listProjectActions(event, project.id).catch((err: unknown) => {
          // Les actions attendues sont un confort : une erreur ici ne doit pas empêcher de consulter le projet.
          if (err instanceof ApiError) return [];
          throw err;
        }),
    // R-1031 : seules les annonces EN COURS du projet figurent sur sa page (les archivées restent dans « Toutes les annonces »).
    // Un confort : une erreur ici n'empêche pas de consulter le projet.
    api
      .listAnnouncements(event, project.groupId, { section: "EN_COURS", projectId: project.id, limit: 1 })
      .catch((err: unknown) => {
        if (err instanceof ApiError) return { items: [], total: 0, limit: 1, offset: 0 };
        throw err;
      }),
    // Tranche 10 : événements à venir rattachés au projet (le passé reste dans l'agenda, R-1077). Un confort, jamais bloquant.
    api.listEvents(event, project.groupId, { section: "A_VENIR", projectId: project.id, limit: 1 }).catch((err: unknown) => {
      if (err instanceof ApiError) return { items: [], total: 0, limit: 1, offset: 0 };
      throw err;
    }),
    // Tranche 11 : sondages EN COURS rattachés au projet (les terminés restent dans la liste « Sondages » du groupe). Un confort, jamais bloquant.
    api.listPolls(event, project.groupId, { section: "EN_COURS", projectId: project.id, limit: 1 }).catch((err: unknown) => {
      if (err instanceof ApiError) return { items: [], total: 0, limit: 1, offset: 0 };
      throw err;
    }),
  ]);

  const openCount = allSujets.filter((s) => !FINISHED.has(s.status)).length;
  const showSearch = openCount >= SEARCH_THRESHOLD;
  const needle = showSearch ? normalizeForSearch(q) : "";
  const sujets = needle ? allSujets.filter((s) => normalizeForSearch(s.title).includes(needle)) : allSujets;

  const now = new Date();
  const actionBySujet: Record<string, number> = {};
  for (const action of actions) actionBySujet[action.sujetId] = (actionBySujet[action.sujetId] ?? 0) + 1;
  const groups = regroupForProject(groupSujetsByStage(sujets, now), actionBySujet);

  // Carte bilan d'un projet clos (fiche, section 12) : sujets réalisés, durée du projet.
  const accomplished = allSujets.filter((s) => s.status === "TERMINE").map((s) => ({ id: s.id, title: s.title }));
  const durationDays =
    closed && project.closedAt
      ? Math.max(1, Math.round((new Date(project.closedAt).getTime() - new Date(project.createdAt).getTime()) / 86_400_000))
      : null;

  return {
    forbidden: false as const,
    userId: user.id,
    isAdminOrModo: !!isAdminOrModo,
    isActiveMember: membership?.status === "ACTIF",
    closed,
    q,
    showSearch,
    totalSujets: allSujets.length,
    unfinishedCount: openCount,
    groups,
    groupId: project.groupId,
    groupName: group.name,
    // Le bouton « Retour au groupe » remplace le fil d'Ariane sur cette page (pas de doublon visible).
    hideBreadcrumb: true,
    actions,
    actionBySujet,
    annoncesTotal: annonces.total,
    evenementsTotal: evenements.total,
    sondagesTotal: sondages.total,
    accomplished,
    durationDays,
  };
};
