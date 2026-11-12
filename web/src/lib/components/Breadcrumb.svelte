<script lang="ts">
	import type { Crumb } from "$lib/breadcrumb";

	/**
	 * Fil d'Ariane sur UNE ligne, deux éléments au plus : le parent direct puis la page courante (architecture.md §2.2). Un élément trop long
	 * est tronqué avec « … » (jamais de débordement horizontal) ; le texte complet reste dans l'attribut `title` et dans l'arbre d'accessibilité.
	 * Reste un `nav` nommé ; la page courante porte `aria-current="page"` et n'est pas un lien.
	 */
	let { items }: { items: Crumb[] } = $props();

	const shown = $derived(items.slice(-2));
</script>

{#if shown.length > 0}
	<nav class="breadcrumb" aria-label="Fil d'Ariane">
		<ol>
			{#each shown as item, index (index)}
				<li class:current={index === shown.length - 1}>
					{#if index === shown.length - 1 || !item.href}
						<span aria-current="page" title={item.label}>{item.label}</span>
					{:else}
						<a href={item.href} title={item.label}>{item.label}</a><span class="sep" aria-hidden="true">›</span>
					{/if}
				</li>
			{/each}
		</ol>
	</nav>
{/if}

<style>
	.breadcrumb {
		margin: 0 0 var(--space-2);
		font-size: var(--text-small);
	}

	ol {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: nowrap;
		align-items: center;
		min-width: 0;
	}

	li {
		display: inline-flex;
		align-items: center;
		min-width: 0;
	}

	li:not(.current) {
		flex: 0 1 auto;
		max-width: 50%;
	}

	li.current {
		flex: 1 1 0;
	}

	.sep {
		margin: 0 0.35rem;
		color: var(--color-ink-soft);
		flex: none;
	}

	a {
		display: block;
		line-height: 44px;
		min-height: 44px;
		padding: 0 0.15rem;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	[aria-current="page"] {
		display: block;
		font-weight: 700;
		color: var(--color-ink);
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
