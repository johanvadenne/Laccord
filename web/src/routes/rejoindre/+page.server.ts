import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { extractInvitationToken } from "$lib/invitationToken";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  return { signedIn: !!user, breadcrumb: user ? [{ label: "Accueil", href: "/a-faire" }, { label: "Rejoindre un groupe" }] : [] };
};

export const actions: Actions = {
  // R-201 : le web n'a pas toujours d'appareil photo, on propose la saisie du lien ou du code d'invitation.
  default: async (event) => {
    const form = await event.request.formData();
    const value = String(form.get("invitation") ?? "");
    const token = extractInvitationToken(value);
    if (!token) {
      return fail(400, {
        invitation: value,
        error: "Ce lien ou ce code n'est pas reconnu. Collez le lien reçu en entier.",
      });
    }
    throw redirect(303, `/rejoindre/${token}`);
  },
};
