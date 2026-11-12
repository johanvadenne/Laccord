<script lang="ts">
	import { enhance } from "$app/forms";
	import { keepFocus } from "$lib/keepFocus";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();
	const error = $derived(form && "error" in form && form.error ? form.error : null);
</script>

<svelte:head>
	<title>Ne plus recevoir d'invitation — Laccord</title>
	<meta name="robots" content="noindex, nofollow" />
	<meta name="referrer" content="same-origin" />
</svelte:head>

<div class="optout">
	<h1>Ne plus recevoir d'invitation</h1>
	<p>
		Vous avez reçu une invitation sur Laccord. En confirmant, votre adresse e-mail ne pourra plus jamais recevoir d'invitation
		de Laccord (ni sous une variante de cette adresse), et vos données liées aux invitations déjà envoyées seront supprimées.
	</p>
	<p>Cette action est immédiate. Elle ne vous demande aucun compte.</p>
	{#if error}<p class="field-error" role="alert">{error}</p>{/if}
	<form method="post" action="?/confirmer" use:enhance={keepFocus}>
		<button type="submit">Ne plus jamais m'écrire</button>
	</form>
</div>

<style>
	.optout {
		max-width: 36rem;
		margin: 0 auto;
		overflow-wrap: break-word;
	}

	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 8px;
		padding: 0.6rem 0.9rem;
	}

	button {
		min-height: 48px;
		padding: 0.4rem 1.1rem;
		border: 2px solid var(--color-accent-dark);
		border-radius: 10px;
		background: var(--color-accent-dark);
		color: var(--color-accent-contrast);
		font-weight: 700;
		cursor: pointer;
	}
</style>
