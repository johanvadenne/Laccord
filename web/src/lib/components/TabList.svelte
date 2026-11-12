<script lang="ts">
	import type { Row } from "$lib/tabList";
	import Icon from "./Icon.svelte";
	import StatusChip from "./StatusChip.svelte";

	/** Liste d'un onglet du groupe (annonces, événements, sondages) : lignes de 56 px au moins, titre de membre (`data-ugc`), ligne d'information, puces d'état (icône ET mot) ; tout le bloc est UN lien vers la fiche. 5 lignes au plus avant « Voir les N autres ». Un en-tête de mois est un vrai titre `h3`. */
	let {
		rows,
		hidden = 0,
		allHref = null,
		allLabel = null,
	}: { rows: Row[]; hidden?: number; allHref?: string | null; allLabel?: string | null } = $props();
</script>

<div class="rows">
	{#each rows as row, index (row.id)}
		{#if row.heading && (index === 0 || rows[index - 1]?.heading !== row.heading)}
			<h3 class="month">{row.heading}</h3>
		{/if}
		<a class="row" class:highlight={row.highlight} href={row.href} data-row-id={row.id}>
			<span class="main">
				<span class="title" data-ugc>{row.title}</span>
				<span class="meta">{row.meta}{#if row.metaUgc}{" · "}<span data-ugc>{row.metaUgc}</span>{/if}</span>
				{#if row.chips && row.chips.length > 0}
					<span class="chips-line">
						{#each row.chips as chip (chip.label)}<StatusChip label={chip.label} icon={chip.icon ?? "info"} tone={chip.tone ?? "neutral"} />{/each}
					</span>
				{/if}
			</span>
			<span class="chev" aria-hidden="true"><Icon name="chevron-down" size={18} /></span>
		</a>
	{/each}
</div>
{#if hidden > 0 && allHref}
	<p class="all"><a class="standalone-link" href={allHref} data-sveltekit-noscroll>{allLabel ?? `Voir les ${hidden} autres`}</a></p>
{/if}

<style>
	.rows {
		display: flex;
		flex-direction: column;
		margin: 0 0 var(--space-3);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		overflow: hidden;
		background: var(--color-surface);
	}

	.month {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		font-size: var(--text-small);
		font-weight: 700;
		color: var(--color-ink-soft);
		background: var(--color-sunken);
	}

	.row {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 56px;
		padding: var(--space-2) var(--space-3);
		color: var(--color-ink);
		text-decoration: none;
	}

	.row + .row,
	.month + .row {
		border-top: 1px solid var(--color-border);
	}

	.row:hover {
		background: var(--color-sunken);
	}

	.row:focus-visible {
		outline-offset: -3px;
	}

	.row.highlight {
		background: var(--color-tint);
	}

	.main {
		flex: 1 1 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
	}

	.title {
		font-weight: 600;
		overflow-wrap: break-word;
	}

	.meta {
		color: var(--color-ink-soft);
		font-size: var(--text-small);
		overflow-wrap: break-word;
	}

	.chips-line {
		min-width: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1);
	}

	.chev {
		display: inline-flex;
		flex: 0 0 auto;
		color: var(--color-ink-soft);
		transform: rotate(-90deg);
	}

	@media (max-width: 24rem) {
		.row {
			padding: var(--space-2);
			gap: var(--space-1);
		}
		.chev {
			display: none;
		}
	}

	.all {
		margin: 0 0 var(--space-3);
	}

</style>
