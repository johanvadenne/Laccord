<script lang="ts">
	import type { EventResponseDto } from "@laccord/api/contract";
	import { CATEGORY_LABELS, formatEventWhen, myResponseText, placesText, STATUS_LABELS } from "$lib/events";

	// Une ligne d'événement (agenda, page projet, propositions). Date, heure et lieu sont du TEXTE ; le statut (Annulé,
	// Complet, Liste d'attente, En attente de validation, Refusé) est dit par un mot, jamais par la couleur seule.
	let { evenement, href, showProject = true, reference }: { evenement: EventResponseDto; href: string; showProject?: boolean; reference?: Date } = $props();

	const places = $derived(placesText(evenement));
	const mine = $derived(myResponseText(evenement.maReponse));
	const cancelled = $derived(evenement.statutAffiche === "ANNULE");
	const stateTag = $derived(
		evenement.statutAffiche === "ANNULE" || evenement.statutAffiche === "EN_ATTENTE_VALIDATION" || evenement.statutAffiche === "REFUSE" || evenement.statutAffiche === "EN_COURS"
			? STATUS_LABELS[evenement.statutAffiche]
			: null,
	);
</script>

<a class="item" {href} data-status={evenement.statutAffiche} class:cancelled>
	<span class="line">
		<span class="title">{evenement.titre}</span>
		{#if stateTag}<span class="tag status">{stateTag}</span>{/if}
		{#if evenement.complet && !cancelled && evenement.statutAffiche !== "TERMINE"}<span class="tag status">Complet</span>{/if}
		{#if evenement.maReponse?.reponse === "EN_ATTENTE"}<span class="tag status">Liste d'attente</span>{/if}
	</span>
	<span class="meta">
		<time datetime={evenement.startsAt}>{formatEventWhen(evenement.startsAt, evenement.endsAt, reference)}</time>
		{#if evenement.lieu} · {evenement.lieu}{/if}
	</span>
	<span class="meta">
		{CATEGORY_LABELS[evenement.categorie]}{#if showProject && evenement.projectName} · Projet : {evenement.projectName}{/if}{#if places && !cancelled} · {places}{/if}{#if mine && !cancelled} · {mine}{/if}
	</span>
</a>

<style>
	.item {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		min-height: 44px;
		padding: 0.6rem 0.75rem;
		color: inherit;
		text-decoration: none;
		border-radius: var(--radius-button);
		overflow-wrap: break-word;
	}

	.item:hover .title {
		text-decoration: underline;
	}

	.item.cancelled .title {
		text-decoration: line-through;
	}

	.line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
	}

	.title {
		font-weight: 700;
		min-width: 0;
	}

	.tag {
		display: inline-flex;
		align-items: center;
		font-size: 0.85rem;
		font-weight: 700;
		border: 2px solid var(--color-ink);
		border-radius: var(--radius-button);
		padding: 0 0.4rem;
		background: var(--color-surface);
		color: var(--color-ink);
	}

	.meta {
		color: var(--color-ink-soft);
		font-size: 0.95rem;
	}
</style>
