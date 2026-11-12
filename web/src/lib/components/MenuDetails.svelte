<script lang="ts">
	import type { Snippet } from "svelte";
	import { afterNavigate } from "$app/navigation";
	import { menuState } from "$lib/menuState.svelte";

	/**
	 * Menu déroulant natif (`<details>` / `<summary>`) : il s'ouvre et se ferme SANS JavaScript. Avec JavaScript s'ajoutent :
	 * Échap ferme et rend le focus au bouton du menu, un clic ailleurs ou la tabulation hors du menu le ferme, l'ouverture d'un menu ferme
	 * les autres, et le menu se referme après une navigation. Chaque entrée fait 44 px de haut (voir le style des liens du panneau).
	 */
	let {
		id,
		label,
		summaryClass = "",
		align = "left",
		summary,
		children,
	}: {
		id: string;
		/** Nom accessible complet du bouton (sinon le texte visible fait foi). */
		label?: string;
		summaryClass?: string;
		align?: "left" | "right";
		summary: Snippet;
		children: Snippet<[() => void]>;
	} = $props();

	let open = $state(false);
	let root: HTMLDetailsElement | undefined = $state();
	let button: HTMLElement | undefined = $state();

	function close() {
		// L'attribut natif change avant l'événement `toggle` : on le ferme AUSSI directement, pour que Tab/Échap très rapprochés de l'ouverture soient pris en compte.
		if (root) root.open = false;
		open = false;
	}

	$effect(() => {
		if (open) menuState.open = id;
		else if (menuState.open === id) menuState.open = null;
	});
	$effect(() => {
		if (menuState.open !== id && open) open = false;
	});

	afterNavigate(close);

	function onkeydown(event: KeyboardEvent) {
		if (event.key === "Escape" && (open || root?.open)) {
			event.preventDefault();
			event.stopPropagation();
			close();
			button?.focus();
		}
	}

	function onfocusout(event: FocusEvent) {
		const next = event.relatedTarget;
		if ((open || root?.open) && next instanceof Node && root && !root.contains(next)) close();
	}

	function onwindowclick(event: MouseEvent) {
		if ((open || root?.open) && root && event.target instanceof Node && !root.contains(event.target)) close();
	}
</script>

<svelte:window onclick={onwindowclick} />

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -- Échap et la sortie du focus sur un menu natif : amélioration du clavier, le menu reste utilisable sans -->
<details bind:this={root} bind:open class="menu {align}" {onkeydown} {onfocusout}>
	<summary bind:this={button} class={summaryClass} aria-label={label}>{@render summary()}</summary>
	<div class="panel">{@render children(close)}</div>
</details>

<style>
	.menu {
		position: static;
	}

	summary {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		min-height: 44px;
		min-width: 44px;
		cursor: pointer;
		list-style: none;
		border-radius: var(--radius-pill);
		color: var(--color-ink-soft);
		font-weight: 600;
		padding: 0 0.5rem;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	summary:hover {
		background: var(--color-sunken);
	}

	summary :global(.chev) {
		transition: transform 0.15s;
	}

	details[open] > summary :global(.chev) {
		transform: rotate(180deg);
	}

	details[open] > summary {
		background: var(--color-tint);
		color: var(--color-accent-dark);
	}

	/* Sous 640 px, le panneau prend la largeur de la barre (jamais de débordement horizontal) ; au-delà, il se place sous son bouton. */
	.panel {
		position: absolute;
		z-index: 40;
		left: 0.5rem;
		right: 0.5rem;
		top: 100%;
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
		max-height: min(70vh, 32rem);
		overflow-y: auto;
		padding: var(--space-2);
		background: var(--color-surface);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-float);
	}

	.panel :global(a),
	.panel :global(button) {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		min-height: 44px;
		padding: 0 var(--space-3);
		border: 0;
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--color-ink);
		font: inherit;
		font-weight: 600;
		text-align: left;
		text-decoration: none;
		cursor: pointer;
	}

	.panel :global(a:hover),
	.panel :global(button:hover) {
		background: var(--color-sunken);
	}

	.panel :global(a[aria-current="page"]) {
		background: var(--color-tint);
		color: var(--color-accent-dark);
		box-shadow: inset 3px 0 0 var(--color-accent);
	}

	.panel :global(hr) {
		border: 0;
		border-top: 1px solid var(--color-border);
		margin: var(--space-1) 0;
	}

	@media (min-width: 40rem) {
		.menu {
			position: relative;
		}

		.panel {
			left: 0;
			right: auto;
			width: 18rem;
		}

		.right .panel {
			left: auto;
			right: 0;
		}
	}
</style>
