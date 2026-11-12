import { error, redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { crumbsForPolls } from "$lib/breadcrumb";
import type { PollFormatDto } from "@laccord/api/contract";

const PAGE_SIZE = 20;

type Onglet = "en-cours" | "termines";

function formatOf(value: string | null): PollFormatDto | undefined {
  return value === "CHOIX" || value === "DATES" ? value : undefined;
}

/** Liste « Sondages » du groupe : en cours (le plus proche de sa fin d'abord), puis terminés ; filtres format et projet. */
export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const groupId = event.params.id;
  if (!isValidId(groupId)) error(404, { message: "Ce groupe est introuvable." });
  const membership = user.memberships.find((m) => m.groupId === groupId);
  const canCreate = membership?.status === "ACTIF" && (membership.role === "ADMINISTRATEUR" || membership.role === "MODERATEUR");

  const params = event.url.searchParams;
  const onglet: Onglet = params.get("onglet") === "termines" ? "termines" : "en-cours";
  const format = formatOf(params.get("format"));
  const rawProject = params.get("projet");
  const offset = Math.max(0, Math.min(100_000, Number.parseInt(params.get("debut") ?? "0", 10) || 0));

  try {
    const projects = await api.listProjects(event, groupId);
    // Un projet inconnu (ou d'un autre groupe) n'est pas une erreur : le filtre est simplement ignoré.
    const projectId = rawProject && isValidId(rawProject) && projects.some((p) => p.id === rawProject) ? rawProject : undefined;
    const list = await api.listPolls(event, groupId, { section: onglet === "termines" ? "TERMINES" : "EN_COURS", projectId, format, limit: PAGE_SIZE, offset });
    const group = { id: groupId, name: membership?.groupName ?? "" };
    return {
      group,
      canCreate: !!canCreate,
      onglet,
      format: format ?? "",
      projectId: projectId ?? "",
      offset,
      pageSize: PAGE_SIZE,
      projects: projects.map((p) => ({ id: p.id, name: p.name })),
      items: list.items,
      total: list.total,
      filtered: Boolean(format || projectId),
      now: new Date().toISOString(),
      breadcrumb: crumbsForPolls(group, [{ label: "Sondages" }]),
    };
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      error(403, { message: "Seuls les membres actifs du groupe peuvent consulter ses sondages." });
    }
    throw err;
  }
};
