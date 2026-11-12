import { redirect } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

/**
 * Ancien lien des notifications « Nouvelle demande d'adhésion » : l'API produisait
 * `/groupes/<id>/demandes`, alors que la page des demandes est `/groupes/<id>/membres`.
 * Les notifications déjà enregistrées gardent ce lien : on les redirige plutôt que
 * de les laisser sur une page introuvable.
 */
export const GET: RequestHandler = ({ params }) => {
  throw redirect(308, `/groupes/${encodeURIComponent(params.id)}/membres`);
};
