<script lang="ts">
	import type { Snippet } from "svelte";

	/**
	 * État vide chaleureux (design-system.md §3) : petit dessin décoratif (`aria-hidden`), UNE phrase qui invite, au plus un bouton.
	 * Le bouton est passé en snippet (lien ou formulaire) : le composant n'en impose pas la nature.
	 */
	let { message, action, messageEl = $bindable() }: { message: string; action?: Snippet; messageEl?: HTMLElement | undefined } = $props();
</script>

<div class="empty">
	<svg class="art" width="72" height="72" viewBox="0 0 72 72" fill="none" aria-hidden="true" focusable="false">
		<circle cx="36" cy="36" r="34" fill="var(--color-tint)" />
		<path d="M20 40h8l3 5h10l3-5h8" stroke="var(--color-accent)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
		<path d="M23 40 28 27h16l5 13v11a3 3 0 0 1-3 3H26a3 3 0 0 1-3-3V40Z" stroke="var(--color-accent)" stroke-width="3" stroke-linejoin="round" />
		<path d="m44 18 1.5 3.5L49 23l-3.5 1.5L44 28l-1.5-3.5L39 23l3.5-1.5L44 18Z" fill="var(--color-warning-border)" />
	</svg>
	<p class="message" tabindex="-1" bind:this={messageEl}>{message}</p>
	{#if action}<div class="action">{@render action()}</div>{/if}
</div>

<style>
	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: var(--space-3);
		padding: var(--space-6) var(--space-4);
		color: var(--color-ink);
	}

	.message:focus {
		outline: none;
	}

	.message {
		margin: 0;
		font-size: var(--text-body);
		max-width: 28rem;
	}
</style>
