import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [sveltekit()],
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Les tests de composants (rendu Svelte réel en jsdom) vivent sous
    // tests/component et ont besoin d'un runtime client (voir
    // vitest.component.config.ts) : la résolution par défaut de ce fichier-ci
    // reste "node" (SSR-like), nécessaire pour $lib/server/* et les tests
    // d'intégration existants.
    // tests/integration : lancés à part et en série (vitest.integration.config.ts), car ils démarrent chacun un serveur Vite.
    exclude: ["tests/component/**", "tests/integration/**", "**/node_modules/**"],
  },
  server: {
    port: 3000,
  },
});
