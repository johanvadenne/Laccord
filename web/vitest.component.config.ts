import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vitest/config";

// Configuration Vitest séparée pour les tests de composants Svelte (rendu réel
// en jsdom via @testing-library/svelte), distincte de vite.config.ts qui sert
// les tests "node" (unitaires server-only, intégration). Deux raisons de les
// séparer plutôt que de changer `environment` globalement :
// 1. `resolve.conditions: ["browser"]` est nécessaire ici pour que le paquet
//    `svelte` (et le code généré par le compilateur pour les composants)
//    résolve vers son runtime client plutôt que son runtime serveur — sans
//    quoi `mount(...)` échoue avec "not available on the server", même avec
//    `test.environment: "jsdom"` (la condition de résolution de module et
//    l'environnement de test sont deux réglages indépendants côté Vitest/Vite).
// 2. Cette condition "browser" ne doit pas s'appliquer aux tests "node"
//    existants (apiClient, intégration) qui ciblent volontairement le runtime
//    serveur de certains modules `$lib/server/*`.
export default defineConfig({
  plugins: [sveltekit()],
  resolve: {
    conditions: ["browser"],
  },
  test: {
    environment: "jsdom",
    include: ["tests/component/**/*.test.ts"],
    setupFiles: ["tests/componentSetup.ts"],
  },
});
