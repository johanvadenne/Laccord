<script lang="ts">
	import Icon from "./Icon.svelte";

	/**
	 * Ligne de lien d'une liste de réglages (même gabarit qu'une section repliable : 56 px au moins, titre, valeur en texte, chevron).
	 * `tone="danger"` : ligne teintée danger avec icône d'alerte.
	 */
	let { href, title, value = null, tone = "normal" }: { href: string; title: string; value?: string | null; tone?: "normal" | "danger" } = $props();
</script>

<a class="row" class:danger={tone === "danger"} {href}>
	{#if tone === "danger"}<span class="warn" aria-hidden="true"><Icon name="triangle-alert" size={20} /></span>{/if}
	<span class="label">
		<span class="title">{title}</span>
		{#if value}<span class="value">{value}</span>{/if}
	</span>
	<span class="chev" aria-hidden="true"><Icon name="chevron-down" size={18} /></span>
</a>

<style>
	.row {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 56px;
		padding: var(--space-2) var(--space-3);
		border-bottom: 1px solid var(--color-border);
		background: var(--color-surface);
		color: var(--color-ink);
		text-decoration: none;
	}

	.row:hover {
		background: var(--color-sunken);
	}

	.row:focus-visible {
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
		transform: rotate(-90deg);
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

	.danger:hover {
		background: var(--color-danger-bg);
	}
</style>
