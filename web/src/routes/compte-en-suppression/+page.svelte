<script lang="ts">
	import { enhance } from "$app/forms";
	import AuthShell from "$lib/components/AuthShell.svelte";
	import StatusMessage from "$lib/components/StatusMessage.svelte";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();
	const guard = createSubmitGuard();
	const error = $derived(form && "error" in form ? form.error : null);
	const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "full", timeStyle: "short", timeZone: "Europe/Paris" });
	const scheduled = $derived(dateFormat.format(new Date(data.suppression.scheduledFor)));
</script>

<svelte:head>
	<title>Suppression en cours · Laccord</title>
</svelte:head>

<AuthShell title="La suppression de votre compte est en cours" wide>
	<p class="status" role="status">
		Votre compte sera supprimé définitivement le <strong>{scheduled}</strong> (heure de Paris). Jusque-là, il est désactivé : vous ne pouvez
		que l'annuler.
	</p>
	<p class="consequence">
		Après cette date, la suppression est irréversible : vos contributions restent sous « Ancien membre », le reste de vos données est effacé. Les
		sauvegardes antérieures conservent vos données jusqu'à leur rotation (7 jours).
	</p>

	<StatusMessage message={error} tone="error" id="cancel-error" nonce={form} />

	<form method="post" action="?/cancel" use:enhance={guard.wrap()}>
		<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Annuler la suppression</button>
	</form>

	<form method="post" action="/deconnexion">
		<button type="submit" class="btn secondary">Me déconnecter</button>
	</form>
</AuthShell>

<style>
	.status {
		margin: 0;
		border-left: 4px solid var(--color-warning-border);
		background: var(--color-warning-bg);
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-button);
	}

	.consequence {
		margin: 0;
	}

	form {
		margin: 0;
	}

	form .btn {
		width: 100%;
	}
</style>
