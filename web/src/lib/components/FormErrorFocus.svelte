<script lang="ts">
	import { tick } from "svelte";
	import { focusFirstError } from "$lib/dialogFocus";

	// Après une erreur de formulaire (soumission améliorée ou rechargement), le focus tombait sur <body> : un lecteur
	// d'écran ou un utilisateur au clavier repartait du début de la page. Ici, il est déplacé sur le message d'erreur
	// (role="alert", rendu focalisable par programmation avec tabindex="-1"), ou sur le premier champ fautif quand la page en désigne un. `form` est l'objet renvoyé par l'action :
	// un nouvel objet à chaque soumission, donc une nouvelle erreur identique à la précédente est aussi signalée.
	//
	// SvelteKit publie `page.form` (ce que lit ce composant) AVANT de transmettre `form` à la page elle-même (un tick
	// plus tard) : l'alerte n'existe donc pas encore au premier essai. On réessaie brièvement (au plus ~0,5 s) plutôt
	// que de renoncer, sans jamais voler le focus s'il n'y a finalement aucune alerte.
	const RETRY_DELAY_MS = 16;
	const MAX_ATTEMPTS = 30;

	let { form }: { form: unknown } = $props();

	$effect(() => {
		const current = form;
		const hasError =
			typeof current === "object" && current !== null && "error" in current && Boolean((current as { error?: unknown }).error);
		if (!hasError) return;
		let cancelled = false;
		let timer: ReturnType<typeof setTimeout> | undefined;

		function attempt(remaining: number) {
			if (cancelled) return;
			// Le premier champ fautif (aria-invalid) s'il y en a un, sinon l'alerte : le message reste relié au champ par aria-describedby.
			const main = document.querySelector("main");
			if (main && focusFirstError(main)) return;
			if (remaining > 0) timer = setTimeout(() => attempt(remaining - 1), RETRY_DELAY_MS);
		}

		void tick().then(() => attempt(MAX_ATTEMPTS));
		return () => {
			cancelled = true;
			if (timer !== undefined) clearTimeout(timer);
		};
	});
</script>
