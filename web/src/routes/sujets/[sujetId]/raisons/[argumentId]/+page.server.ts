import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";
import { readViewer } from "$lib/server/sujetContext";
import { argumentActions } from "$lib/server/sujetContrib";

const NOT_FOUND = "Cette raison est introuvable, ou vous n'y avez pas accès.";

/**
 * Page de repli de TOUTES les actions par raison (tranche 20, H5) : répondre, signaler, modifier, préciser, retirer. Les actions sont celles de
 * `/sujets/<id>` (module partagé) ; les droits sont inchangés : un tiers ne voit ni Modifier ni Retirer, et l'API refuse de toute façon.
 */
export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  const { sujetId, argumentId } = event.params;
  if (!isValidId(argumentId)) error(404, { message: NOT_FOUND });

  const viewer = await readViewer(event, user, sujetId);
  if (!viewer) error(404, { message: NOT_FOUND });

  let all;
  try {
    all = (await Promise.all([api.listArgumentsBySide(event, sujetId, "POUR"), api.listArgumentsBySide(event, sujetId, "CONTRE")])).flat();
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) error(404, { message: NOT_FOUND });
    throw err;
  }
  const arg = all.find((a) => a.id === argumentId);
  if (!arg || arg.withdrawnTextCleared) error(404, { message: NOT_FOUND });

  const [replies, memberNames] = await Promise.all([
    arg.replyCount > 0 ? api.listArgumentReplies(event, argumentId).catch(() => []) : Promise.resolve([]),
    api.listGroupMemberNames(event, viewer.sujet.groupId).catch(() => []),
  ]);
  const open = viewer.active && !viewer.projectClosed && viewer.sujet.status === "DEBAT";

  return {
    sujetId,
    sujetTitle: viewer.sujet.title,
    arg,
    replies,
    memberNames,
    userId: user.id,
    /** Répondre, modifier, préciser et retirer : membre actif, débat ouvert, projet non clos. */
    canWrite: open,
    /** Signaler reste possible à tout membre actif (l'API l'autorise aussi dans un projet clos). */
    canReport: viewer.active && !arg.isOwnContribution,
    hideBreadcrumb: true,
  };
};

export const actions: Actions = {
  ...argumentActions,
  // Une raison retirée n'a plus de page : on revient au débat avec la confirmation (le retrait garde sa règle d'API).
  retirerArgument: async (event) => {
    try {
      await api.withdrawArgument(event, event.params.argumentId);
    } catch (err) {
      if (err instanceof ApiError) return fail(err.status === 403 || err.status === 404 || err.status === 409 ? err.status : 400, { error: err.message, context: "withdraw" });
      throw err;
    }
    throw redirect(303, `/sujets/${encodeURIComponent(event.params.sujetId)}?onglet=debat`);
  },
};
