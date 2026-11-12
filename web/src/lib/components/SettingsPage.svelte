<script lang="ts">
	import type { Snippet } from "svelte";
	import HelpButton from "./HelpButton.svelte";
	import PageHead from "./PageHead.svelte";

	/**
	 * Cadre d'une sous-page de « Mon compte » : bouton retour vers l'index, `h1`, aide « ? » (le texte long y est rangé, 40 mots au plus),
	 * puis le contenu. Remplace l'ancienne rangée d'onglets des paramètres : l'index `/parametres` joue ce rôle.
	 */
	let {
		title,
		help,
		children,
		backHref = "/parametres",
		backLabel = "Retour à Mon compte",
	}: {
		title: string;
		help?: { id: string; subject: string; text: string };
		children: Snippet;
		backHref?: string;
		backLabel?: string;
	} = $props();
</script>

<div class="page">
	<PageHead {backHref} {backLabel} {title} />
	{#if help}
		<div class="help"><HelpButton id={help.id} subject={help.subject} text={help.text} /></div>
	{/if}
	{@render children()}
</div>

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		max-width: 36rem;
	}

	.page :global(header.head) {
		margin-bottom: 0;
	}

	.help {
		margin-top: calc(var(--space-2) * -1);
	}
</style>
