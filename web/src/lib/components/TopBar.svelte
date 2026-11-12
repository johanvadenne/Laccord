<script lang="ts">
	import { initialsOf } from "$lib/format";
	import { actionsText, type NavData } from "$lib/nav";
	import IndicatorBubble from "./IndicatorBubble.svelte";
	import Icon from "./Icon.svelte";
	import MenuDetails from "./MenuDetails.svelte";
	import NotificationBell from "./NotificationBell.svelte";

	/**
	 * Barre haute des pages connectées (architecture.md §2.2) : logo (retour à « À faire »), À faire (pastille), Mes groupes (menu), Ajouter
	 * (menu), cloche, avatar (menu du compte, dont « Se déconnecter »). Un seul rang à 375 px (56 px) ; menus natifs `<details>`.
	 */
	let {
		user,
		unreadCount,
		nav,
		pathname,
		addHref = "/ajouter",
	}: {
		user: { name: string | null; email: string };
		unreadCount: number;
		nav: NavData;
		pathname: string;
		/** Lien « Ajouter » avec son contexte (`?groupe=` ou `?projet=`), validé côté serveur. */
		addHref?: string;
	} = $props();

	const displayName = $derived(user.name ?? user.email);
	const initials = $derived(initialsOf(user.name, user.email));
	const onTodo = $derived(pathname === "/a-faire");
	const onGroups = $derived(pathname === "/groupes");
	const todoBubble = $derived({ type: "ACTION" as const, compte: nav.actions, affichage: nav.actions > 99 ? "99+" : String(nav.actions), texte: actionsText(nav.actions) });
</script>

<header class="top-bar">
	<div class="top-bar-inner">
		<a class="brand" href="/a-faire" aria-label="Laccord, retour à À faire">Laccord</a>
		<nav class="main-nav" aria-label="Navigation principale">
			<a class="item" href="/a-faire" aria-current={onTodo ? "page" : undefined}>
				<Icon name="todo" size={22} />
				<span class="text">À faire</span>
				{#if nav.actions > 0}<IndicatorBubble indicateur={todoBubble} />{/if}
			</a>

			<!-- Large écran : la colonne de gauche porte la liste des groupes, la barre n'a qu'un lien. -->
			<a class="item groups-link" href="/groupes" aria-current={onGroups ? "page" : undefined}>
				<Icon name="users" size={22} />
				<span class="text">Mes groupes</span>
			</a>
			<span class="groups-menu">
				<MenuDetails id="groupes" label="Groupes" summaryClass="item">
					{#snippet summary()}
						<Icon name="users" size={22} />
						<span class="text">Groupes</span>
						<span class="chev"><Icon name="chevron-down" size={16} /></span>
					{/snippet}
					{#snippet children(close)}
						{#if nav.groupes.length > 0}
							<nav aria-label="Mes groupes">
								<ul class="plain">
									{#each nav.groupes as groupe (groupe.groupId)}
										<li>
											<a href="/groupes/{groupe.groupId}" onclick={close}>
												<span class="name">{groupe.name}</span>
												{#if groupe.indicateur.type !== "AUCUN"}<IndicatorBubble indicateur={groupe.indicateur} />{/if}
											</a>
										</li>
									{/each}
								</ul>
							</nav>
							<hr />
						{/if}
						<a href="/groupes" onclick={close}>Tous mes groupes</a>
						<a href="/groupes/nouveau" onclick={close}>Créer un groupe</a>
						<a href="/rejoindre" onclick={close}>Rejoindre un groupe</a>
					{/snippet}
				</MenuDetails>
			</span>

			<!-- Vrai lien (sans JavaScript : page /ajouter) ; avec JavaScript, la boîte « Que voulez-vous ajouter ? » s'ouvre (AddDialog). -->
			<a class="item add" href={addHref} data-dialog>
				<Icon name="plus" size={22} />
				<span class="text">Ajouter</span>
			</a>

			<NotificationBell initialCount={unreadCount} />

			<MenuDetails id="compte" label="{initials}, menu du compte de {displayName}" align="right" summaryClass="avatar-summary">
				{#snippet summary()}
					<span class="avatar" aria-hidden="true">{initials}</span>
					<span class="chev"><Icon name="chevron-down" size={16} /></span>
				{/snippet}
				{#snippet children(close)}
					<a href="/parametres" onclick={close}>Mon compte</a>
					<a href="/parametres/aide" onclick={close}>Aide</a>
					<a href="/parametres/a-propos" onclick={close}>À propos</a>
					<hr />
					<form method="post" action="/deconnexion">
						<button type="submit"><span>Se déconnecter</span><Icon name="log-out" size={18} /></button>
					</form>
				{/snippet}
			</MenuDetails>
		</nav>
	</div>
</header>

<style>
	.top-bar {
		background: var(--color-surface);
		border-bottom: 1px solid var(--color-border);
		color: var(--color-ink);
	}

	.top-bar-inner {
		position: relative;
		max-width: var(--shell-width);
		margin: 0 auto;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0 var(--space-2);
		min-height: 56px;
		padding: 0 var(--space-1);
	}

	.brand {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		padding: 0 var(--space-1);
		font-weight: 800;
		font-size: 1.125rem;
		color: var(--color-accent-dark);
		text-decoration: none;
	}

	.main-nav {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		justify-content: flex-end;
		min-width: 0;
		max-width: 100%;
		gap: 0;
	}

	/* Éléments de la barre (liens et boutons de menu) : icône au-dessus du mot sous 640 px, côte à côte au-delà. */
	.main-nav :global(.item),
	.item {
		display: inline-flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0;
		min-width: 44px;
		min-height: 48px;
		padding: 2px 0.1875rem;
		border-radius: var(--radius-pill);
		color: var(--color-ink-soft);
		font-size: var(--text-min);
		font-weight: 600;
		text-decoration: none;
		position: relative;
	}

	.item:hover {
		background: var(--color-sunken);
	}

	/* « Ajouter » : pilule verte pleine dès 640 px (maquettes), simple élément de barre en dessous. */
	.item.add {
		color: var(--color-accent-dark);
	}

	@media (min-width: 40rem) {
		.item.add {
			background: var(--color-accent);
			color: var(--color-accent-contrast);
		}

		.item.add:hover {
			background: var(--color-accent-dark);
		}
	}

	.item[aria-current="page"] {
		background: var(--color-tint);
		color: var(--color-accent-dark);
		font-weight: 800;
	}

	.item :global(.bubble) {
		position: absolute;
		top: 0;
		left: 50%;
		min-width: 1.25rem;
		height: 1.25rem;
		padding: 0 0.25rem;
		font-size: var(--text-min);
	}

	.chev {
		display: none;
	}

	.main-nav .groups-link {
		display: none;
	}

	.groups-menu {
		display: inline-flex;
	}

	.avatar {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		border-radius: 50%;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		font-weight: 800;
		font-size: var(--text-small);
	}

	.plain {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
	}

	.name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.top-bar :global(a:focus-visible),
	.top-bar :global(button:focus-visible),
	.top-bar :global(summary:focus-visible) {
		outline: var(--focus-ring);
		outline-offset: 2px;
	}

	@media (min-width: 40rem) {
		.main-nav :global(.item),
		.item {
			flex-direction: row;
			gap: 0.5rem;
			padding: 0 0.875rem;
			font-size: var(--text-body);
		}

		.item :global(.bubble) {
			position: static;
			min-width: 1.75rem;
			height: 1.75rem;
			font-size: var(--text-chip);
		}

		.chev {
			display: inline-flex;
		}

		.main-nav {
			gap: var(--space-1);
			flex-wrap: wrap;
		}
	}

	/* Colonne de gauche à partir de 1024 px : la barre n'a plus besoin du menu des groupes. */
	@media (min-width: 64rem) {
		.main-nav .groups-link {
			display: inline-flex;
		}

		.groups-menu {
			display: none;
		}

		.top-bar-inner {
			padding: 0 var(--space-6);
		}
	}
</style>
