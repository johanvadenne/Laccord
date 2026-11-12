import { error, redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { crumbsForEvents } from "$lib/breadcrumb";
import { CATEGORY_ORDER, dayKey, groupByMonth, monthKeyOf, parseMonthKey, shiftMonth } from "$lib/events";

const PAGE_SIZE = 20;
/** Limite explicite de la vue calendrier (maximum accepté par l'API) : la page dit à l'écran si elle est atteinte. */
const MONTH_LIMIT = 200;

/**
 * Agenda du groupe : liste chronologique par mois (à venir d'abord, puis « Passés »), vue calendrier mensuelle,
 * filtres par projet et catégorie. Tout est calculé par l'API (horloge du serveur, droits, visibilité).
 */
export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const groupId = event.params.id;
  const membership = user.memberships.find((m) => m.groupId === groupId);
  if (membership?.status !== "ACTIF") {
    error(403, { message: "Seul un membre actif du groupe peut consulter son agenda." });
  }
  const isAdminOrModo = membership.role === "ADMINISTRATEUR" || membership.role === "MODERATEUR";

  const params = event.url.searchParams;
  const vue = params.get("vue") === "calendrier" ? ("calendrier" as const) : ("liste" as const);
  const showPast = params.get("passes") === "1";
  const nowIso = new Date().toISOString();
  const currentMonth = monthKeyOf(nowIso);
  const monthParam = parseMonthKey(params.get("mois"));
  const mois = monthParam ? `${monthParam.year}-${String(monthParam.month).padStart(2, "0")}` : currentMonth;
  const categorie = CATEGORY_ORDER.find((c) => c === params.get("categorie"));
  const offset = Math.max(0, Math.min(100_000, Number.parseInt(params.get("debut") ?? "0", 10) || 0));
  const group = { id: groupId, name: membership.groupName };

  try {
    const projects = (await api.listProjects(event, groupId)).map((p) => ({ id: p.id, name: p.name, closed: p.status === "CLOS" }));
    // Un projet inconnu (ou d'un autre groupe) n'est pas une erreur : le filtre est simplement ignoré.
    const wanted = params.get("projet");
    const projectId = wanted && isValidId(wanted) && projects.some((p) => p.id === wanted) ? wanted : undefined;

    const [propositions, main] = await Promise.all([
      api.listEvents(event, groupId, { section: "PROPOSITIONS", projectId, categorie, limit: 20 }),
      vue === "calendrier"
        ? api.listEvents(event, groupId, { section: "MOIS", mois, projectId, categorie, limit: MONTH_LIMIT })
        : api.listEvents(event, groupId, { section: showPast ? "PASSES" : "A_VENIR", projectId, categorie, limit: PAGE_SIZE, offset }),
    ]);

    return {
      group,
      breadcrumb: crumbsForEvents(group, [{ label: "Agenda" }]),
      vue,
      showPast,
      mois,
      moisPrecedent: shiftMonth(mois, -1),
      moisSuivant: shiftMonth(mois, 1),
      isCurrentMonth: mois === currentMonth,
      today: dayKey(nowIso),
      withdrawn: params.get("retiree") === "1",
      now: nowIso,
      projectId: projectId ?? "",
      categorie: categorie ?? "",
      projects,
      isAdminOrModo,
      propositions: propositions.items,
      items: main.items,
      total: main.total,
      limit: main.limit,
      offset: main.offset,
      months: vue === "liste" ? groupByMonth(main.items) : [],
      createLabel: isAdminOrModo ? "Créer un événement" : "Proposer un événement",
    };
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      error(403, {
        message: "Votre participation à ce groupe est suspendue pour le moment : vous ne pouvez pas en consulter l'agenda.",
        sanctionsHref: `/groupes/${groupId}/mes-sanctions`,
      });
    }
    throw err;
  }
};
