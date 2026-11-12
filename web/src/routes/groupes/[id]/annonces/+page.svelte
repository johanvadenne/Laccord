<script lang="ts">
	import AnnouncementItem from "$lib/components/AnnouncementItem.svelte";
	import Icon from "$lib/components/Icon.svelte";
	import { LEVEL_ORDER, LEVELS } from "$lib/announcements";
	import type { PageData } from "./$types";

	let { data }: { data: PageData } = $props();

	// Après le retrait d'une annonce (redirection vers cette liste), le focus va sur le message de confirmation.
	let retiredStatus: HTMLElement | undefined = $state();
	$effect(() => {
		if (data.justRetired) retiredStatus?.focus({ preventScroll: true });
	});

	function href(over: Record<string, string | number | null>): string {
		const params = new URLSearchParams();
		const base: Record<string, string | number | null> = {
			onglet: data.onglet === "en-cours" ? null : data.onglet,
			q: data.q || null,
			projet: data.projectId || null,
			niveau: data.niveau || null,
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
	<title>Annonces — {data.group.name} — Laccord</title>
</svelte:head>

<header class="head">
	<h1>Annonces</h1>
	{#if data.canPublish}
		<a class="button" href="/groupes/{data.group.id}/annonces/nouvelle"><Icon name="plus" size={18} /> Publier une annonce</a>
	{/if}
</header>
<p class="lead">Groupe : <strong>{data.group.name}</strong></p>
<p class="status" role="status" tabindex="-1" bind:this={retiredStatus}>{data.justRetired ? "L'annonce est retirée : elle ne s'affiche plus pour les membres." : ""}</p>

<nav class="tabs" aria-label={data.canSeeRetired ? "Annonces en cours, archives ou retirées" : "Annonces en cours ou archives"}>
	<a href={href({ onglet: null, debut: null })} aria-current={data.onglet === "en-cours" ? "page" : undefined}>En cours</a>
	<a href={href({ onglet: "archives", debut: null })} aria-current={data.onglet === "archives" ? "page" : undefined}>Archives</a>
	{#if data.canSeeRetired}
		<a href={href({ onglet: "retirees", debut: null })} aria-current={data.onglet === "retirees" ? "page" : undefined}>Retirées</a>
	{/if}
</nav>

<form method="get" role="search" class="filters" aria-label="Filtrer et rechercher les annonces">
	{#if data.onglet !== "en-cours"}<input type="hidden" name="onglet" value={data.onglet} />{/if}
	<div class="field">
		<label for="q">Mot-clé</label>
		<input
			id="q"
			name="q"
			type="search"
			value={data.q}
			maxlength="100"
			autocomplete="off"
			aria-invalid={data.qError ? "true" : undefined}
			aria-describedby={data.qError ? "q-error" : undefined}
		/>
		{#if data.qError}<p id="q-error" class="field-error" role="alert">{data.qError}</p>{/if}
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
	<div class="field">
		<label for="niveau">Niveau</label>
		<select id="niveau" name="niveau">
			<option value="" selected={data.niveau === ""}>Tous les niveaux</option>
			{#each LEVEL_ORDER as level (level)}
				<option value={level} selected={data.niveau === level}>{LEVELS[level].label}</option>
			{/each}
		</select>
	</div>
	<button type="submit">Filtrer</button>
	{#if data.filtered}
		<a class="reset" href={data.onglet === "en-cours" ? "?" : `?onglet=${data.onglet}`}>Effacer les filtres</a>
	{/if}
</form>

{#if data.scheduled.length > 0}
	<section aria-labelledby="h-prog" class="block">
		<h2 id="h-prog">Programmées</h2>
		<p class="hint">Visibles seulement de leur auteur et des administrateurs jusqu'à l'heure de publication.</p>
		<ul class="list">
			{#each data.scheduled as annonce (annonce.id)}
				<li><AnnouncementItem {annonce} href="/groupes/{data.group.id}/annonces/{annonce.id}" /></li>
			{/each}
		</ul>
	</section>
{/if}

<section aria-labelledby="h-liste" class="block">
	<h2 id="h-liste">{data.onglet === "archives" ? "Archives" : data.onglet === "retirees" ? "Retirées" : "En cours"} ({data.total})</h2>
	{#if data.onglet === "retirees"}
		<p class="hint">Les annonces retirées ne s'affichent plus pour les membres. Seuls leur auteur et les administrateurs les retrouvent ici.</p>
	{/if}
	{#if data.items.length === 0}
		<div class="empty">
			{#if data.filtered}
				<p class="empty-title">Aucune annonce ne correspond à ces filtres.</p>
				<p>Essayez un autre mot-clé, ou effacez les filtres.</p>
			{:else if data.onglet === "retirees"}
				<p class="empty-title">Aucune annonce retirée.</p>
				<p>Quand une annonce est retirée, elle apparaît ici.</p>
			{:else if data.onglet === "archives"}
				<p class="empty-title">Aucune annonce archivée.</p>
				<p>Une annonce rejoint les archives quand sa date de fin est passée.</p>
			{:else}
				<p class="empty-title">Rien à signaler pour le moment.</p>
				<p>
					{#if data.canPublish}
						Publiez une annonce pour informer le groupe : coupure d'eau, réunion publique, changement de lieu…
					{:else}
						Les annonces du groupe apparaîtront ici dès qu'un administrateur en publiera une.
					{/if}
				</p>
			{/if}
		</div>
	{:else}
		<ul class="list">
			{#each data.items as annonce (annonce.id)}
				<li><AnnouncementItem {annonce} href="/groupes/{data.group.id}/annonces/{annonce.id}" showExcerpt /></li>
			{/each}
		</ul>
		<nav class="pager" aria-label="Pages d'annonces">
			<span>{from}–{to} sur {data.total}</span>
			{#if hasPrevious}<a class="pager-link" href={href({ debut: Math.max(0, data.offset - data.pageSize) })}>Plus récentes</a>{/if}
			{#if hasNext}<a class="pager-link" href={href({ debut: data.offset + data.pageSize })}>Plus anciennes</a>{/if}
		</nav>
	{/if}
</section>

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
	}

	.status {
		margin: 0.25rem 0;
		min-height: 1.5rem;
		font-weight: 600;
		color: var(--color-accent-dark);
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

	.field input,
	.field select {
		padding: 0.4rem 0.6rem;
		border: 1px solid var(--color-muted-border);
		border-radius: 10px;
		font-size: 1rem;
		background: var(--color-surface);
		min-width: 0;
	}

	.field-error {
		margin: 0;
		color: var(--color-error);
		font-weight: 600;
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

	.hint {
		color: var(--color-ink-soft);
		margin: 0 0 0.5rem;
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
		margin: 1rem 0 3rem;
	}

	.pager-link {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		padding: 0 0.9rem;
		border: 2px solid var(--color-accent);
		border-radius: 10px;
		font-weight: 600;
		text-decoration: none;
	}
</style>
