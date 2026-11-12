import { redirect } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

/**
 * Lien des notifications « Sanction appliquée » : l'API produit `/groupes/<id>/sanctions`
 * alors que la page des sanctions de la personne est `/groupes/<id>/mes-sanctions`.
 */
export const GET: RequestHandler = ({ params }) => {
  throw redirect(308, `/groupes/${encodeURIComponent(params.id)}/mes-sanctions`);
};
