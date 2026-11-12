import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { displayNameSchema } from "@laccord/api/contract";
import { takeNext } from "$lib/server/nextRedirect";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");

  const invite = event.url.searchParams.get("invite");
  if (user.name) {
    throw redirect(303, invite ? `/rejoindre/${invite}` : (takeNext(event.cookies) ?? "/a-faire"));
  }

  return { invite, suggestedName: user.name ?? "" };
};

export const actions: Actions = {
  default: async (event) => {
    const form = await event.request.formData();
    const name = String(form.get("name") ?? "");
    const invite = (form.get("invite") as string | null) || null;

    const parsed = displayNameSchema.safeParse(name);
    if (!parsed.success) {
      return fail(400, { name, error: parsed.error.issues[0]?.message ?? "Nom invalide." });
    }

    try {
      await api.completeProfile(event, parsed.data);
    } catch (err) {
      if (err instanceof ApiError) {
        return fail(400, { name, error: err.message });
      }
      throw err;
    }

    throw redirect(303, invite ? `/rejoindre/${invite}` : (takeNext(event.cookies) ?? "/a-faire"));
  },
};
