import adapter from "@sveltejs/adapter-node";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    // LACCORD_BUILD_DIR : dossier de sortie du build, utilisé UNIQUEMENT par tests/publicEnvLeak.test.ts (un dossier temporaire : le test ne doit jamais
    // réécrire web/build, servi par un serveur en cours). Non défini : `build` comme toujours. Aucune variable de fonctionnement.
    adapter: adapter({ out: process.env.LACCORD_BUILD_DIR || "build" }),
    // Préfixe des variables d'environnement EXPOSÉES AU NAVIGATEUR ($env/static/public, $env/dynamic/public). Le défaut de SvelteKit est
    // « PUBLIC_ », qui correspond à la variable SECRÈTE de l'API PUBLIC_TOKEN_KEY (clé de hachage des jetons) : elle serait publiée dans les
    // pages si le web partageait son environnement. Ce préfixe ne correspond à aucun secret ; le web n'utilise aucune variable publique
    // (tests/publicEnvLeak.test.ts).
    env: { publicPrefix: "LACCORD_PUBLIC_" },
    // Protection CSRF de SvelteKit par défaut (aucune origine de confiance supplémentaire). Les pages publiques envoient
    // `Referrer-Policy: same-origin` : un formulaire natif (sans JavaScript) porte sa vraie origine, plus d'exception pour `Origin: null`.
    // Politique de contenu : aucune ressource tierce, scripts de l'application seulement (nonces posés par SvelteKit), pas de cadre.
    csp: {
      mode: "nonce",
      directives: {
        "default-src": ["self"],
        "script-src": ["self"],
        "style-src": ["self", "unsafe-inline"],
        "img-src": ["self", "data:"],
        "font-src": ["self"],
        "connect-src": ["self"],
        "object-src": ["none"],
        "base-uri": ["self"],
        "form-action": ["self"],
        "frame-ancestors": ["none"],
      },
    },
  },
};

export default config;
