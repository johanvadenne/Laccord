<script lang="ts">
	import { enhance } from "$app/forms";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import Icon from "./Icon.svelte";

	/**
	 * « Votre avis pour l'instant » (design-system.md §3, choix Pour / Contre / Sans avis) : trois boutons larges de 64 px, icône + mot, l'état
	 * choisi est annoncé (`aria-pressed`) et visible sans la couleur (trait épais + coche). Un avis se modifie à tout moment pendant le débat.
	 * Même action serveur que l'ancien formulaire (`?/avis`).
	 */
	let { action, current, disabled = false, labelledBy = "h-block" }: { action: string; current: "POUR" | "CONTRE" | "SANS_AVIS" | null; disabled?: boolean; labelledBy?: string } = $props();

	const guard = createSubmitGuard();
	const OPTIONS = [
		{ value: "POUR", label: "Pour", icon: "check", tone: "pour" },
		{ value: "CONTRE", label: "Contre", icon: "x", tone: "contre" },
		{ value: "SANS_AVIS", label: "Sans avis", icon: "minus", tone: "neutral" },
	] as const;
</script>

<form method="post" {action} class="choices" role="group" aria-labelledby={labelledBy} use:enhance={(input) => guard.wrap(undefined, { keepFocus: true })(input)}>
	{#each OPTIONS as option (option.value)}
		<button
			type="submit"
			name="valeur"
			value={option.value}
			class="choice {option.tone}"
			aria-pressed={current === option.value}
			aria-disabled={guard.pending || disabled ? "true" : undefined}
		>
			<Icon name={option.icon} size={22} />
			<span>{option.label}</span>
		</button>
	{/each}
</form>

<style>
	.choices {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: var(--space-2);
	}

	.choice {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.25rem;
		min-height: 64px;
		padding: 0.35rem 0.25rem;
		border: 2px solid var(--color-muted-border);
		border-radius: var(--radius-button);
		background: var(--color-surface);
		color: var(--color-ink);
		font: inherit;
		font-weight: 600;
		cursor: pointer;
		overflow-wrap: break-word;
		text-align: center;
	}

	.choice.pour :global(svg) {
		color: var(--color-pour);
	}

	.choice.contre :global(svg) {
		color: var(--color-contre);
	}

	.choice:hover {
		background: var(--color-sunken);
	}

	.choice[aria-pressed="true"] {
		border: 4px solid var(--color-accent-dark);
		background: var(--color-tint);
		font-weight: 800;
	}

	@media (min-width: 30rem) {
		.choice {
			flex-direction: row;
			gap: 0.5rem;
		}
	}
</style>
