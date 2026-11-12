// Les tests de composants importent `$app/forms` (use:enhance), donc le client SvelteKit, qui lit
// `__SVELTEKIT_PAYLOAD__` à l'import. Selon l'ordre de transformation de Vitest (exécution parallèle), l'identifiant n'est
// parfois pas remplacé par Vite et le fichier de test échoue à l'import (ReferenceError intermittent, constaté sur
// accueilPage et annonces). Une valeur vide suffit : il n'y a aucune charge utile serveur à hydrater en test.
const globals = globalThis as unknown as { __SVELTEKIT_PAYLOAD__?: unknown };
globals.__SVELTEKIT_PAYLOAD__ ??= {};
