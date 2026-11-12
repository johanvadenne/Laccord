import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { groupNameSchema } from "@laccord/api/contract";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  return { breadcrumb: [{ label: "Accueil", href: "/a-faire" }, { label: "Créer un groupe" }] };
};

export const actions: Actions = {
  default: async (event) => {
    const form = await event.request.formData();
    const name = String(form.get("name") ?? "");

    if (name.trim() === "") return fail(400, { name, error: "Il manque le nom du groupe." });
    const parsed = groupNameSchema.safeParse(name);
    if (!parsed.success) {
      return fail(400, { name, error: parsed.error.issues[0]?.message ?? "Nom invalide." });
    }

    let group;
    try {
      group = await api.createGroup(event, { name: parsed.data });
    } catch (err) {
      if (err instanceof ApiError) {
        return fail(400, { name, error: err.message });
      }
      throw err;
    }

    // Plus de cul-de-sac : on arrive sur la page du nouveau groupe (onglet Projets,
    // état vide qui invite à créer un projet) ; l'invitation reste accessible depuis le groupe.
    throw redirect(303, `/groupes/${group.id}`);
  },
};
