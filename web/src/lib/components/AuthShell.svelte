<script lang="ts">
	import type { Snippet } from "svelte";
	import HelpButton from "./HelpButton.svelte";

	/**
	 * Cadre des pages d'entrée et d'accès extérieur (connexion, code, bienvenue, rejoindre, pages à jeton) : un `h1`, une aide « ? » facultative
	 * (le texte long y est rangé, 40 mots au plus), puis le contenu dans une colonne étroite. Pas de fil d'Ariane ni de bouton retour : ces pages
	 * ont une seule sortie, leur bouton principal.
	 */
	let {
		title,
		help,
		children,
		wide = false,
	}: { title: string; help?: { id: string; subject: string; text: string }; children: Snippet; wide?: boolean } = $props();
</script>

<div class="shell" class:wide>
	<div class="head">
		<h1>{title}</h1>
		{#if help}<HelpButton id={help.id} subject={help.subject} text={help.text} />{/if}
	</div>
	{@render children()}
</div>

<style>
	.shell {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		max-width: 26rem;
	}

	.shell.wide {
		max-width: 34rem;
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 var(--space-2);
	}

	.head :global(p.text),
	.head :global(details.fallback) {
		flex: 1 1 100%;
	}

	h1 {
		margin: 0;
		font-size: var(--text-title);
		line-height: var(--leading-title);
		overflow-wrap: break-word;
		min-width: 0;
	}
</style>
