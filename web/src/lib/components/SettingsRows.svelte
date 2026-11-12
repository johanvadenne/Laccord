<script lang="ts">
	import type { Snippet } from "svelte";

	/**
	 * Bloc de sections des paramètres : une liste de lignes (`<details>` ou liens) dans un cadre commun, bordure arrondie, sans ombre.
	 */
	let { label, children }: { label: string; children: Snippet } = $props();
</script>

<div class="rows" role="group" aria-label={label}>{@render children()}</div>

<style>
	.rows {
		display: flex;
		flex-direction: column;
		margin: 0 0 var(--space-4);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		overflow: hidden;
	}

	.rows > :global(*:last-child) {
		border-bottom: 0;
	}
</style>
