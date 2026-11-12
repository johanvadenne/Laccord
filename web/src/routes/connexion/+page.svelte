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
	<title>Connexion · Laccord</title>
</svelte:head>

<AuthShell
	title="Connexion"
	help={{
		id: "aide-connexion",
		subject: "la connexion",
		text: "Nous vous envoyons un code à 6 chiffres et un lien de connexion. Aucun mot de passe n'est nécessaire. Si l'adresse est nouvelle, votre compte est créé à la première connexion.",
	}}
>
	{#if data.invitedGroupName}
		<p class="banner" role="status">Invitation : <strong data-ugc>{data.invitedGroupName}</strong></p>
	{:else if data.invitationError}
		<p class="banner warn" role="status">{data.invitationError}</p>
	{/if}

	<form method="post" class="add-form" novalidate use:enhance={guard.wrap()}>
		<input type="hidden" name="invite" value={data.invite ?? ""} />
		<div class="field">
			<label class="lbl" for="email">Adresse e-mail</label>
			<input
				id="email"
				name="email"
				type="email"
				autocomplete="email"
				enterkeyhint="send"
				required
				value={form?.email ?? ""}
				aria-invalid={form?.error ? "true" : undefined}
				aria-describedby={form?.error ? "email-error" : undefined}
			/>
		</div>
		<StatusMessage message={form?.error} tone="error" id="email-error" nonce={form} />
		<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Recevoir mon code</button>
	</form>

	<p class="legal">En continuant, vous acceptez les conditions d'utilisation et la politique de confidentialité.</p>
</AuthShell>

<style>
	.banner {
		margin: 0;
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--color-warning-border);
		border-left-width: 4px;
		border-radius: var(--radius-button);
		background: var(--color-warning-bg);
		overflow-wrap: break-word;
	}

	.banner.warn {
		border-color: var(--color-error);
		background: var(--color-error-bg);
	}

	.legal {
		margin: 0;
		color: var(--color-ink-soft);
		font-size: var(--text-small);
	}
</style>
