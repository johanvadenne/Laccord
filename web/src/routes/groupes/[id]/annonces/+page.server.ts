import { error, redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { LEVEL_ORDER } from "$lib/announcements";
import { hasUnsafeTextChars, type AnnouncementLevelDto } from "@laccord/api/contract";

const PAGE_SIZE = 20;

type Onglet = "en-cours" | "archives" | "retirees";

function levelOf(value: string | null): AnnouncementLevelDto | undefined {
  return LEVEL_ORDER.find((level) => level === value);
}

/**
 * « Toutes les annonces » : en cours (avec, pour un administrateur, les programmées), puis archives ; filtres par
 * projet et niveau, recherche par mot-clé, pagination. Tout est calculé par l'API (horloge du serveur).
 */
export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const groupId = event.params.id;
  const membership = user.memberships.find((m) => m.groupId === groupId);
  const canPublish = membership?.status === "ACTIF" && (membership.role === "ADMINISTRATEUR" || membership.role === "MODERATEUR");

  const params = event.url.searchParams;
  // « Retirées » : l'API ne les renvoie qu'à leur auteur et aux administrateurs ; le web ne propose l'onglet qu'à ceux qui publient.
  const wanted = params.get("onglet");
  const onglet: Onglet = wanted === "archives" ? "archives" : wanted === "retirees" && canPublish ? "retirees" : "en-cours";
  const rawQ = (params.get("q") ?? "").trim().slice(0, 100);
  // Un caractère que la base refuse (NUL, surrogate isolé) est signalé, jamais transmis à l'API.
  const qError = hasUnsafeTextChars(rawQ) ? "La recherche contient un caractère non autorisé." : null;
  const q = qError ? "" : rawQ;
  const rawProject = params.get("projet");
  const niveau = levelOf(params.get("niveau"));
  const offset = Math.max(0, Math.min(100_000, Number.parseInt(params.get("debut") ?? "0", 10) || 0));

  try {
    const projects = await api.listProjects(event, groupId);
    // Un projet inconnu (ou d'un autre groupe) n'est pas une erreur : le filtre est simplement ignoré.
    const projectId = rawProject && isValidId(rawProject) && projects.some((p) => p.id === rawProject) ? rawProject : undefined;
    const [list, scheduled] = await Promise.all([
      api.listAnnouncements(event, groupId, {
        section: onglet === "archives" ? "ARCHIVEES" : onglet === "retirees" ? "RETIREES" : "EN_COURS",
        projectId,
        niveau,
        q: q || undefined,
        limit: PAGE_SIZE,
        offset,
      }),
      // Programmées : visibles de leur auteur et des administrateurs seulement (l'API filtre) ; inutile avec un filtre.
      onglet === "en-cours" && offset === 0 && canPublish
        ? api.listAnnouncements(event, groupId, { section: "PROGRAMMEES", limit: 20 })
        : Promise.resolve(null),
    ]);
    return {
      group: { id: groupId, name: membership?.groupName ?? "" },
      canPublish: !!canPublish,
      onglet,
      q,
      qError,
      canSeeRetired: !!canPublish,
      projectId: projectId ?? "",
      niveau: niveau ?? "",
      offset,
      pageSize: PAGE_SIZE,
      projects: projects.map((p) => ({ id: p.id, name: p.name, status: p.status })),
      items: list.items,
      total: list.total,
      scheduled: scheduled?.items ?? [],
      filtered: Boolean(q || projectId || niveau),
      justRetired: params.get("retiree") === "1",
    };
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      error(403, { message: "Seuls les membres actifs du groupe peuvent consulter ses annonces." });
    }
    throw err;
  }
};
