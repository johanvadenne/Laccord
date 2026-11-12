<script lang="ts">
	import type { HomeGroupResponse } from "@laccord/api/contract";
	import VisuallyHidden from "./VisuallyHidden.svelte";

	import { page } from "$app/state";

	// `always` : aperçu des réglages d'affichage (la bulle est montrée même si la personne l'a désactivée).
	let { indicateur, always = false }: { indicateur: HomeGroupResponse["indicateur"]; always?: boolean } = $props();

	// Réglages d'affichage de la personne (Paramètres, Affichage) : une bulle désactivée est seulement masquée ici ; l'information reste
	// présente dans la ligne d'information du groupe et dans l'API (rien n'est omis côté serveur).
	type Prefs = { bullesNouveautes?: boolean; bullesActions?: boolean } | null | undefined;
	const prefs = $derived((page.data as { user?: { preferences?: Prefs } | null } | undefined)?.user?.preferences);
	const hidden = $derived(!always && ((indicateur.type === "ACTION" && prefs?.bullesActions === false) || (indicateur.type === "NOUVEAUTE" && prefs?.bullesNouveautes === false)));
</script>

<!--
	Deux indicateurs distingués par la FORME, le CONTENU et la couleur (fiche accueil, section 5) :
	- action attendue : pastille arrondie avec « ! » et le nombre ;
	- nouveauté : bulle ronde avec le nombre.
	Le texte accessible (« 2 actions attendues ») ne dépend jamais de la couleur.
-->
{#if hidden}
	<!-- masquée par le réglage d'affichage -->
{:else if indicateur.type === "ACTION"}
	<span class="bubble action" data-indicator="ACTION">
		<span class="mark" aria-hidden="true">!</span>
		<span aria-hidden="true">{indicateur.affichage}</span>
		<VisuallyHidden>{indicateur.texte}</VisuallyHidden>
	</span>
{:else if indicateur.type === "NOUVEAUTE"}
	<span class="bubble news" data-indicator="NOUVEAUTE">
		<span aria-hidden="true">{indicateur.affichage}</span>
		<VisuallyHidden>{indicateur.texte}</VisuallyHidden>
	</span>
{/if}

<style>
	.bubble {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.2rem;
		min-width: 1.75rem;
		height: 1.75rem;
		padding: 0 0.5rem;
		color: var(--color-bubble-ink);
		box-shadow: 0 0 0 2px var(--color-bubble-edge);
		font-weight: 700;
		font-size: 0.9rem;
		line-height: 1;
		flex-shrink: 0;
	}

	/* Action attendue : orange brûlé #C2410C (5,2:1 avec le texte blanc), forme de pastille avec point d'exclamation. */
	.action {
		background: var(--color-action);
		border-radius: 0.9rem 0.9rem 0.9rem 0.25rem;
	}

	.mark {
		font-size: 0.95rem;
	}

	/* Nouveauté : bleu #1D4ED8 (6,7:1), bulle ronde avec le nombre seul. */
	.news {
		background: var(--color-news);
		border-radius: 999px;
		min-width: 1.75rem;
	}
</style>
