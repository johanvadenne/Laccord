<script lang="ts">
	import LevelBadge from "$lib/components/LevelBadge.svelte";
	import { formatDateTime } from "$lib/announcements";
	import { CATEGORY_LABELS, formatEventWhen, STATUS_LABELS } from "$lib/events";
	import type { PageData } from "./$types";

	let { data }: { data: PageData } = $props();

	const lien = $derived(data.lien);
	const isEvent = $derived(lien.type === "EVENEMENT");
	const statusSentence = $derived(
		lien.statut === "ANNULE" ? "Cet événement est annulé." : lien.statut === "TERMINE" ? "Cet événement est terminé." : lien.statut === "EN_COURS" ? "Cet événement a commencé." : null,
	);
</script>

<svelte:head>
	<title>{lien.titre} — {lien.groupe} — Laccord</title>
	<meta name="robots" content="noindex, nofollow" />
	<meta name="referrer" content="same-origin" />
</svelte:head>

<article class="public-item" data-kind={lien.type}>
	<p class="origin">Information partagée par le groupe « {lien.groupe} »</p>

	{#if lien.type === "ANNONCE" && lien.niveau}
		<p class="badges"><LevelBadge level={lien.niveau} /></p>
	{:else if isEvent}
		<p class="badges">
			{#if lien.categorie}<span class="tag">{CATEGORY_LABELS[lien.categorie]}</span>{/if}
			{#if lien.statut}<span class="tag status" data-status={lien.statut}>{STATUS_LABELS[lien.statut]}</span>{/if}
		</p>
	{/if}

	<h1>{lien.titre}</h1>

	{#if isEvent && lien.debut}
		<dl class="facts">
			<div>
				<dt>Quand</dt>
				<dd>{formatEventWhen(lien.debut, lien.fin)}</dd>
			</div>
			{#if lien.lieu}
				<div>
					<dt>Où</dt>
					<dd>{lien.lieu}</dd>
				</div>
			{/if}
		</dl>
		{#if statusSentence}<p class="notice" data-status-sentence>{statusSentence}</p>{/if}
	{:else if lien.publieLe}
		<p class="meta">Publiée le {formatDateTime(lien.publieLe)}</p>
	{/if}

	{#if lien.texte}
		<p class="text">{lien.texte}</p>
	{/if}

	<p class="readonly">Cette page est en lecture seule : on ne peut ni y répondre, ni s'y inscrire, ni y voter.</p>

	<section class="join" aria-labelledby="h-join">
		<h2 id="h-join">Rejoindre le groupe</h2>
		<p>Pour participer, demandez à rejoindre le groupe « {lien.groupe} » dans l'application. Un administrateur validera votre demande.</p>
		<p><a class="button join-link" href={data.joinHref}>Rejoindre le groupe dans l'application</a></p>
	</section>
</article>

<style>
	.public-item {
		max-width: 40rem;
		margin: 0 auto;
		overflow-wrap: break-word;
	}

	.origin {
		margin: 0 0 0.5rem;
		color: var(--color-ink-soft);
		font-size: 0.95rem;
	}

	.badges {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin: 0 0 0.4rem;
	}

	.tag {
		display: inline-flex;
		align-items: center;
		border: 1.5px solid var(--color-ink-soft);
		border-radius: 6px;
		padding: 0.1rem 0.5rem;
		font-size: 0.85rem;
		font-weight: 700;
		color: var(--color-ink);
		background: var(--color-surface);
	}

	.tag.status[data-status="ANNULE"] {
		border-color: var(--color-error);
		color: var(--color-error);
		background: var(--color-error-bg);
	}

	h1 {
		margin: 0.25rem 0 0.75rem;
		font-size: 1.6rem;
	}

	.facts {
		margin: 0 0 0.75rem;
		display: grid;
		gap: 0.4rem;
	}

	.facts div {
		display: grid;
		grid-template-columns: 5rem minmax(0, 1fr);
		gap: 0.5rem;
	}

	dt {
		font-weight: 700;
	}

	dd {
		margin: 0;
		min-width: 0;
	}

	.meta {
		margin: 0 0 0.75rem;
		color: var(--color-ink-soft);
	}

	.notice {
		margin: 0 0 0.75rem;
		padding: 0.6rem 0.9rem;
		border: 1px solid var(--color-warning-border);
		background: var(--color-warning-bg);
		border-radius: 8px;
		font-weight: 600;
	}

	.text {
		white-space: pre-line;
		margin: 0 0 1rem;
		line-height: 1.6;
	}

	.readonly {
		color: var(--color-ink-soft);
		font-size: 0.95rem;
		border-top: 1px solid var(--color-border);
		padding-top: 0.75rem;
	}

	.join {
		margin-top: 1rem;
		padding: 0.75rem 1rem 1rem;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		background: var(--color-surface);
	}

	.join h2 {
		margin: 0 0 0.4rem;
		font-size: 1.15rem;
	}

	.join-link {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 48px;
		padding: 0.4rem 1.1rem;
		border: 2px solid var(--color-accent-dark);
		border-radius: 10px;
		background: var(--color-accent-dark);
		color: var(--color-accent-contrast);
		font-weight: 700;
		text-decoration: none;
	}

	.join-link:hover {
		background: var(--color-accent);
	}
</style>
