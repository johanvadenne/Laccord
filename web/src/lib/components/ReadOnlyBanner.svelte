<script lang="ts">
	import { formatLongDate } from "$lib/dates";
	import Icon from "./Icon.svelte";

	/** Bandeau « projet clos » (fiche page projet, section 9) : lecture seule, jamais un message d'erreur. */
	let { closedAt, projectHref }: { closedAt: string; projectHref?: string } = $props();
</script>

<aside class="banner" aria-label="Projet clos">
	<span class="icon" aria-hidden="true"><Icon name="lock" size={20} /></span>
	<p>
		Ce projet est clos le <strong>{formatLongDate(closedAt)}</strong>. Il est consultable en lecture seule.
		{#if projectHref}<a href={projectHref}>Voir le projet</a>{/if}
	</p>
</aside>

<style>
	.banner {
		display: flex;
		gap: 0.75rem;
		align-items: flex-start;
		background: var(--color-info-bg);
		border: 1px solid var(--color-muted-border);
		border-radius: var(--radius-card);
		padding: 0.75rem 1rem;
		margin: 0 0 1.25rem;
		color: var(--color-ink-soft);
	}

	.icon {
		margin-top: 0.15rem;
		flex-shrink: 0;
	}

	p {
		margin: 0;
	}
</style>
