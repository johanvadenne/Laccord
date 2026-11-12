import { redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";
import { crumbsForSettings } from "$lib/breadcrumb";

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");
  if (!user.name) throw redirect(303, "/bienvenue");
  return { breadcrumb: crumbsForSettings("À propos") };
};
