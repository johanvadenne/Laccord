import { fail, redirect } from "@sveltejs/kit";
import { env } from "$env/dynamic/private";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { emailSchema } from "@laccord/api/contract";
import { takeNext } from "$lib/server/nextRedirect";
import { rememberLoginEmail } from "$lib/server/loginEmail";

function inviteSuffix(invite: string | null): string {
  return invite ? `?invite=${encodeURIComponent(invite)}` : "";
}

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  const invite = event.url.searchParams.get("invite");

  if (user) {
    if (!user.name) throw redirect(303, `/bienvenue${invite ? `?invite=${invite}` : ""}`);
    if (invite) throw redirect(303, `/rejoindre/${invite}`);
    throw redirect(303, takeNext(event.cookies) ?? "/a-faire");
  }

  let invitedGroupName: string | null = null;
  let invitationError: string | null = null;
  if (invite) {
    try {
      const info = await api.getInvitationPublicInfo(event, invite);
      invitedGroupName = info.groupName;
    } catch (err) {
      // R-101 : lien expiré/désactivé -> message clair, connexion normale toujours possible.
      invitationError =
        err instanceof ApiError ? err.message : "Cette invitation n'est plus valide.";
    }
  }

  return { invite, invitedGroupName, invitationError };
};

export const actions: Actions = {
  default: async (event) => {
    const form = await event.request.formData();
    const email = String(form.get("email") ?? "");
    const invite = (form.get("invite") as string | null) || null;

    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      return fail(400, {
        email,
        error: parsed.error.issues[0]?.message ?? "Adresse e-mail invalide.",
      });
    }

    try {
      await api.requestCode(event, { email: parsed.data, invitationToken: invite ?? undefined });
    } catch (err) {
      if (err instanceof ApiError) {
        return fail(err.status, { email, error: err.message });
      }
      throw err;
    }

    // L adresse reste dans un cookie court et non dans l URL de la page suivante.
    rememberLoginEmail(event.cookies, parsed.data, env.NODE_ENV === "production");
    throw redirect(303, `/connexion/code${inviteSuffix(invite)}`);
  },
};
