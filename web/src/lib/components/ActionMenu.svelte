<script lang="ts">
	import { tick } from "svelte";
	import type { Snippet } from "svelte";
	import Icon from "./Icon.svelte";

	type Props = {
		/** Nom accessible du bouton, ex. « Actions pour Village de Saint-X ». */
		label: string;
		/** Identifiant stable du bouton (sert de cible pour rendre le focus après une action). */
		id: string;
		variant?: "dots" | "fab";
		icon?: "ellipsis" | "plus";
		/** Contenu du panneau ; reçoit une fonction pour fermer le menu. */
		children: Snippet<[() => void]>;
	};

	let { label, id, variant = "dots", icon = "ellipsis", children }: Props = $props();

	let open = $state(false);
	let root: HTMLElement | undefined = $state();
	let trigger: HTMLButtonElement | undefined = $state();
	let panel: HTMLElement | undefined = $state();

	function focusables(): HTMLElement[] {
		return Array.from(panel?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])") ?? []);
	}

	/** Ouvre le menu (clic droit sur le bloc, R-241 : jamais le seul moyen d'y accéder) et place le focus sur la première action. */
	export async function show(): Promise<void> {
		open = true;
		await tick();
		focusables()[0]?.focus();
	}

	/** Ferme le menu depuis l'extérieur (après une action terminée). */
	export function hide(): void {
		open = false;
	}

	function close(returnFocus = true): void {
		open = false;
		if (returnFocus) trigger?.focus();
	}

	function onkeydown(event: KeyboardEvent): void {
		if (!open) {
			if (event.key === "ArrowDown" && event.target === trigger) {
				event.preventDefault();
				void show();
			}
			return;
		}
		if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			close();
			return;
		}
		const items = focusables();
		const index = items.indexOf(document.activeElement as HTMLElement);
		if (event.key === "ArrowDown") {
			event.preventDefault();
			items[(index + 1) % items.length]?.focus();
		} else if (event.key === "ArrowUp") {
			event.preventDefault();
			items[(index <= 0 ? items.length : index) - 1]?.focus();
		} else if (event.key === "Home") {
			event.preventDefault();
			items[0]?.focus();
		} else if (event.key === "End") {
			event.preventDefault();
			items[items.length - 1]?.focus();
		}
	}

	/** Tab hors du menu le ferme (sans voler le focus) ; un relatedTarget nul (clic dans le panneau) ne le ferme pas. */
	function onfocusout(event: FocusEvent): void {
		const next = event.relatedTarget as Node | null;
		if (open && next && !root?.contains(next)) open = false;
	}

	function onwindowclick(event: MouseEvent): void {
		if (open && !root?.contains(event.target as Node)) open = false;
	}
</script>

<svelte:window onclick={onwindowclick} />

<div class="menu" bind:this={root} {onkeydown} {onfocusout} role="presentation">
	<button
		bind:this={trigger}
		type="button"
		{id}
		class="trigger {variant}"
		aria-expanded={open}
		aria-controls="{id}-panel"
		aria-label={label}
		onclick={() => (open ? close(false) : void show())}
	>
		<Icon name={icon} size={variant === "fab" ? 28 : 22} />
	</button>
	{#if open}
		<div id="{id}-panel" class="panel {variant}" bind:this={panel}>
			{@render children(() => close())}
		</div>
	{/if}
</div>

<style>
	.menu {
		position: relative;
		flex-shrink: 0;
	}

	.trigger {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 44px;
		min-height: 44px;
		border: 1px solid transparent;
		background: transparent;
		color: var(--color-ink);
		border-radius: var(--radius-card);
		cursor: pointer;
		position: relative;
		z-index: 2;
	}

	.trigger.dots:hover,
	.trigger.dots[aria-expanded="true"] {
		background: var(--color-sunken);
		border-color: var(--color-border);
	}

	.trigger.fab {
		width: 56px;
		height: 56px;
		border-radius: 50%;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
	}

	.trigger.fab:hover,
	.trigger.fab[aria-expanded="true"] {
		background: var(--color-accent-dark);
	}

	.panel {
		position: absolute;
		z-index: 30;
		right: 0;
		top: calc(100% + 4px);
		min-width: 16rem;
		max-width: min(22rem, 92vw);
		background: var(--color-surface);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		padding: 0.35rem;
		box-shadow: 0 6px 20px rgba(0, 0, 0, 0.18);
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
	}

	.panel.fab {
		top: auto;
		bottom: calc(100% + 8px);
	}
</style>
