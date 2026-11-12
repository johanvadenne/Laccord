<script lang="ts">
	import type { Snippet } from "svelte";

	/**
	 * Carte (design-system.md §3) : fond blanc, « miel » pour ce qui attend une décision, vert clair pour une information positive.
	 * Rayon 16 px, bordure fine, ombre légère. Ne contient qu'un bouton principal.
	 */
	let {
		tone = "plain",
		as: tag = "div",
		children,
		...rest
	}: {
		tone?: "plain" | "honey" | "tint";
		as?: "div" | "article" | "section" | "li";
		children: Snippet;
		[key: string]: unknown;
	} = $props();
</script>

<svelte:element this={tag} class="card {tone}" {...rest}>
	{@render children()}
</svelte:element>

<style>
	.card {
		background: var(--color-surface);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		padding: var(--space-4);
		box-shadow: var(--shadow-card);
		color: var(--color-ink);
	}

	.honey {
		background: var(--color-warning-bg);
		border-color: var(--color-warning-border);
	}

	.tint {
		background: var(--color-tint);
		border-color: transparent;
	}
</style>
