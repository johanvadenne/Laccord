import { error } from "@sveltejs/kit";
import type { LayoutServerLoad } from "./$types";
import { crumbsForGroupPage, subpageLabelForGroup } from "$lib/breadcrumb";

/**
 * Fil d'Ariane de toutes les pages d'un groupe (Accueil > Groupe > page) :
 * une seule source pour la page du groupe et ses sous-pages (invitation,
 * demandes, paramètres, modération, sanctions, nouveau projet, départ).
 *
 * C'est aussi le point unique de contrôle d'accès (statut HTTP réel, jamais une page « refusée » en 200) :
 * - non-membre, ancien membre, invitation non acceptée : 404, identique à un groupe inexistant (l'existence
 *   d'un groupe n'est pas révélée) ;
 * - demande en attente : seule la page du groupe est accessible (c'est l'état de sa propre demande) ;
 * - membre suspendu : 403, sauf ses sanctions (pour les consulter/contester) et le départ du groupe.
 * Les suspensions par sanction ne sont pas visibles ici (statut stocké inchangé) : elles se lisent dans le refus
 * de l'API, converti en 403 par la page du groupe et ses sous-pages.
 */
export const load: LayoutServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user || !user.name) return { breadcrumb: [] };
  const groupId = event.params.id;
  const membership = user.memberships.find((m) => m.groupId === groupId);
  const path = event.url.pathname.replace(/\/+$/, "");

  if (!membership || membership.status === "PARTI" || membership.status === "INVITE") {
    error(404, { message: "Ce groupe est introuvable, ou vous n'en faites pas (ou plus) partie." });
  }
  if (membership.status === "EN_ATTENTE" && path !== `/groupes/${groupId}`) {
    error(403, { message: "Votre demande d'adhésion est en attente de validation : ce groupe n'est pas encore accessible." });
  }
  if (membership.status === "SUSPENDU" && !path.endsWith("/mes-sanctions") && !path.endsWith("/quitter")) {
    error(403, {
      message: "Votre participation à ce groupe est suspendue pour le moment.",
      sanctionsHref: `/groupes/${groupId}/mes-sanctions`,
    });
  }

  const sub = subpageLabelForGroup(event.url.pathname);
  return { breadcrumb: crumbsForGroupPage({ id: groupId, name: membership.groupName }, sub ?? undefined) };
};
