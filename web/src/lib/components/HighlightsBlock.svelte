<script lang="ts">
	import type { AnnouncementResponse, EventResponseDto, PollResponseDto } from "@laccord/api/contract";
	import { nextEventLine, STATUS_LABELS } from "$lib/events";
	import { pollUneLine } from "$lib/polls";
	import AnnouncementItem from "./AnnouncementItem.svelte";
	import Icon from "./Icon.svelte";
	import VisuallyHidden from "./VisuallyHidden.svelte";

	// Bloc « À la une » (R-1010 à R-1012) : région nommée au-dessus des onglets, éléments dans une liste.
	// Les lignes n'apparaissent que si un élément existe ; sans aucune annonce, la liste et son titre disparaissent
	// mais les liens « Toutes les annonces » et « Agenda » restent toujours affichés (R-1012).
	// Tranche 10 : la ligne 📅 « prochain événement » (R-1010, R-1011) n'apparaît que s'il y en a un.
	// Tranche 11 : la ligne 📊 « sondage » (le sondage en cours non répondu, sinon le plus récent) idem ; la mention « Sondage indicatif »
	// est écrite en texte, l'icône est décorative.
	let {
		groupId,
		annonces,
		evenement = null,
		sondage = null,
	}: { groupId: string; annonces: AnnouncementResponse[]; evenement?: EventResponseDto | null; sondage?: PollResponseDto | null } = $props();
</script>

<section class="une" aria-labelledby="h-une-{groupId}" data-testid="a-la-une">
	{#if annonces.length > 0 || evenement || sondage}
		<h2 id="h-une-{groupId}" class="une-title">À la une</h2>
		<ul class="une-list">
			{#each annonces as annonce (annonce.id)}
				<li>
					<AnnouncementItem {annonce} href="/groupes/{groupId}/annonces/{annonce.id}" />
				</li>
			{/each}
			{#if evenement}
				<li>
					<a class="event-line" href="/groupes/{groupId}/evenements/{evenement.id}" data-testid="une-evenement">
						<span aria-hidden="true"><Icon name="calendar" size={18} /></span>
						<span class="event-text">
							<VisuallyHidden>Prochain événement :</VisuallyHidden>{" "}{nextEventLine(evenement)}
							{#if evenement.statutAffiche === "EN_COURS"}<span class="event-tag">{STATUS_LABELS.EN_COURS}</span>{/if}
							{#if evenement.complet}<span class="event-tag">Complet</span>{/if}
						</span>
					</a>
				</li>
			{/if}
			{#if sondage}
				<li>
					<a class="event-line" href="/groupes/{groupId}/sondages/{sondage.id}" data-testid="une-sondage">
						<span aria-hidden="true"><Icon name="chart" size={18} /></span>
						<span class="event-text">
							{pollUneLine(sondage)}
							{#if !sondage.aRepondu}<span class="event-tag">À répondre</span>{/if}
						</span>
					</a>
				</li>
			{/if}
		</ul>
	{:else}
		<h2 id="h-une-{groupId}" class="sr-only">À la une</h2>
	{/if}
	<nav class="une-links" aria-label="Annonces, agenda et sondages du groupe">
		<a class="une-link" href="/groupes/{groupId}/annonces">Toutes les annonces</a>
		<a class="une-link" href="/groupes/{groupId}/agenda">Agenda</a>
		<a class="une-link" href="/groupes/{groupId}/sondages">Sondages</a>
	</nav>
</section>

<style>
	.une {
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		background: var(--color-surface);
		padding: 0.5rem 0.5rem 0.6rem;
		margin: 0.5rem 0 1rem;
	}

	.une-title {
		margin: 0.25rem 0.75rem 0.25rem;
		font-size: 0.85rem;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--color-ink-soft);
	}

	.une-list {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.une-list li + li {
		border-top: 1px solid var(--color-border);
	}

	.event-line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		min-height: 44px;
		padding: 0.6rem 0.75rem;
		color: inherit;
		text-decoration: none;
		border-radius: 10px;
		overflow-wrap: break-word;
	}

	.event-line:hover .event-text {
		text-decoration: underline;
	}

	.event-text {
		font-weight: 700;
		flex: 1 1 8rem;
		min-width: 0;
	}

	.event-tag {
		display: inline-block;
		margin-left: 0.3rem;
		font-size: 0.85rem;
		font-weight: 700;
		border: 2px solid var(--color-ink);
		border-radius: 6px;
		padding: 0 0.4rem;
	}

	.une-links {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		padding: 0.25rem 0.5rem 0;
	}

	.une-link {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		padding: 0 0.9rem;
		border: 2px solid var(--color-accent);
		border-radius: 10px;
		color: var(--color-accent-dark);
		font-weight: 600;
		text-decoration: none;
	}

	.une-link:hover {
		background: var(--color-tint);
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
</style>
