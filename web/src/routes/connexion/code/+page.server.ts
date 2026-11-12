import { fail, redirect } from "@sveltejs/kit";
import { env } from "$env/dynamic/private";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { postAuthDestination } from "$lib/server/postAuthRedirect";
import { forgetLoginEmail, readLoginEmail, rememberLoginEmail } from "$lib/server/loginEmail";

function inviteQuery(invite: string | null | undefined): string {
  return invite ? `?invite=${encodeURIComponent(invite)}` : "";
}

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (user) throw redirect(303, user.name ? "/a-faire" : "/bienvenue");

  const invite = event.url.searchParams.get("invite");
  // Ancienne adresse `/connexion/code?email=…` (favori, lien déjà reçu) : l'adresse passe dans le cookie court et disparaît de l'URL.
  const legacy = event.url.searchParams.get("email");
  if (legacy) {
    rememberLoginEmail(event.cookies, legacy, env.NODE_ENV === "production");
    throw redirect(303, `/connexion/code${inviteQuery(invite)}`);
  }
  const email = readLoginEmail(event.cookies);
  if (!email) throw redirect(303, "/connexion");

  return { email, invite };
};

export const actions: Actions = {
  verify: async (event) => {
    const form = await event.request.formData();
    const email = readLoginEmail(event.cookies) ?? "";
    const code = String(form.get("code") ?? "").trim();

    try {
      const session = await api.verifyCode(event, { email, code });
      forgetLoginEmail(event.cookies);
      throw redirect(303, postAuthDestination(session, event.cookies));
    } catch (err) {
      if (err instanceof ApiError) {
        return fail(400, { error: err.message });
      }
      throw err;
    }
  },

  resend: async (event) => {
    const form = await event.request.formData();
    const email = readLoginEmail(event.cookies) ?? "";
    const invite = (form.get("invite") as string | null) || undefined;

    try {
      await api.requestCode(event, { email, invitationToken: invite });
      return { resent: true };
    } catch (err) {
      if (err instanceof ApiError) {
        return fail(err.status, { error: err.message });
      }
      throw err;
    }
  },
};
