<script lang="ts">
	import { enhance } from "$app/forms";
	import { keepFocus } from "$lib/keepFocus";
	import type { ActionData } from "./$types";

	let { form }: { form: ActionData } = $props();
	const error = $derived(form && "error" in form ? form.error : null);
</script>

<svelte:head>
	<title>Paramètres, aide — Laccord</title>
</svelte:head>

<h1>Aide</h1>

{#if error}
	<p class="field-error" role="alert">{error}</p>
{/if}

<section aria-labelledby="h-decouverte">
	<h2 id="h-decouverte">Revoir la découverte guidée</h2>
	<p>
		Laccord explique chaque fonction la première fois que vous la rencontrez, une seule fois. Si vous voulez revoir ces explications, elles seront
		de nouveau proposées.
	</p>
	{#if form && "reset" in form}
		<p class="confirmation" role="status" data-focus-fallback tabindex="-1">C'est fait : les explications seront de nouveau proposées au fil de votre navigation.</p>
	{/if}
	<form method="post" action="?/resetDiscovery" use:enhance={keepFocus}>
		<button type="submit">Revoir la découverte guidée</button>
	</form>
</section>

<section aria-labelledby="h-faq">
	<h2 id="h-faq">Questions fréquentes</h2>
	<details>
		<summary>Pourquoi mon nom change-t-il d'un groupe à l'autre ?</summary>
		<p>Dans Profil, vous pouvez choisir un nom différent par groupe (sauf si le groupe exige votre nom et votre prénom). Les administrateurs voient toujours votre nom principal.</p>
	</details>
	<details>
		<summary>Mon vote est-il vraiment secret ?</summary>
		<p>Oui : un vote n'est jamais relié à votre identité une fois le vote clos, et il ne figure pas dans la copie de vos données.</p>
	</details>
	<details>
		<summary>Comment supprimer mon compte ?</summary>
		<p>Paramètres, Mes données, « Supprimer mon compte ». Vous avez 30 jours pour annuler en vous reconnectant.</p>
	</details>
</section>

<section aria-labelledby="h-contact">
	<h2 id="h-contact">Contact</h2>
	<p>
		Le support par e-mail et le signalement d'un problème d'accessibilité ou d'un abus seront ouverts avec la déclaration d'accessibilité de la
		plateforme. En attendant, contactez l'administrateur de votre groupe.
	</p>
</section>

<style>
	section {
		margin-top: 1.75rem;
	}
	details {
		border: 1px solid var(--color-border);
		border-radius: 8px;
		padding: 0 0.9rem;
		margin: 0.5rem 0;
		background: var(--color-surface);
		max-width: 40em;
	}
	summary {
		min-height: 44px;
		display: flex;
		align-items: center;
		cursor: pointer;
		font-weight: 600;
	}
	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 6px;
		padding: 0.5rem 0.8rem;
	}
	.confirmation {
		color: var(--color-accent-dark);
		background: var(--color-tint);
		border: 1px solid var(--color-accent);
		border-radius: 6px;
		padding: 0.4rem 0.7rem;
		max-width: 36em;
	}
	button {
		min-height: 44px;
		padding: 0.4rem 1.1rem;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		border: none;
		border-radius: 6px;
		font-weight: 600;
		cursor: pointer;
	}
</style>
