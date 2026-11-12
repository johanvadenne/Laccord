<script lang="ts">
	import { enhance } from "$app/forms";
	import AuthShell from "$lib/components/AuthShell.svelte";
	import StatusMessage from "$lib/components/StatusMessage.svelte";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();
	const guard = createSubmitGuard();
</script>

<svelte:head>
	<title>Confirmer la connexion · Laccord</title>
</svelte:head>

<AuthShell
	title="Confirmer la connexion"
	help={{
		id: "aide-confirmer",
		subject: "la confirmation",
		text: "Pour votre sécurité, la connexion n'a lieu qu'après votre confirmation. Un simple aperçu automatique du lien, par exemple par un antivirus de messagerie, ne vous connecte jamais.",
	}}
>
	{#if data.error}
		<StatusMessage message={data.error} tone="error" />
		<a class="btn secondary" href="/connexion">Retour à la connexion</a>
	{:else}
		<p class="who">Ce lien connecte <strong class="addr">{data.email}</strong>.</p>
		<form method="post" class="add-form" use:enhance={guard.wrap()}>
			<input type="hidden" name="token" value={data.token} />
			<StatusMessage message={form?.error} tone="error" id="confirm-error" nonce={form} />
			<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Me connecter</button>
		</form>
	{/if}
</AuthShell>

<style>
	.who {
		margin: 0;
	}

	.addr {
		overflow-wrap: anywhere;
	}
</style>
