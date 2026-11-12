import type { Cookies } from "@sveltejs/kit";
import type { SessionResponse } from "@laccord/api/contract";
import { takeNext } from "./nextRedirect";

/**
 * Destination après une connexion réussie (code ou lien) :
 * - première connexion → saisie du nom obligatoire (R-120) ;
 * - sinon, s'il y a une invitation en cours (R-102/R-115), la page de
 *   contexte d'adhésion ; à défaut, l'écran d'accueil.
 */
export function postAuthRedirectPath(session: SessionResponse): string {
  if (session.isNewUser) {
    return session.invitationToken
      ? `/bienvenue?invite=${encodeURIComponent(session.invitationToken)}`
      : "/bienvenue";
  }
  return session.invitationToken ? `/rejoindre/${session.invitationToken}` : "/a-faire";
}

/**
 * Destination après connexion avec, en plus, la destination mémorisée par un lien public (« Rejoindre le groupe dans
 * l'application », liste blanche stricte : voir nextRedirect.ts). Une personne qui vient de créer son compte passe d'abord par la
 * saisie de son nom : la destination reste alors mémorisée et sera reprise ensuite. Une invitation de groupe a la priorité.
 */
export function postAuthDestination(session: SessionResponse, cookies: Pick<Cookies, "get" | "delete">): string {
  if (!session.isNewUser && !session.invitationToken) {
    const next = takeNext(cookies);
    if (next) return next;
  }
  return postAuthRedirectPath(session);
}
