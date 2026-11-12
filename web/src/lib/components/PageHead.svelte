<script lang="ts">
	import type { Snippet } from "svelte";
	import Icon from "./Icon.svelte";

	/**
	 * En-tête de page (design-system.md §3, tranche 20) : bouton retour de 44 x 44 px (flèche de 24 px, nom complet), petit titre facultatif
	 * au-dessus (`kicker`), `h1` (2 lignes au plus au-delà desquelles il passe à la ligne, jamais tronqué), actions à droite (menu ⋯).
	 * Le contenu de membre (titre d'un sujet) est balisé `data-ugc` par l'appelant via `ugc`.
	 */
	let {
		backHref,
		backLabel,
		title,
		kicker,
		ugc = false,
		actions,
	}: { backHref: string; backLabel: string; title: string; kicker?: string; ugc?: boolean; actions?: Snippet } = $props();
</script>

<header class="head">
	<a class="back" href={backHref} aria-label={backLabel}><Icon name="arrow-left" size={24} /></a>
	<div class="title">
		{#if kicker}<p class="kicker">{kicker}</p>{/if}
		<h1 data-ugc={ugc ? "" : undefined}>{title}</h1>
	</div>
	{#if actions}<div class="actions">{@render actions()}</div>{/if}
</header>

<style>
	.head {
		position: relative;
		display: flex;
		align-items: flex-start;
		gap: var(--space-2);
		margin: 0 0 var(--space-3);
	}

	.back {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: 0 0 auto;
		width: 44px;
		height: 44px;
		border-radius: var(--radius-button);
		color: var(--color-ink);
		text-decoration: none;
	}

	.back:hover {
		background: var(--color-sunken);
	}

	.title {
		flex: 1 1 0;
		min-width: 0;
		padding-top: 0.3rem;
	}

	.kicker {
		margin: 0;
		color: var(--color-ink-soft);
		font-size: var(--text-small);
		font-weight: 600;
	}

	h1 {
		margin: 0;
		font-size: var(--text-title);
		line-height: var(--leading-title);
		overflow-wrap: break-word;
	}

	/* Texte à 200 % sur 320 px : un mot de neuf lettres du titre doit tenir sur sa ligne (jamais coupé). */
	/* Texte à 200 % sur 320 px : le titre passe sous la rangée retour / menu et occupe toute la largeur (un mot de neuf lettres n'est jamais coupé),
	   donc il garde au moins la taille du corps du texte (1,125 rem > 1,0625 rem). */
	@media (max-width: 22rem) {
		.head {
			flex-wrap: wrap;
		}

		.title {
			order: 3;
			flex: 1 1 100%;
			padding-top: 0;
		}

		.actions {
			margin-left: auto;
		}

		h1 {
			font-size: 1.125rem;
		}
	}

	.actions {
		flex: 0 0 auto;
	}

	:global(.more-button) {
		justify-content: center;
		color: var(--color-ink);
		width: 44px;
		min-width: 44px;
		padding: 0;
		flex-shrink: 0;
	}
</style>
