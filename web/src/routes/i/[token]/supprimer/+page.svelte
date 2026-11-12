<script lang="ts">
	import { enhance } from "$app/forms";
	import { keepFocus } from "$lib/keepFocus";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();
	const error = $derived(form && "error" in form && form.error ? form.error : null);
</script>

<svelte:head>
	<title>Supprimer mes données — Laccord</title>
	<meta name="robots" content="noindex, nofollow" />
	<meta name="referrer" content="same-origin" />
</svelte:head>

<div class="confirm">
	<h1>Supprimer mes données ?</h1>
	<p>
		Votre adresse e-mail, votre nom et votre réponse seront effacés tout de suite. Ce lien ne fonctionnera plus et vous ne pourrez pas
		revenir en arrière. Seuls des totaux anonymes sont conservés.
	</p>
	{#if error}<p class="field-error" role="alert" tabindex="-1" data-focus-fallback>{error}</p>{/if}
	<form method="post" action="?/confirmer" use:enhance={keepFocus}>
		<button type="submit" class="danger">Oui, supprimer mes données</button>
		<a class="standalone-link" href="/i/{encodeURIComponent(data.token)}">Non, revenir à ma réponse</a>
	</form>
</div>

<style>
	.confirm {
		max-width: 36rem;
		margin: 0 auto;
		overflow-wrap: break-word;
	}

	form {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 1rem;
	}

	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 8px;
		padding: 0.6rem 0.9rem;
	}

	button.danger {
		min-height: 48px;
		padding: 0.4rem 1.1rem;
		border: 2px solid var(--color-error);
		border-radius: 10px;
		background: var(--color-surface);
		color: var(--color-error);
		font-weight: 700;
		cursor: pointer;
	}

	button.danger:hover {
		background: var(--color-error-bg);
	}
</style>
