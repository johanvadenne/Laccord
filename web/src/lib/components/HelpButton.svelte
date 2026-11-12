<script lang="ts">
	import { onMount } from "svelte";

	/**
	 * Aide « ? » (design-system.md §3, architecture.md §4) : bouton rond de 44 px, `aria-expanded` / `aria-controls`, déplie un paragraphe
	 * de 40 mots au plus, jamais ouvert par défaut. Le texte reste dans la page (masqué) et relié au bouton par `aria-describedby` :
	 * un lecteur d'écran peut le lire sans l'ouvrir. Nom complet : « Aide : {sujet} ».
	 * Sans JavaScript (rendu serveur), le même contenu est un `<details>` natif ; après l'hydratation le bouton prend le relais.
	 */
	let { id, subject, text, open = $bindable(false) }: { id: string; subject: string; text: string; open?: boolean } = $props();

	let hydrated = $state(false);
	onMount(() => {
		hydrated = true;
	});
	const name = $derived(`Aide : ${subject}`);
</script>

{#if hydrated}
	<span class="help">
		<button type="button" class="round" aria-expanded={open} aria-controls="{id}-text" aria-describedby="{id}-text" aria-label={name} onclick={() => (open = !open)}>
			<span class="q" aria-hidden="true">?</span>
		</button>
	</span>
	<p id="{id}-text" class="text" hidden={!open}>{text}</p>
{:else}
	<details class="help fallback">
		<summary aria-label={name}><span class="round"><span class="q" aria-hidden="true">?</span></span></summary>
		<p class="text" id="{id}-text">{text}</p>
	</details>
{/if}

<style>
	.help {
		display: inline-flex;
		vertical-align: middle;
	}

	.round {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		border: 0;
		border-radius: var(--radius-pill);
		background: transparent;
		color: var(--color-accent-dark);
		font: inherit;
		font-weight: 700;
		cursor: pointer;
	}

	.q {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.75rem;
		height: 1.75rem;
		border: 2px solid var(--color-accent);
		border-radius: var(--radius-pill);
		font-size: var(--text-small);
	}

	.round:hover .q,
	button[aria-expanded="true"] .q {
		background: var(--color-tint);
	}

	.text {
		margin: var(--space-2) 0 0;
		background: var(--color-tint);
		color: var(--color-ink);
		border-radius: var(--radius-button);
		padding: var(--space-3) var(--space-4);
		font-size: var(--text-small);
	}

	.text[hidden] {
		display: none;
	}

	.fallback {
		display: block;
	}

	.fallback summary {
		list-style: none;
		display: inline-flex;
		cursor: pointer;
	}

	.fallback summary::-webkit-details-marker {
		display: none;
	}
</style>
