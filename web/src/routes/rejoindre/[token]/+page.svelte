<script lang="ts">
	import { enhance } from "$app/forms";
	import AuthShell from "$lib/components/AuthShell.svelte";
	import StatusMessage from "$lib/components/StatusMessage.svelte";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();
	const guard = createSubmitGuard();
	const error = $derived(form && "error" in form ? form.error : null);
	const joined = $derived(Boolean(form && "joined" in form && form.joined));
	const membershipMessage = $derived(
		data.existingMembership
			? data.existingMembership.status === "EN_ATTENTE"
				? "Votre demande attend la validation d'un administrateur."
				: data.existingMembership.status === "ACTIF"
					? "Vous êtes déjà membre de ce groupe."
					: "Votre adhésion à ce groupe n'est pas active."
			: null,
	);
</script>

<svelte:head>
	<title>Rejoindre un groupe · Laccord</title>
</svelte:head>

<AuthShell title="Rejoindre un groupe">
	{#if data.invalid}
		<StatusMessage message={data.invalid} tone="error" />
		<a class="btn secondary" href="/connexion">Retour à la connexion</a>
	{:else}
		<p class="group" data-ugc>{data.groupName}</p>

		{#if joined}
			<StatusMessage message="Votre demande est envoyée. Un administrateur doit la valider." tone="success" />
			<a class="btn" href="/groupes">Voir mes groupes</a>
		{:else if membershipMessage}
			<StatusMessage message={membershipMessage} tone="info" />
			<a class="btn" href="/groupes">Voir mes groupes</a>
		{:else if data.user}
			<form method="post" class="add-form" use:enhance={guard.wrap()}>
				<StatusMessage message={error} tone="error" id="join-error" nonce={form} />
				<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Demander à rejoindre</button>
			</form>
		{:else}
			<a class="btn" href="/connexion?invite={data.token}">Me connecter</a>
		{/if}
	{/if}
</AuthShell>

<style>
	.group {
		margin: 0;
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		background: var(--color-surface);
		font-size: var(--text-section);
		font-weight: 700;
		overflow-wrap: break-word;
	}
</style>
