<script lang="ts">
	import Icon from "./Icon.svelte";

	/**
	 * Liste de lignes d'un onglet du sujet (questions, problèmes, choix) : 5 lignes au plus avant « Voir les N autres », ligne de 56 px au moins =
	 * titre (contenu de membre), statut en un mot ou deux, compteur s'il existe, chevron ; tout le bloc est un seul lien vers la page de détail.
	 */
	type Row = { id: string; title: string; status: string; meta: string | null; href: string };
	let {
		rows,
		total,
		allHref,
		empty,
		addHref = null,
		addLabel = "Ajouter",
	}: { rows: Row[]; total: number; allHref: string | null; empty: string; addHref?: string | null; addLabel?: string } = $props();
	const hidden = $derived(Math.max(0, total - rows.length));
</script>

{#if total === 0}
	<div class="empty">
		<p>{empty}</p>
		{#if addHref}<a class="btn" href={addHref} data-contrib>{addLabel}</a>{/if}
	</div>
{:else}
	<ul class="list">
		{#each rows as row (row.id)}
			<li>
				<a class="row" href={row.href}>
					<span class="main">
						<span class="title" data-ugc>{row.title}</span>
						<span class="meta">{row.status}{row.meta ? ` · ${row.meta}` : ""}</span>
					</span>
					<span class="chev" aria-hidden="true"><Icon name="chevron-down" size={18} /></span>
				</a>
			</li>
		{/each}
	</ul>
	{#if hidden > 0 && allHref}
		<p class="all"><a class="standalone-link" href={allHref}>Voir les {hidden} autres</a></p>
	{/if}
{/if}

<style>
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		overflow: hidden;
		background: var(--color-surface);
	}

	li + li {
		border-top: 1px solid var(--color-border);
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

	.row:hover {
		background: var(--color-sunken);
	}

	.row:focus-visible {
		outline-offset: -3px;
	}

	.main {
		flex: 1 1 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
	}

	.title {
		font-weight: 600;
		overflow-wrap: break-word;
	}

	.meta {
		color: var(--color-ink-soft);
		font-size: var(--text-small);
	}

	.chev {
		display: inline-flex;
		flex: 0 0 auto;
		color: var(--color-ink-soft);
		transform: rotate(-90deg);
	}

	.all {
		margin: var(--space-2) 0 0;
	}

	.empty {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-3);
		padding: var(--space-3) 0;
	}

	.empty p {
		margin: 0;
		color: var(--color-ink-soft);
	}
</style>
