/**
 * En-têtes de sécurité des pages publiques (tranche 12) : ni cache (un lien désactivé doit cesser de fonctionner), ni indexation,
 * aucun `Referer` envoyé (le jeton est dans l'URL de la page), pas d'inclusion dans un cadre, pas de contenu deviné.
 * La politique de contenu (CSP) est posée globalement par SvelteKit (svelte.config.js, nonces).
 */
export const PUBLIC_PAGE_HEADERS: Record<string, string> = {
  "cache-control": "no-store",
  "x-robots-tag": "noindex, nofollow",
  // same-origin et non no-referrer : ces pages n'ont aucun lien tiers ; un formulaire natif garde ainsi sa vraie origine (Origin) sans
  // exception dans le contrôle CSRF, et aucun Referer (jeton dans l'URL) ne part jamais vers un autre site.
  "referrer-policy": "same-origin",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
};
