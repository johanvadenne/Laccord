/**
 * Pages ouvertes aux personnes SANS compte (tranche 12) : lien public en lecture seule (/p), réponse à une invitation (/i) et
 * opposition (/ne-plus-ecrire). Elles n'appellent jamais l'API avec une session, n'affichent pas la navigation de l'application
 * et reçoivent des en-têtes de sécurité propres (voir hooks.server.ts).
 *
 * Exception : /p/<jeton>/rejoindre exige une session (demande d'adhésion) : elle garde la mise en page de l'application.
 */
const PUBLIC_PREFIXES = ["/p/", "/i/", "/ne-plus-ecrire/", "/donnees/"] as const;

/** Chemin d'une requête (en-têtes de sécurité renforcés). */
export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

/** Identifiant de route SvelteKit (`/p/[token]`...) qui utilise la mise en page publique (sans navigation ni session). */
export function usesPublicChrome(routeId: string | null | undefined): boolean {
  if (!routeId) return false;
  if (!PUBLIC_PREFIXES.some((prefix) => routeId.startsWith(prefix))) return false;
  return !routeId.endsWith("/rejoindre");
}
