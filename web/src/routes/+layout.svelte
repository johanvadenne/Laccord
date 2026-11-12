<script lang="ts">
	import "../app.css";
	import { onMount } from "svelte";
	import type { Snippet } from "svelte";
	import { navigating, page } from "$app/state";
	import AddDialog from "$lib/components/AddDialog.svelte";
	import Breadcrumb from "$lib/components/Breadcrumb.svelte";
	import FormErrorFocus from "$lib/components/FormErrorFocus.svelte";
	import GroupList from "$lib/components/GroupList.svelte";
	import Icon from "$lib/components/Icon.svelte";
	import SideNav from "$lib/components/SideNav.svelte";
	import TopBar from "$lib/components/TopBar.svelte";
	import { displayDataset } from "$lib/display";
	import { addHrefFor } from "$lib/addOptions";
	import { currentGroupId, mergeNav, navFromHome, type NavData } from "$lib/nav";
	import { lastHomeEvent } from "$lib/notificationsStream";
	import { usesPublicChrome } from "$lib/publicRoutes";
	import type { LayoutData } from "./$types";

	let { data, children }: { data: LayoutData; children: Snippet } = $props();

	// Hors ligne (fiche accueil, section 8) : bandeau simple, la page déjà
	// affichée reste telle quelle.
	let offline = $state(false);
	// Coquille de navigation : valeur du serveur à chaque navigation, puis mises à jour en direct (pastilles) sans réordonner (R-222).
	let navOverride = $state<NavData | null>(null);
	$effect(() => {
		void data.nav;
		navOverride = null;
	});
	const nav = $derived(navOverride ?? data.nav);

	onMount(() => {
		offline = !navigator.onLine;
		const goOffline = () => (offline = true);
		const goOnline = () => (offline = false);
		window.addEventListener("offline", goOffline);
		window.addEventListener("online", goOnline);

		// L'événement SSE « home » (flux ouvert par la cloche) signale un changement d'actions ou de nouveautés : on relit l'accueil
		// (une seule requête, regroupée) et on met à jour la pastille « À faire » et la colonne des groupes.
		let first = true;
		let timer: ReturnType<typeof setTimeout> | null = null;
		let inFlight: AbortController | null = null;
		const stop = lastHomeEvent.subscribe(() => {
			if (first) {
				first = false;
				return;
			}
			if (!data.user) return;
			if (timer) clearTimeout(timer);
			timer = setTimeout(async () => {
				inFlight?.abort();
				const controller = new AbortController();
				inFlight = controller;
				try {
					const response = await fetch("/accueil/donnees", { headers: { accept: "application/json" }, signal: controller.signal });
					if (!response.ok || controller.signal.aborted) return;
					navOverride = mergeNav(nav, navFromHome((await response.json()) as Parameters<typeof navFromHome>[0]));
				} catch {
					/* hors ligne ou interrompu : la valeur affichée reste celle d'avant */
				}
			}, 700);
		});
		return () => {
			window.removeEventListener("offline", goOffline);
			window.removeEventListener("online", goOnline);
			stop();
			inFlight?.abort();
			if (timer) clearTimeout(timer);
		};
	});

	// Pages des personnes sans compte (/p, /i, /ne-plus-ecrire) : mise en page minimale, sans navigation ni lien vers l'application.
	const publicChrome = $derived(usesPublicChrome(page.route?.id));
	const crumbs = $derived(page.data.breadcrumb ?? []);
	// Chargement de l'accueil : squelettes animés plutôt qu'un écran figé.
	const loadingHome = $derived(navigating.to?.route.id === "/groupes");
	const loadingTodo = $derived(navigating.to?.route.id === "/a-faire");
	const groupId = $derived(currentGroupId(page.url.pathname, crumbs));
	// Navigation côté client : le thème et la palette suivent les préférences sans rechargement (au premier rendu, le serveur les a déjà posés).
	$effect(() => {
		const d = displayDataset(data.user?.preferences);
		document.documentElement.dataset.theme = d.theme;
		document.documentElement.dataset.palette = d.palette;
	});
</script>

<svelte:head>
	<title>Laccord</title>
</svelte:head>

{#if publicChrome}
	<a class="skip-link" href="#contenu">Aller au contenu</a>
	<FormErrorFocus form={page.form} />
	<header class="public-bar">
		<div class="public-bar-inner">
			<p class="brand">Laccord</p>
		</div>
	</header>
	<main id="contenu" tabindex="-1">
		{@render children()}
	</main>
	<footer class="site-footer">
		<p>Laccord — débattre et décider ensemble.</p>
	</footer>
{:else}
	<a class="skip-link" href="#contenu">Aller au contenu</a>
	<FormErrorFocus form={page.form} />

	{#if data.user && !data.user.suppression}
		<TopBar user={data.user} unreadCount={data.unreadCount} {nav} pathname={page.url.pathname} addHref={addHrefFor(page.url.pathname, groupId, page.url.searchParams)} />
	{:else}
		<header class="public-bar">
			<div class="public-bar-inner">
				<a class="brand" href={data.apiDown ? "/a-faire" : "/connexion"}>Laccord</a>
			</div>
		</header>
	{/if}

	<!-- Région de statut TOUJOURS présente : le texte est injecté dedans (une région créée avec son contenu n'est pas annoncée). -->
	<div role="status" class="offline-region">
		{#if offline}
			<div class="offline">
			<Icon name="alert" size={18} />
			<span>Vous êtes hors ligne. Les informations peuvent ne pas être à jour.</span>
			</div>
		{/if}
	</div>

	<div class="shell">
		{#if data.user && !data.user.suppression}
			<SideNav {nav} currentId={groupId} exact={page.url.pathname === `/groupes/${groupId}`} />
		{/if}
		<main id="contenu" tabindex="-1">
			{#if !page.data.hideBreadcrumb}<Breadcrumb items={crumbs} />{/if}
			{#if loadingHome}
				<h1 class="loading-title">Mes groupes</h1>
				<GroupList groupes={[]} state="loading" />
			{:else if loadingTodo}
				<h1 class="loading-title">À faire</h1>
				<p class="sr-only" role="status">Chargement de votre liste</p>
				<ul class="skeletons" aria-hidden="true">
					{#each [1, 2, 3] as n (n)}<li class="sk"></li>{/each}
				</ul>
			{:else}
				{@render children()}
			{/if}
		</main>
	</div>

	<footer class="site-footer">
		{#if data.user}
			<nav aria-label="Pied de page">
				<a href="/parametres/a-propos">À propos</a>
				<a href="/parametres/affichage">Affichage et accessibilité</a>
				<a href="/parametres/aide">Aide</a>
			</nav>
		{:else}
			<p>Laccord — débattre et décider ensemble.</p>
		{/if}
	</footer>

	{#if data.user && !data.user.suppression}
		<AddDialog />
	{/if}
{/if}

<style>
	.skip-link {
		position: absolute;
		left: -999px;
		top: 0;
		background: var(--color-accent-dark);
		color: var(--color-accent-contrast);
		padding: 0.75rem 1.25rem;
		z-index: 100;
		min-height: 44px;
	}
	.skip-link:focus-visible {
		left: 0.5rem;
		top: 0.5rem;
	}

	/* En-tête minimal (pages publiques, personne non connectée) : même fond que la barre de l'application. */
	.public-bar {
		background: var(--color-surface);
		border-bottom: 1px solid var(--color-border);
	}

	.public-bar-inner {
		max-width: var(--shell-width);
		margin: 0 auto;
		padding: 0 var(--space-4);
		display: flex;
		align-items: center;
		min-height: 56px;
	}

	.brand {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		margin: 0;
		font-weight: 800;
		font-size: 1.25rem;
		color: var(--color-accent-dark);
		text-decoration: none;
	}

	.offline {
		display: flex;
		justify-content: center;
		align-items: center;
		gap: 0.5rem;
		background: var(--color-warning-bg);
		border-bottom: 2px solid var(--color-warning-border);
		padding: 0.6rem 1rem;
		color: var(--color-ink);
	}

	/* Deux colonnes à partir de 1024 px : groupes à gauche, contenu limité à la largeur de lecture (40 rem). Dessous : une colonne. */
	.shell {
		max-width: var(--shell-width);
		margin: 0 auto;
	}

	@media (min-width: 1024px) {
		.shell {
			display: grid;
			grid-template-columns: 15rem minmax(0, 1fr);
			gap: var(--space-8);
			padding: var(--space-6) var(--space-6) 0;
		}

		.shell :global(.side) {
			position: sticky;
			top: var(--space-4);
			align-self: start;
		}
	}

	main {
		max-width: 45rem;
		width: 100%;
		margin: 0 auto;
		padding: var(--space-4) var(--space-4) 4rem;
		min-height: 60vh;
		/* Une chaîne sans espace trop longue (titre, nom, adresse) coupe au lieu de déborder (WCAG 1.4.10). `break-word` (et non l'autre valeur, plus agressive) : un mot court
		   n'est JAMAIS coupé au milieu (« Événemen/t »), car la taille minimale d'un bloc ne tombe pas sous celle de son plus long mot. */
		overflow-wrap: break-word;
	}

	@media (min-width: 1024px) {
		main {
			max-width: var(--reading-width);
			margin: 0;
			padding: 0 0 4rem;
		}
	}

	/* Sans cela, un enfant flex/grid ne rétrécit pas en dessous de son contenu et pousse la page en largeur. */
	main :global(*) {
		min-width: 0;
	}

	/* Boutons, liens-boutons et en-têtes de tableau : jamais coupés au milieu d'un mot (« Déc/onne/cter ») ; ils passent à la ligne aux espaces.
	   la coupure des longues chaînes ci-dessus reste réservé aux longs textes saisis (titres, descriptions, contributions, noms). */
	main :global(button),
	main :global(.button-link),
	main :global(.standalone-link),
	main :global(summary),
	main :global(th),
	main :global(label.choice) {
		overflow-wrap: normal;
		word-break: keep-all;
	}

	main:focus {
		outline: none;
	}

	.loading-title {
		margin-top: 0;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		padding: 0;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
		border: 0;
	}

	.skeletons {
		list-style: none;
		margin: var(--space-4) 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.sk {
		height: 8rem;
		border-radius: var(--radius-card);
		background: var(--color-sunken);
		animation: pulse 1.4s ease-in-out infinite;
	}

	@keyframes pulse {
		50% {
			opacity: 0.55;
		}
	}

	/* Pied de page : une seule ligne (À propos, Accessibilité, Aide). */
	.site-footer {
		max-width: var(--shell-width);
		margin: 0 auto;
		padding: var(--space-3) var(--space-4) var(--space-6);
		border-top: 1px solid var(--color-border);
		color: var(--color-ink-soft);
		font-size: var(--text-small);
	}

	.site-footer p {
		margin: 0.25rem 0;
	}

	.site-footer nav {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--space-2);
	}

	.site-footer a {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 44px;
		min-width: 44px;
		padding: 0 var(--space-2);
	}
</style>
