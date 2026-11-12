<script lang="ts">
	import { enhance } from "$app/forms";
	import { keepFocus } from "$lib/keepFocus";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const joined = $derived(form && "joined" in form && form.joined ? form : null);
	const error = $derived(form && "error" in form && form.error ? form.error : null);
	const statusText = $derived(
		joined?.statut === "ACTIF"
			? "Vous êtes déjà membre actif de ce groupe."
			: joined?.statut === "EN_ATTENTE"
				? "Votre demande est envoyée. Elle est en attente de validation par un administrateur du groupe."
				: joined
					? "Votre adhésion à ce groupe n'est pas active actuellement."
					: "",
	);
</script>

<svelte:head>
	<title>Rejoindre le groupe « {data.groupe} » — Laccord</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div class="join-page">
	<h1>Rejoindre le groupe « {data.groupe} »</h1>

	{#if joined}
		<p class="status" role="status" tabindex="-1" data-focus-fallback>{statusText}</p>
		<p><a class="standalone-link" href="/groupes">Voir mes groupes</a></p>
	{:else if !data.user}
		<p>Connectez-vous (ou créez votre compte) pour demander à rejoindre ce groupe. Vous reviendrez ensuite sur cette page.</p>
		<form method="post" action="?/connexion">
			<button type="submit">Se connecter pour rejoindre</button>
		</form>
	{:else}
		<p>Vous allez demander à rejoindre le groupe « {data.groupe} ». Un administrateur doit valider votre demande avant que vous puissiez participer.</p>
		{#if error}<p class="field-error" role="alert">{error}</p>{/if}
		<form method="post" action="?/rejoindre" use:enhance={keepFocus}>
			<button type="submit">Demander à rejoindre</button>
		</form>
	{/if}
</div>

<style>
	.join-page {
		max-width: 36rem;
		margin: 0 auto;
		overflow-wrap: break-word;
	}

	.status {
		background: var(--color-tint);
		border: 1px solid var(--color-accent);
		border-radius: 8px;
		padding: 0.75rem 1rem;
		font-weight: 600;
	}

	.status:empty {
		display: none;
	}

	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 8px;
		padding: 0.6rem 0.9rem;
	}

	button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 48px;
		padding: 0.4rem 1.1rem;
		border: 2px solid var(--color-accent-dark);
		border-radius: 10px;
		background: var(--color-accent-dark);
		color: var(--color-accent-contrast);
		font-weight: 700;
		text-decoration: none;
		cursor: pointer;
	}
</style>
