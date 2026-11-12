import { redirect } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

/** Ancienne adresse de la liste des projets : c'est désormais l'onglet « Projets » de la page du groupe. */
export const GET: RequestHandler = ({ params }) => {
  throw redirect(308, `/groupes/${encodeURIComponent(params.id)}`);
};
