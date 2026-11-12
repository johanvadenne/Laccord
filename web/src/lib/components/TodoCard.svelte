<script lang="ts">
	import type { Snippet } from "svelte";
	import Icon from "./Icon.svelte";
	import VisuallyHidden from "./VisuallyHidden.svelte";

	type IconName = "vote" | "calendar" | "message" | "chart" | "megaphone" | "user-check" | "calendar-check" | "clipboard-check";

	/**
	 * Carte « À faire » (design-system.md §3) : fond miel, pastille « ! », type (icône + mot), titre, contexte, échéance en texte clair,
	 * UN bouton principal (le reste est un bouton discret). Trois blocs de texte au plus : titre (2 lignes), contexte, échéance.
	 * Lue en une phrase par un lecteur d'écran : « {type} : {titre}. {contexte}. {échéance} ».
	 */
	let {
		kind,
		icon,
		title,
		context = null,
		when = null,
		whenFull = null,
		id,
		ugcTitle = true,
		actions,
	}: {
		kind: string;
		icon: IconName;
		title: string;
		context?: string | null;
		when?: string | null;
		/** Phrase complète pour les lecteurs d'écran (l'échéance affichée est abrégée). */
		whenFull?: string | null;
		id: string;
		/** Le titre est un texte écrit par un membre (marqué `data-ugc` pour scripts/ux-mesure.mjs) ; faux pour une phrase produite par l'interface. */
		ugcTitle?: boolean;
		actions: Snippet;
	} = $props();
</script>

<article class="todo" aria-labelledby="{id}-t">
	<p class="kind">
		<span class="mark" aria-hidden="true">!</span>
		<Icon name={icon} size={20} />
		<span>{kind}</span>
	</p>
	<h3 class="title" id="{id}-t" data-ugc={ugcTitle ? "" : undefined}>{title}</h3>
	{#if context}<p class="context" data-ugc>{context}</p>{/if}
	{#if when}<p class="when"><span aria-hidden={whenFull ? "true" : undefined}>{when}</span>{#if whenFull}<VisuallyHidden>{whenFull}</VisuallyHidden>{/if}</p>{/if}
	<div class="actions">{@render actions()}</div>
</article>

<style>
	.todo {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		background: var(--color-warning-bg);
		border: 1px solid var(--color-warning-border);
		border-radius: var(--radius-card);
		padding: var(--space-3) var(--space-4);
		box-shadow: var(--shadow-card);
		color: var(--color-ink);
	}

	p,
	h3 {
		margin: 0;
	}

	.kind {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--text-small);
		font-weight: 700;
		color: var(--color-warn-ink);
	}

	.kind > * {
		flex: 0 0 auto;
	}

	.mark {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 1.5rem;
		height: 1.5rem;
		background: var(--color-action);
		color: var(--color-bubble-ink);
		box-shadow: 0 0 0 2px var(--color-bubble-edge);
		border-radius: 0.9rem 0.9rem 0.9rem 0.25rem;
		font-size: var(--text-small);
		font-weight: 800;
		line-height: 1;
	}

	.title {
		font-size: var(--text-body);
		line-height: 1.3;
		overflow-wrap: break-word;
	}

	.context {
		font-size: var(--text-small);
		overflow-wrap: break-word;
	}

	.when {
		font-size: var(--text-small);
		font-weight: 600;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		margin-top: var(--space-1);
	}
</style>
