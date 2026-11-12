import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { getProjectOnce } from "$lib/server/requestCache";
import { ApiError } from "$lib/server/apiClient";
import { sujetDescriptionSchema, sujetTitleSchema } from "@laccord/api/contract";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");

  let project;
  try {
    project = await getProjectOnce(event, event.params.projectId);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      return { forbidden: true, project: null, needsValidation: false };
    }
    throw err;
  }
  // Un membre simple propose un sujet soumis à validation (R-350 à R-360) ; un administrateur ou un modérateur le publie directement.
  const membership = user.memberships.find((m) => m.groupId === project.groupId);
  const privileged = membership?.status === "ACTIF" && (membership.role === "ADMINISTRATEUR" || membership.role === "MODERATEUR");
  return { forbidden: false, project, needsValidation: !privileged };
};

export const actions: Actions = {
  default: async (event) => {
    const form = await event.request.formData();
    const title = String(form.get("title") ?? "");
    const description = String(form.get("description") ?? "");

    if (title.trim() === "") return fail(400, { title, description, field: "title" as const, error: "Il manque le titre du sujet." });
    if (description.trim() === "") return fail(400, { title, description, field: "description" as const, error: "Il manque la description du sujet." });
    const parsedTitle = sujetTitleSchema.safeParse(title);
    if (!parsedTitle.success) {
      return fail(400, { title, description, field: "title" as const, error: parsedTitle.error.issues[0]?.message ?? "Titre invalide." });
    }
    const parsedDescription = sujetDescriptionSchema.safeParse(description);
    if (!parsedDescription.success) {
      return fail(400, { title, description, field: "description" as const, error: parsedDescription.error.issues[0]?.message ?? "Description invalide." });
    }

    let sujet;
    try {
      sujet = await api.proposeSujet(event, event.params.projectId, {
        title: parsedTitle.data,
        description: parsedDescription.data,
      });
    } catch (err) {
      if (err instanceof ApiError) {
        return fail(err.status === 403 ? 403 : 400, { title, description, error: err.message });
      }
      throw err;
    }

    throw redirect(303, `/sujets/${sujet.id}`);
  },
};
