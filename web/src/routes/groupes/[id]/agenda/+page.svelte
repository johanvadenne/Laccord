<script lang="ts">
	import CalendarGrid from "$lib/components/CalendarGrid.svelte";
	import EventItem from "$lib/components/EventItem.svelte";
	import Icon from "$lib/components/Icon.svelte";
	import { CATEGORY_LABELS, CATEGORY_ORDER, monthLabel } from "$lib/events";
	import type { PageData } from "./$types";

	let { data }: { data: PageData } = $props();

	const base = $derived(`/groupes/${data.group.id}/agenda`);
	const reference = $derived(new Date(data.now));

	/** Adresse de l'agenda avec les filtres courants, et les paramètres donnés en plus. */
	function href(extra: Record<string, string | undefined> = {}): string {
		const params = new URLSearchParams();
		const merged: Record<string, string | undefined> = {
			vue: data.vue === "calendrier" ? "calendrier" : undefined,
			mois: data.vue === "calendrier" ? data.mois : undefined,
			projet: data.projectId || undefined,
			categorie: data.categorie || undefined,
			...extra,
		};
		for (const [k, v] of Object.entries(merged)) if (v) params.set(k, v);
		const q = params.toString();
		return q ? `${base}?${q}` : base;
	}

	const eventHref = (id: string) => `/groupes/${data.group.id}/evenements/${id}`;
	const nextOffset = $derived(data.offset + data.limit);
	const hasMore = $derived(data.vue === "liste" && nextOffset < data.total);
	// Le panneau ne montre que les propositions EN ATTENTE (les refusées restent dans l'historique de l'événement).
	const pending = $derived(data.propositions.filter((e) => e.statut === "PROPOSE"));
	const hasFilters = $derived(data.projectId !== "" || data.categorie !== "");
</script>

<svelte:head>
	<title>Agenda — {data.group.name} — Laccord</title>
</svelte:head>

<header class="head">
	<h1>Agenda</h1>
	<a class="button" href="/groupes/{data.group.id}/evenements/nouveau{data.projectId ? `?projet=${encodeURIComponent(data.projectId)}` : ''}">
		<Icon name="plus" size={18} /> {data.createLabel}
	</a>
</header>

{#if data.withdrawn}
	<p class="notice" role="status">Votre proposition est retirée.</p>
{/if}

{#if pending.length > 0}
	<section class="propositions" aria-labelledby="h-propositions">
		<h2 id="h-propositions">
			{data.isAdminOrModo ? "Propositions à traiter" : "Vos propositions"} ({pending.length})
		</h2>
		<ul class="events">
			{#each pending as e (e.id)}
				<li><EventItem evenement={e} href={eventHref(e.id)} {reference} /></li>
			{/each}
		</ul>
	</section>
{/if}

<nav class="views" aria-label="Affichage de l'agenda">
	<a class="view" href={href({ vue: undefined, mois: undefined })} aria-current={data.vue === "liste" ? "page" : undefined}>Liste</a>
	<a class="view" href={href({ vue: "calendrier", mois: data.mois })} aria-current={data.vue === "calendrier" ? "page" : undefined}>Calendrier du mois</a>
</nav>

<form method="get" action={base} class="filters" aria-label="Filtrer l'agenda">
	{#if data.vue === "calendrier"}
		<input type="hidden" name="vue" value="calendrier" />
		<input type="hidden" name="mois" value={data.mois} />
	{/if}
	<div class="field">
		<label for="f-projet">Projet</label>
		<select id="f-projet" name="projet" value={data.projectId}>
			<option value="">Tous les projets</option>
			{#each data.projects as p (p.id)}
				<option value={p.id}>{p.name}{p.closed ? " (clos)" : ""}</option>
			{/each}
		</select>
	</div>
	<div class="field">
		<label for="f-categorie">Catégorie</label>
		<select id="f-categorie" name="categorie" value={data.categorie}>
			<option value="">Toutes les catégories</option>
			{#each CATEGORY_ORDER as c (c)}
				<option value={c}>{CATEGORY_LABELS[c]}</option>
			{/each}
		</select>
	</div>
	<button type="submit" class="secondary">Filtrer</button>
	{#if hasFilters}<a class="reset" href={href({ projet: undefined, categorie: undefined })}>Effacer les filtres</a>{/if}
</form>

{#if data.vue === "calendrier"}
	<section aria-labelledby="h-cal">
		<h2 id="h-cal" class="sr-only">Calendrier de {monthLabel(data.mois)}</h2>
		<!-- Le lien cliqué reste dans la page (seuls ses paramètres changent) : il garde le focus après la navigation. -->
		<p class="sr-only" role="status">{monthLabel(data.mois)}</p>
		<nav class="month-nav" aria-label="Changer de mois" data-sveltekit-keepfocus>
			<a class="view" href={href({ vue: "calendrier", mois: data.moisPrecedent })} rel="prev">
				<Icon name="arrow-left" size={18} /> <span>Mois précédent <span class="sr-only">({monthLabel(data.moisPrecedent)})</span></span>
			</a>
			{#if !data.isCurrentMonth}<a class="view" href={href({ vue: "calendrier", mois: undefined })}>Ce mois-ci</a>{/if}
			<a class="view" href={href({ vue: "calendrier", mois: data.moisSuivant })} rel="next">
				<span>Mois suivant <span class="sr-only">({monthLabel(data.moisSuivant)})</span></span> <span class="flip"><Icon name="arrow-left" size={18} /></span>
			</a>
		</nav>
		<CalendarGrid monthKey={data.mois} evenements={data.items} hrefFor={(e) => eventHref(e.id)} today={data.today} />
		{#if data.total > data.items.length}
			<p class="hint">Ce mois compte {data.total} événements ; les {data.items.length} premiers sont affichés.</p>
		{/if}

		<h2 class="list-title">Événements de {monthLabel(data.mois)} (liste)</h2>
		{#if data.items.length === 0}
			<p class="empty">Aucun événement ce mois-ci{hasFilters ? " avec ces filtres" : ""}.</p>
		{:else}
			<ul class="events">
				{#each data.items as e (e.id)}
					<li><EventItem evenement={e} href={eventHref(e.id)} {reference} /></li>
				{/each}
			</ul>
		{/if}
	</section>
{:else}
	<section aria-labelledby="h-liste">
		<h2 id="h-liste">{data.showPast ? "Événements passés" : "À venir"}</h2>
		{#if data.items.length === 0}
			<div class="empty-state">
				<p class="empty-title">{data.showPast ? "Aucun événement passé" : "Rien de prévu pour l'instant"}{hasFilters ? " avec ces filtres" : ""}.</p>
				{#if !data.showPast}
					<p>
						{data.isAdminOrModo
							? "Un repas, une réunion, une journée de travaux : créez le premier événement du groupe."
							: "Une idée de rencontre ? Proposez un événement : un administrateur ou un modérateur le validera."}
					</p>
				{/if}
			</div>
		{:else}
			{#each data.months as month (month.key)}
				<section class="month" aria-labelledby="m-{month.key}">
					<h3 id="m-{month.key}">{month.label}</h3>
					<ul class="events">
						{#each month.items as e (e.id)}
							<li><EventItem evenement={e} href={eventHref(e.id)} {reference} /></li>
						{/each}
					</ul>
				</section>
			{/each}
		{/if}
		<p class="paging">
			{#if data.offset > 0}
				<a class="view" href={href({ passes: data.showPast ? "1" : undefined, debut: String(Math.max(0, data.offset - data.limit)) })}>Page précédente</a>
			{/if}
			{#if hasMore}
				<a class="view" href={href({ passes: data.showPast ? "1" : undefined, debut: String(nextOffset) })}>Voir la suite ({data.total - nextOffset} de plus)</a>
			{/if}
		</p>
		<p>
			{#if data.showPast}
				<a class="standalone-link" href={href({ passes: undefined })}>Revenir aux événements à venir</a>
			{:else}
				<a class="standalone-link" href={href({ passes: "1" })}>Voir les événements passés</a>
			{/if}
		</p>
	</section>
{/if}

<p><a class="standalone-link" href="/groupes/{data.group.id}">Revenir au groupe</a></p>

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.head h1 {
		margin: 0.5rem 0;
	}

	.button,
	button {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		min-height: 44px;
		padding: 0.4rem 1rem;
		border: 2px solid var(--color-accent);
		border-radius: 10px;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		font-weight: 600;
		text-decoration: none;
		cursor: pointer;
	}

	button.secondary {
		background: transparent;
		color: var(--color-accent-dark);
	}

	.views,
	.month-nav {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin: 0.75rem 0;
	}

	.view {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		min-height: 44px;
		padding: 0 0.9rem;
		border: 2px solid var(--color-accent);
		border-radius: 10px;
		color: var(--color-accent-dark);
		font-weight: 600;
		text-decoration: none;
		background: var(--color-surface);
	}

	.view[aria-current="page"] {
		background: var(--color-accent);
		color: var(--color-accent-contrast);
	}

	.flip {
		display: inline-flex;
		transform: scaleX(-1);
	}

	.filters {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 0.75rem;
		margin: 0.5rem 0 1rem;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		min-width: 0;
	}

	.field label {
		font-weight: 600;
	}

	select {
		min-height: 44px;
		padding: 0.4rem 0.6rem;
		border: 1px solid var(--color-muted-border);
		border-radius: 8px;
		font-size: 1rem;
		background: var(--color-surface);
		max-width: 100%;
	}

	.reset {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
	}

	.events {
		list-style: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		background: var(--color-surface);
	}

	.events li + li {
		border-top: 1px solid var(--color-border);
	}

	.month h3 {
		margin: 1.2rem 0 0.4rem;
		text-transform: capitalize;
		font-size: 1.1rem;
	}

	.propositions {
		margin: 1rem 0;
		border: 2px solid var(--color-warning-border);
		border-radius: var(--radius-card);
		padding: 0.5rem 0.75rem 0.75rem;
		background: var(--color-warning-bg);
	}

	.propositions h2 {
		font-size: 1.05rem;
		margin: 0.25rem 0 0.5rem;
	}

	.empty-state {
		border: 1px dashed var(--color-border);
		border-radius: var(--radius-card);
		padding: 1rem;
		background: var(--color-surface);
		max-width: 36em;
	}

	.empty-title {
		margin-top: 0;
		font-weight: 700;
	}

	.list-title {
		font-size: 1.1rem;
		margin-top: 1.5rem;
		text-transform: none;
	}

	.paging {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.hint,
	.empty {
		color: var(--color-ink-soft);
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		padding: 0;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
		border: 0;
	}
</style>
