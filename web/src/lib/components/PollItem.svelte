<script lang="ts">
	import type { PollResponseDto } from "@laccord/api/contract";
	import { deadlineText } from "$lib/polls";
	import { plural } from "$lib/events";
	import Icon from "./Icon.svelte";

	// Une ligne de sondage (liste, page projet). La mention « Sondage indicatif » est TOUJOURS écrite en texte (R-1090) :
	// l'icône 📊 est décorative et il n'y a jamais de frise (un sondage n'est pas un vote). L'état (à répondre, répondu,
	// terminé) est dit par un mot, jamais par la couleur seule.
	let {
		sondage,
		href,
		now,
		showProject = true,
	}: { sondage: PollResponseDto; href: string; now: Date; showProject?: boolean } = $props();

	const finished = $derived(sondage.statut === "TERMINE");
</script>

<a class="item" {href} data-status={sondage.statut} data-answered={sondage.aRepondu}>
	<span class="line">
		<span class="icon" aria-hidden="true"><Icon name="chart" size={18} /></span>
		<span class="tag indicatif">Sondage indicatif</span>
		<span class="title">{sondage.question}</span>
		{#if finished}
			<span class="tag status">Terminé</span>
		{:else if sondage.aRepondu}
			<span class="tag done"><Icon name="check" size={14} /> Vous avez répondu</span>
		{:else}
			<span class="tag todo"><Icon name="alert" size={14} /> À répondre</span>
		{/if}
	</span>
	<span class="meta">
		{deadlineText(sondage, now)} · {sondage.anonyme ? "Anonyme" : "Réponses nominatives"}{#if sondage.participantCount !== null}{" · "}{sondage.participantCount}
		{plural(sondage.participantCount, "réponse", "réponses")}{/if}{#if showProject && sondage.projectName} · Projet : {sondage.projectName}{/if}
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
		border-radius: 10px;
		overflow-wrap: break-word;
	}

	.item:hover .title {
		text-decoration: underline;
	}

	.line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
	}

	.icon {
		display: inline-flex;
		color: var(--color-ink-soft);
	}

	.title {
		font-weight: 700;
		min-width: 0;
	}

	.tag {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		font-size: 0.85rem;
		font-weight: 600;
		color: var(--color-ink-soft);
		border: 1px solid var(--color-border);
		border-radius: 6px;
		padding: 0 0.4rem;
		background: var(--color-surface);
	}

	.tag.indicatif {
		border-style: dashed;
		border-color: var(--color-ink-soft);
	}

	.tag.todo {
		border: 2px solid var(--color-action);
		color: var(--color-warn-ink);
	}

	.tag.status {
		border: 2px solid var(--color-ink);
		color: var(--color-ink);
	}

	.meta {
		font-size: 0.9rem;
		color: var(--color-ink-soft);
	}
</style>
