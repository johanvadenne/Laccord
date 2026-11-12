import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { projectNameSchema } from "@laccord/api/contract";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  const membership = user.memberships.find((m) => m.groupId === event.params.id);
  const canCreate =
    membership?.status === "ACTIF" && (membership.role === "ADMINISTRATEUR" || membership.role === "MODERATEUR");

  if (!canCreate) error(403, { message: "Seuls les administrateurs et les modérateurs du groupe peuvent créer un projet." });

  return { groupId: event.params.id, groupName: membership?.groupName ?? "", canCreate };
};

export const actions: Actions = {
  default: async (event) => {
    const form = await event.request.formData();
    const name = String(form.get("name") ?? "");
    const pourquoi = String(form.get("pourquoi") ?? "").trim();
    const quoi = String(form.get("quoi") ?? "").trim();
    const qui = String(form.get("qui") ?? "").trim();
    const quand = String(form.get("quand") ?? "").trim();

    if (name.trim() === "") return fail(400, { name, pourquoi, quoi, qui, quand, error: "Il manque le nom du projet." });
    const parsed = projectNameSchema.safeParse(name);
    if (!parsed.success) {
      return fail(400, { name, pourquoi, quoi, qui, quand, error: parsed.error.issues[0]?.message ?? "Nom invalide." });
    }

    let project;
    try {
      project = await api.createProject(event, event.params.id, {
        name: parsed.data,
        pourquoi: pourquoi || undefined,
        quoi: quoi || undefined,
        qui: qui || undefined,
        quand: quand || undefined,
      });
    } catch (err) {
      if (err instanceof ApiError) {
        return fail(err.status === 403 ? 403 : 400, { name, pourquoi, quoi, qui, quand, error: err.message });
      }
      throw err;
    }

    throw redirect(303, `/projets/${project.id}`);
  },
};
