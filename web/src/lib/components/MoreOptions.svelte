<script lang="ts">
	import type { Snippet } from "svelte";

	/**
	 * « Plus d'options » (design-system.md §3) : repli natif `<details>` (fonctionne sans JavaScript, état annoncé par le navigateur).
	 * La valeur par défaut est écrite à côté du libellé (« Plus d'options · Type : village »), pour que la personne sache ce qui s'applique
	 * sans ouvrir. Cible de 44 px au moins.
	 */
	let { summary, open = $bindable(false), children }: { summary: string; open?: boolean; children: Snippet } = $props();
</script>

<details class="more" bind:open>
	<summary>Plus d'options<span class="dflt">{" · "}{summary}</span></summary>
	<div class="more-body">{@render children()}</div>
</details>

<style>
	.dflt {
		font-weight: 400;
		color: var(--color-ink-soft);
	}

	.more-body {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
</style>
