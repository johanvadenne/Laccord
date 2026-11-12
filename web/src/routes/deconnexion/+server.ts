import { redirect } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { apiFetch } from "$lib/server/apiClient";
import { takeNext } from "$lib/server/nextRedirect";

export const POST: RequestHandler = async (event) => {
  try {
    await apiFetch(event, "/auth/logout", { method: "POST" });
  } catch {
    // API injoignable : la session serveur n'a pas pu être révoquée (elle expirera), mais la personne est bien déconnectée ICI.
  } finally {
    // Le cookie local est TOUJOURS effacé, même si l'API ne répond pas.
    event.cookies.delete("laccord_session", { path: "/" });
  }
  // La destination mémorisée pour « Rejoindre » ne survit pas à la déconnexion (poste partagé).
  takeNext(event.cookies);
  throw redirect(303, "/connexion");
};
