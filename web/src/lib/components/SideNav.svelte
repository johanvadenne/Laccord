<script lang="ts">
	import type { NavData } from "$lib/nav";
	import Icon from "./Icon.svelte";
	import IndicatorBubble from "./IndicatorBubble.svelte";

	/**
	 * Colonne de gauche (écran de 1024 px et plus, architecture.md §2.2) : les groupes de la personne dans l'ordre de l'accueil (épinglés d'abord),
	 * avec leur pastille d'actions attendues ; le groupe courant est en gras avec un trait (jamais la couleur seule).
	 * Sous 1024 px, le même rôle est tenu par le menu « Mes groupes » de la barre haute (cette colonne est alors masquée).
	 */
	let { nav, currentId, exact = true }: { nav: NavData; currentId: string | null; /** Faux sur une sous-page du groupe : le lien du groupe est alors « le lieu courant » (aria-current="true") et non « la page ». */ exact?: boolean } = $props();
</script>

<nav class="side" aria-label="Mes groupes">
	<p class="title" aria-hidden="true">Mes groupes</p>
	{#if nav.groupes.length > 0}
		<ul>
			{#each nav.groupes as groupe (groupe.groupId)}
				<li>
					<a href="/groupes/{groupe.groupId}" aria-current={currentId === groupe.groupId ? (exact ? "page" : "true") : undefined} class:current={currentId === groupe.groupId}>
						{#if groupe.epingle}<Icon name="pin" size={16} />{/if}
						<span class="name">{groupe.name}</span>
						{#if groupe.indicateur.type !== "AUCUN"}<IndicatorBubble indicateur={groupe.indicateur} />{/if}
					</a>
				</li>
			{/each}
		</ul>
	{/if}
	<ul class="more">
		<li><a href="/groupes">Tous mes groupes</a></li>
		<li><a href="/groupes/nouveau">Créer un groupe</a></li>
		<li><a href="/rejoindre">Rejoindre un groupe</a></li>
	</ul>
</nav>

<style>
	.side {
		display: none;
	}

	.title {
		margin: 0 0 var(--space-2);
		padding: 0 var(--space-3);
		font-size: var(--text-chip);
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--color-ink-soft);
	}

	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
	}

	.more {
		margin-top: var(--space-3);
		padding-top: var(--space-3);
		border-top: 1px solid var(--color-border);
	}

	a {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 48px;
		padding: 0 var(--space-3);
		border-radius: var(--radius-button);
		color: var(--color-ink);
		font-weight: 600;
		text-decoration: none;
	}

	.more a {
		color: var(--color-ink-soft);
		min-height: 44px;
	}

	a:hover {
		background: var(--color-sunken);
	}

	a.current {
		background: var(--color-tint);
		color: var(--color-accent-dark);
		font-weight: 800;
		box-shadow: inset 4px 0 0 var(--color-accent);
	}

	.name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	@media (min-width: 1024px) {
		.side {
			display: block;
		}
	}
</style>
