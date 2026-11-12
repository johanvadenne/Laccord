import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vitest/config";

// Tests d'intégration du web : chacun démarre un vrai serveur Vite sur la racine web/. Le `svelte-kit sync` de l'un efface
// .svelte-kit/types pendant que l'autre le lit (ENOENT puis 500) : ces fichiers tournent donc l'un après l'autre, et après
// la suite principale (vite.config.ts les exclut). Sans cette séparation, la CI échouait environ une fois sur deux.
export default defineConfig({
  plugins: [sveltekit()],
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    fileParallelism: false,
  },
});
