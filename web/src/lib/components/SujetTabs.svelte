<script lang="ts">
	import { onMount } from "svelte";
	import { sujetTabHref, type SujetTab } from "$lib/sujetTabs";

	/**
	 * Onglets du sujet en navigation par liens (motif accepté, `aria-current="page"`) : chaque onglet est une vraie adresse (`?onglet=`), choisie
	 * côté serveur, donc utilisable sans JavaScript, au clavier (Tab, Entrée). L'onglet actif n'est jamais signalé par la couleur seule : gras +
	 * trait de 3 px. Le compteur est lu dans le nom (« Débat 9 contributions »). `data-sveltekit-keepfocus` : le focus reste sur le lien d'onglet (jamais remis sur <body>). À 375 px la bande défile et ramène l'onglet actif en vue ;
	 * le contour de focus reste visible (marge intérieure). Les flèches gauche / droite, Début et Fin déplacent le focus d'un onglet à l'autre.
	 */
	let {
		sujetId,
		active,
		tabs,
		keep = {},
	}: {
		sujetId: string;
		active: SujetTab;
		tabs: Array<{ key: SujetTab; label: string; count: number | null; name: string }>;
		/** Paramètres d'adresse conservés d'un onglet à l'autre (aucun aujourd'hui). */
		keep?: Record<string, string | undefined>;
	} = $props();

	let strip: HTMLElement | undefined = $state();

	onMount(() => {
		const current = strip?.querySelector<HTMLElement>('[aria-current="page"]');
		if (!strip || !current) return;
		// Ramène l'onglet actif en vue SANS faire défiler la page (scrollIntoView déplacerait aussi l'axe vertical).
		const left = current.offsetLeft - strip.offsetLeft;
		if (left < strip.scrollLeft || left + current.offsetWidth > strip.scrollLeft + strip.clientWidth) {
			strip.scrollLeft = Math.max(0, left - 16);
		}
	});

	function onkeydown(event: KeyboardEvent) {
		if (!strip || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
		const links = Array.from(strip.querySelectorAll<HTMLAnchorElement>("a"));
		const index = links.indexOf(document.activeElement as HTMLAnchorElement);
		if (index === -1) return;
		event.preventDefault();
		const next = event.key === "Home" ? 0 : event.key === "End" ? links.length - 1 : event.key === "ArrowRight" ? Math.min(links.length - 1, index + 1) : Math.max(0, index - 1);
		links[next]?.focus();
	}
</script>

<nav class="tabs" aria-label="Sections du sujet">
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<ul bind:this={strip} {onkeydown}>
		{#each tabs as tab (tab.key)}
			{@const on = active === tab.key}
			<li>
				<a
					href={sujetTabHref(sujetId, tab.key, keep)}
					aria-current={on ? "page" : undefined}
					aria-label={tab.count !== null ? tab.name : undefined}
					class:active={on}
					data-sveltekit-noscroll
					data-sveltekit-keepfocus
				>
					<span>{tab.label}</span>{#if tab.count !== null}<span class="count" aria-hidden="true">{tab.count}</span>{/if}
				</a>
			</li>
		{/each}
	</ul>
</nav>

<style>
	.tabs {
		margin: 0 0 var(--space-3);
		border-bottom: 2px solid var(--color-border);
	}

	ul {
		display: flex;
		flex-wrap: nowrap;
		overflow-x: auto;
		overscroll-behavior-x: contain;
		scrollbar-width: none;
		list-style: none;
		margin: 0;
		/* Marge intérieure : le contour de focus (3 px) n'est jamais rogné par la bande défilante. */
		padding: 4px 4px 0;
		gap: 0;
	}

	ul::-webkit-scrollbar {
		display: none;
	}

	li {
		flex: 0 0 auto;
	}

	a {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		min-height: 48px;
		min-width: 44px;
		padding: 0 0.9rem;
		margin-bottom: -2px;
		border-bottom: 3px solid transparent;
		color: var(--color-ink-soft);
		font-weight: 600;
		text-decoration: none;
		white-space: nowrap;
	}

	a:hover {
		background: var(--color-sunken);
	}

	a:focus-visible {
		outline-offset: -3px;
	}

	a.active {
		color: var(--color-accent-dark);
		border-bottom-color: var(--color-accent);
		font-weight: 800;
	}

	.count {
		min-width: 1.5rem;
		padding: 0 0.45rem;
		border-radius: var(--radius-pill);
		background: var(--color-sunken);
		color: var(--color-ink);
		font-size: var(--text-chip);
		font-weight: 700;
		text-align: center;
	}

	a.active .count {
		background: var(--color-tint);
		color: var(--color-accent-dark);
	}
</style>
