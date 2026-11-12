/**
 * SEC-4 : contrôle d'origine explicite des requêtes qui modifient l'état.
 *
 * La protection CSRF intégrée de SvelteKit ne couvre que les soumissions de
 * formulaires (types de contenu `application/x-www-form-urlencoded`,
 * `multipart/form-data`, `text/plain`) : un `POST` sans corps ou avec un autre
 * type de contenu (ex. `POST /groupes/{id}/lu`, qui n'a pas de corps) y
 * échappe. Ce contrôle s'applique à TOUTE méthode non sûre :
 *  - `Origin` présent : doit être exactement l'origine de l'application ;
 *  - `Origin` absent : accepté seulement si le navigateur n'indique pas une
 *    origine tierce (`Sec-Fetch-Site` absent, `same-origin` ou `none`).
 */
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function isSameOriginRequest(request: Pick<Request, "method" | "headers">, origin: string): boolean {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return true;
  const requestOrigin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  // `Origin: null` n'est JAMAIS accepté : il vient d'un document isolé (iframe sandbox, data:, redirection inter-origines). Les pages
  // publiques envoient `Referrer-Policy: same-origin` (et non `no-referrer`, qui faisait envoyer `null` par les formulaires natifs) :
  // leurs formulaires portent donc leur vraie origine.
  if (requestOrigin === "null") return false;
  if (requestOrigin !== null) return requestOrigin === origin;
  return fetchSite === null || fetchSite === "same-origin" || fetchSite === "none";
}
