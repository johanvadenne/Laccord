<script lang="ts">
	/**
	 * Filtre en chips (design-system.md §3) : des LIENS (vraies adresses, repli sans JavaScript). Le choix courant n'est pas une action :
	 * texte à `aria-current="true"`, jamais la couleur seule (gras + fond + bordure). Le focus reste sur le lien cliqué après le changement
	 * (`data-sveltekit-keepfocus`), sans remonter en haut de la page (`data-sveltekit-noscroll`).
	 */
	type Item = { key: string; label: string; href: string; current: boolean; name?: string };
	let { label, items }: { label: string; items: Item[] } = $props();
</script>

<nav class="chips" aria-label={label}>
	{#each items as item (item.key)}
		{#if item.current}
			<span class="chip" aria-current="true">{item.label}</span>
		{:else}
			<a class="chip" href={item.href} aria-label={item.name} data-sveltekit-noscroll data-sveltekit-keepfocus>{item.label}</a>
		{/if}
	{/each}
</nav>

<style>
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-bottom: var(--space-3);
	}

	.chip {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		padding: 0 var(--space-3);
		border: 2px solid var(--color-muted-border);
		border-radius: var(--radius-pill);
		color: var(--color-ink);
		font-weight: 600;
		text-decoration: none;
		overflow-wrap: break-word;
	}

	.chip[aria-current="true"] {
		background: var(--color-tint);
		border-color: var(--color-accent);
		color: var(--color-accent-dark);
		font-weight: 800;
	}
</style>
