import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import type { Crumb } from "$lib/breadcrumb";

/** Confirmation de la suppression du compte : une vraie page (jamais une boîte modale piégeante), accessible au clavier. */
export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  const breadcrumb: Crumb[] = [
    { label: "Accueil", href: "/a-faire" },
    { label: "Paramètres", href: "/parametres" },
    { label: "Mes données", href: "/parametres/donnees" },
    { label: "Supprimer mon compte" },
  ];
  return { breadcrumb };
};

export const actions: Actions = {
  delete: async (event) => {
    const form = await event.request.formData();
    const confirmation = form.get("confirmation");
    if (typeof confirmation !== "string" || confirmation.trim().length === 0) {
      return fail(400, { error: "Pour confirmer, retapez votre adresse e-mail ou le mot SUPPRIMER." });
    }
    try {
      await api.requestDeletion(event, confirmation);
    } catch (err) {
      // 409 LAST_ADMIN : l'API liste les groupes bloquants, pour proposer le transfert de l'administration de chacun.
      if (err instanceof ApiError) return fail(err.status === 409 ? 409 : 400, { error: err.message, groups: err.code === "LAST_ADMIN" ? err.groups : [] });
      throw err;
    }
    throw redirect(303, "/compte-en-suppression");
  },
};
