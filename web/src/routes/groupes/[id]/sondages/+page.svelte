<script lang="ts">
	import Icon from "$lib/components/Icon.svelte";
	import PollItem from "$lib/components/PollItem.svelte";
	import type { PageData } from "./$types";

	let { data }: { data: PageData } = $props();
	const now = $derived(new Date(data.now));

	function href(over: Record<string, string | number | null>): string {
		const params = new URLSearchParams();
		const base: Record<string, string | number | null> = {
			onglet: data.onglet === "en-cours" ? null : data.onglet,
			format: data.format || null,
			projet: data.projectId || null,
			debut: null,
			...over,
		};
		for (const [key, value] of Object.entries(base)) {
			if (value !== null && value !== "" && value !== 0) params.set(key, String(value));
		}
		const qs = params.toString();
		return qs ? `?${qs}` : "?";
	}

	const from = $derived(data.total === 0 ? 0 : data.offset + 1);
	const to = $derived(Math.min(data.offset + data.items.length, data.total));
	const hasPrevious = $derived(data.offset > 0);
	const hasNext = $derived(data.offset + data.items.length < data.total);
</script>

<svelte:head>
	<title>Sondages — {data.group.name} — Laccord</title>
</svelte:head>

<header class="head">
	<h1>Sondages</h1>
	{#if data.canCreate}
		<a class="button" href="/groupes/{data.group.id}/sondages/nouveau"><Icon name="plus" size={18} /> Créer un sondage</a>
	{/if}
</header>
<p class="lead">Groupe : <strong>{data.group.name}</strong>. Un sondage est <strong>indicatif</strong> : il prend la température du groupe, il ne remplace pas un vote.</p>

<nav class="tabs" aria-label="Sondages en cours ou terminés">
	<a href={href({ onglet: null, debut: null })} aria-current={data.onglet === "en-cours" ? "page" : undefined}>En cours</a>
	<a href={href({ onglet: "termines", debut: null })} aria-current={data.onglet === "termines" ? "page" : undefined}>Terminés</a>
</nav>

<form method="get" role="search" class="filters" aria-label="Filtrer les sondages">
	{#if data.onglet !== "en-cours"}<input type="hidden" name="onglet" value={data.onglet} />{/if}
	<div class="field">
		<label for="format">Type</label>
		<select id="format" name="format">
			<option value="" selected={data.format === ""}>Tous les types</option>
			<option value="CHOIX" selected={data.format === "CHOIX"}>Questions à choix</option>
			<option value="DATES" selected={data.format === "DATES"}>Sondages de dates</option>
		</select>
	</div>
	<div class="field">
		<label for="projet">Projet</label>
		<select id="projet" name="projet">
			<option value="" selected={data.projectId === ""}>Tous (groupe et projets)</option>
			{#each data.projects as project (project.id)}
				<option value={project.id} selected={data.projectId === project.id}>{project.name}</option>
			{/each}
		</select>
	</div>
	<button type="submit">Filtrer</button>
	{#if data.filtered}
		<a class="reset" href={data.onglet === "en-cours" ? "?" : `?onglet=${data.onglet}`}>Effacer les filtres</a>
	{/if}
</form>

<section aria-labelledby="h-liste" class="block">
	<h2 id="h-liste">{data.onglet === "termines" ? "Terminés" : "En cours"} ({data.total})</h2>
	{#if data.items.length === 0}
		<div class="empty">
			{#if data.filtered}
				<p class="empty-title">Aucun sondage ne correspond à ces filtres.</p>
				<p>Essayez un autre type ou projet, ou effacez les filtres.</p>
			{:else if data.onglet === "termines"}
				<p class="empty-title">Aucun sondage terminé.</p>
				<p>Un sondage rejoint cette liste quand son échéance est atteinte ou qu'il est clôturé.</p>
			{:else}
				<p class="empty-title">Aucun sondage en cours.</p>
				<p>
					{#if data.canCreate}
						Créez un sondage pour prendre la température du groupe : quel thème pour la fête, quelle date pour la réunion…
					{:else}
						Les sondages du groupe apparaîtront ici dès qu'un administrateur ou un modérateur en publiera un.
					{/if}
				</p>
			{/if}
		</div>
	{:else}
		<ul class="list">
			{#each data.items as sondage (sondage.id)}
				<li><PollItem {sondage} {now} href="/groupes/{data.group.id}/sondages/{sondage.id}" /></li>
			{/each}
		</ul>
		<nav class="pager" aria-label="Pages de sondages">
			<span>{from}–{to} sur {data.total}</span>
			{#if hasPrevious}<a class="pager-link" href={href({ debut: Math.max(0, data.offset - data.pageSize) })}>Précédents</a>{/if}
			{#if hasNext}<a class="pager-link" href={href({ debut: data.offset + data.pageSize })}>Suivants</a>{/if}
		</nav>
	{/if}
</section>

<p class="back"><a class="standalone-link" href="/groupes/{data.group.id}">Retour au groupe</a></p>

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.head h1 {
		margin: 0;
	}

	.lead {
		color: var(--color-ink-soft);
		margin-top: 0.25rem;
		overflow-wrap: break-word;
	}

	.button {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		min-height: 48px;
		padding: 0.5rem 1.1rem;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		border-radius: var(--radius-button);
		text-decoration: none;
		font-weight: 600;
	}

	.button:hover {
		background: var(--color-accent-dark);
	}

	.tabs {
		display: flex;
		gap: 0.25rem;
		border-bottom: 2px solid var(--color-border);
		margin: 0.5rem 0 1rem;
	}

	.tabs a {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		padding: 0 1rem;
		text-decoration: none;
		color: var(--color-ink-soft);
		font-weight: 600;
		border-bottom: 4px solid transparent;
		margin-bottom: -2px;
	}

	.tabs a[aria-current="page"] {
		color: var(--color-accent-dark);
		border-bottom-color: var(--color-accent);
	}

	.filters {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 0.75rem;
		margin-bottom: 1.25rem;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		flex: 1 1 11rem;
		min-width: 0;
	}

	.field label {
		font-weight: 600;
	}

	.field select {
		padding: 0.4rem 0.6rem;
		border: 1px solid var(--color-muted-border);
		border-radius: 10px;
		font-size: 1rem;
		background: var(--color-surface);
		min-width: 0;
	}

	.filters button {
		padding: 0.4rem 1rem;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		border: 2px solid var(--color-accent);
		border-radius: 10px;
		font-weight: 600;
		cursor: pointer;
	}

	.reset {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
	}

	.block h2 {
		font-size: 1.1rem;
		margin: 1.25rem 0 0.5rem;
	}

	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		background: var(--color-surface);
	}

	.list li + li {
		border-top: 1px solid var(--color-border);
	}

	.empty {
		border: 1px dashed var(--color-border);
		border-radius: var(--radius-card);
		padding: 1.25rem;
		background: var(--color-surface);
	}

	.empty-title {
		margin-top: 0;
		font-weight: 700;
		font-size: 1.05rem;
	}

	.pager {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem;
		margin: 1rem 0 1.5rem;
	}

	.pager-link {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		padding: 0 0.9rem;
		border: 2px solid var(--color-accent);
		border-radius: 10px;
		text-decoration: none;
		font-weight: 600;
	}
</style>
