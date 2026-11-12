/**
 * Défense en profondeur contre la redirection ouverte (open redirect) :
 * n'accepte comme cible de `redirect()` qu'un chemin interne à l'application
 * — jamais une URL absolue (`https://...`) ni un chemin protocole-relatif
 * (`//attaquant.example`, que le navigateur résout vers un autre hôte).
 *
 * Utilisé en dernier recours sur une valeur déjà censée être fiable (ex. le
 * `lienUrl` renvoyé par l'API, authentifiée, jamais celui soumis par un
 * formulaire client) : voir routes/notifications/+page.server.ts (action
 * `ouvrir`).
 */
export function sanitizeInternalPath(path: string, fallback: string): string {
  if (path.startsWith("/") && !path.startsWith("//")) return path;
  return fallback;
}
