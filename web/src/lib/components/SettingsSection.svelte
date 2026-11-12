<script lang="ts">
	import type { Snippet } from "svelte";
	import Icon from "./Icon.svelte";

	/**
	 * Section repliable des paramètres (design-system.md §3, tranche 22) : `<details>` natif (fonctionne sans JavaScript, état annoncé par le
	 * navigateur). Le résumé fait 56 px au moins et porte le titre ET la valeur courante en texte (« Anonymat · Nominatif »), pour que la
	 * personne la lise sans ouvrir. `open` est posé par le serveur après un succès ou une erreur. `tone="danger"` : ligne teintée danger,
	 * avec une icône d'alerte (jamais la couleur seule).
	 */
	let {
		id,
		title,
		value = null,
		open = false,
		tone = "normal",
		children,
	}: { id: string; title: string; value?: string | null; open?: boolean; tone?: "normal" | "danger"; children: Snippet } = $props();
</script>

<details class="sec" class:danger={tone === "danger"} {id} {open}>
	<summary>
		{#if tone === "danger"}<span class="warn" aria-hidden="true"><Icon name="triangle-alert" size={20} /></span>{/if}
		<span class="label">
			<span class="title">{title}</span>
			{#if value}<span class="value">{value}</span>{/if}
		</span>
		<span class="chev" aria-hidden="true"><Icon name="chevron-down" size={18} /></span>
	</summary>
	<div class="body">{@render children()}</div>
</details>

<style>
	.sec {
		border-bottom: 1px solid var(--color-border);
		background: var(--color-surface);
	}

	summary {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 56px;
		padding: var(--space-2) var(--space-3);
		cursor: pointer;
		list-style: none;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	summary:hover {
		background: var(--color-sunken);
	}

	summary:focus-visible {
		outline-offset: -3px;
	}

	.label {
		flex: 1 1 0;
		min-width: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 var(--space-2);
	}

	.title {
		font-weight: 600;
		overflow-wrap: break-word;
	}

	.value {
		color: var(--color-ink-soft);
		font-size: var(--text-small);
		overflow-wrap: break-word;
	}

	.value::before {
		content: "· ";
	}

	.chev {
		display: inline-flex;
		flex: 0 0 auto;
		color: var(--color-ink-soft);
		transition: transform 0.15s;
	}

	.sec[open] .chev {
		transform: rotate(180deg);
	}

	@media (prefers-reduced-motion: reduce) {
		.chev {
			transition: none;
		}
	}

	.warn {
		display: inline-flex;
		flex: 0 0 auto;
		color: var(--color-danger);
	}

	.danger {
		background: var(--color-danger-bg);
		color: var(--color-danger-ink);
	}

	.danger .value {
		color: var(--color-danger-ink);
	}

	.danger summary:hover {
		background: var(--color-danger-bg);
	}

	.body {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-2) var(--space-3) var(--space-4);
	}
</style>
