<script lang="ts">
	import Icon from "./Icon.svelte";

	type IconName = "check" | "clock" | "alert" | "info" | "lock" | "megaphone" | "circle-check" | "minus" | "x";

	/** Puce d'état (design-system.md §3) : toujours une icône ET un mot, jamais la couleur seule. 14 px, demi-gras. */
	let { label, icon = "info", tone = "neutral" }: { label: string; icon?: IconName; tone?: "neutral" | "action" | "ok" | "warn" } = $props();
</script>

<span class="chip {tone}">
	<Icon name={icon} size={16} />
	<span>{label}</span>
</span>

<style>
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		min-height: 1.75rem;
		/* Serré : à 200 % sur 320 px, un mot de neuf lettres (« Événement ») doit tenir à côté de l'icône sans se couper. */
		padding: 0 0.5rem;
		max-width: 100%;
		border-radius: var(--radius-pill);
		font-size: var(--text-chip);
		font-weight: 600;
		background: var(--color-sunken);
		color: var(--color-ink);
	}

	.action {
		background: var(--color-action);
		color: var(--color-bubble-ink);
	}

	.ok {
		background: var(--color-ok-bg);
		color: var(--color-ok-ink);
	}

	.warn {
		background: var(--color-warning-bg);
		color: var(--color-warn-ink);
		box-shadow: inset 0 0 0 1px var(--color-warning-border);
	}
</style>
