<script lang="ts">
	import type { AnnouncementResponse } from "@laccord/api/contract";
	import { announceTitle, LEVELS, STATUS_LABELS, validityLabel } from "$lib/announcements";
	import Icon from "./Icon.svelte";
	import LevelBadge from "./LevelBadge.svelte";
	import VisuallyHidden from "./VisuallyHidden.svelte";

	// Une ligne d'annonce (liste, « À la une », page projet). Le niveau est annoncé EN PREMIER par un texte
	// (« Annonce urgente : titre »), l'icône et le badge visuels sont masqués aux lecteurs d'écran pour ne pas le répéter.
	let {
		annonce,
		href,
		showProject = true,
		showExcerpt = false,
	}: { annonce: AnnouncementResponse; href: string; showProject?: boolean; showExcerpt?: boolean } = $props();

	const toConfirm = $derived(annonce.readConfirmationRequired && !annonce.confirmeParMoi && annonce.statut === "EN_COURS");
</script>

<a class="item" {href} data-level={annonce.niveau} data-status={annonce.statut}>
	<span class="line">
		<LevelBadge level={annonce.niveau} hidden />
		<span class="title">
			<VisuallyHidden>{LEVELS[annonce.niveau].announce} :</VisuallyHidden>{" "}{annonce.titre}
		</span>
		{#if annonce.epingleeAt}
			<span class="tag"><Icon name="pin" size={14} /> Épinglée</span>
		{/if}
		{#if annonce.statut !== "EN_COURS"}
			<span class="tag status">{STATUS_LABELS[annonce.statut]}</span>
		{/if}
		{#if toConfirm}
			<span class="tag todo"><Icon name="alert" size={14} /> À confirmer</span>
		{/if}
	</span>
	{#if showExcerpt}
		<span class="excerpt">{annonce.texte}</span>
	{/if}
	<span class="meta">
		{validityLabel(annonce)}{#if showProject && annonce.projectName} · Projet : {annonce.projectName}{/if}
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

	.title {
		font-weight: 700;
		overflow-wrap: break-word;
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
		border-radius: var(--radius-button);
		padding: 0 0.4rem;
	}

	.tag.todo {
		color: var(--color-warn-ink);
		border-color: var(--color-warn-ink);
	}

	.excerpt {
		color: var(--color-ink-soft);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		overflow-wrap: break-word;
		white-space: pre-line;
	}

	.meta {
		color: var(--color-ink-soft);
		font-size: 0.9rem;
		overflow-wrap: break-word;
	}
</style>
