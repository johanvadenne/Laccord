<script lang="ts">
	import { enhance } from "$app/forms";
	import { keepFocus } from "$lib/keepFocus";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import Icon from "./Icon.svelte";

	// « J'ai lu » (R-1041). Un seul bouton, jamais remplacé par un autre élément : une fois la lecture confirmée il reste
	// à la même place (aria-disabled, donc toujours focalisable) et garde le focus. Le résultat est annoncé dans une
	// région `role="status"` qui existe dès le départ (une région ajoutée en même temps que son texte n'est pas lue).
	let {
		confirmed,
		message = null,
		error = null,
		action = "?/confirmerLecture",
	}: { confirmed: boolean; message?: string | null; error?: string | null; action?: string } = $props();
	// Double clic : le second envoi est annulé tant que le premier n'est pas traité.
	const guard = createSubmitGuard();
</script>

<form method="post" {action} use:enhance={(input) => guard.wrap(keepFocus)(input)} class="read">
	<!-- Même élément avant et après (le focus reste dessus) ; une fois la lecture confirmée il ne soumet plus rien. -->
	<button type={confirmed ? "button" : "submit"} class="read-button" class:done={confirmed} aria-disabled={confirmed ? "true" : undefined}>
		{#if confirmed}<Icon name="check" size={18} /> Lecture confirmée{:else}Confirmer ma lecture{/if}
	</button>
	<p class="read-status" role="status">{message ?? ""}</p>
	{#if error}<p class="read-error" role="alert">{error}</p>{/if}
</form>

<style>
	.read {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem;
	}

	.read-button {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		min-height: 48px;
		padding: 0.5rem 1.4rem;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		border: 2px solid var(--color-accent);
		border-radius: var(--radius-button);
		font-weight: 700;
		font-size: 1.05rem;
		cursor: pointer;
	}

	.read-button.done {
		background: var(--color-tint);
		color: var(--color-accent-dark);
		cursor: default;
	}

	.read-status {
		margin: 0;
		min-height: 1.5rem;
		font-weight: 600;
		color: var(--color-accent-dark);
	}

	.read-error {
		margin: 0;
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 8px;
		padding: 0.4rem 0.7rem;
	}
</style>
