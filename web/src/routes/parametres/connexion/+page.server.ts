import { fail, redirect } from "@sveltejs/kit";
import { emailSchema } from "@laccord/api/contract";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { crumbsForSettings } from "$lib/breadcrumb";

/** Paramètres, section Connexion : adresse du compte, méthode actuelle, changement d'adresse (code envoyé à la NOUVELLE adresse). */
export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  return { breadcrumb: crumbsForSettings("Connexion") };
};

function apiFail(err: unknown, scope: string) {
  if (err instanceof ApiError) return fail(err.status === 429 ? 429 : 400, { error: err.message, scope });
  throw err;
}

export const actions: Actions = {
  request: async (event) => {
    const form = await event.request.formData();
    const parsed = emailSchema.safeParse(form.get("newEmail"));
    if (!parsed.success) return fail(400, { error: parsed.error.issues[0]?.message ?? "Adresse invalide.", scope: "request" });
    try {
      const sent = await api.requestEmailChange(event, parsed.data);
      // Réponse neutre : la même, que l'adresse soit libre ou déjà utilisée.
      return { codeSent: true, message: sent.message, newEmail: parsed.data };
    } catch (err) {
      return apiFail(err, "request");
    }
  },

  confirm: async (event) => {
    const form = await event.request.formData();
    const code = form.get("code");
    if (typeof code !== "string" || !/^[0-9]{6}$/.test(code.trim())) return fail(400, { error: "Le code contient exactement 6 chiffres.", scope: "confirm", codeSent: true });
    try {
      const done = await api.confirmEmailChange(event, code.trim());
      return { emailChanged: done.email };
    } catch (err) {
      const failure = apiFail(err, "confirm");
      return failure;
    }
  },
};
