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
	<title>Rejoindre un groupe · Laccord</title>
</svelte:head>

<AuthShell
	title="Rejoindre un groupe"
	help={{
		id: "aide-rejoindre",
		subject: "l'invitation",
		text: "Collez le lien d'invitation reçu, ou seulement le code qui le termine. Une personne du groupe peut vous l'envoyer.",
	}}
>
	<form method="post" class="add-form" novalidate use:enhance={guard.wrap()}>
		<div class="field">
			<label class="lbl" for="invitation">Lien ou code</label>
			<input
				id="invitation"
				name="invitation"
				type="text"
				inputmode="url"
				autocomplete="off"
				autocapitalize="off"
				enterkeyhint="go"
				spellcheck="false"
				required
				value={form?.invitation ?? ""}
				aria-invalid={form?.error ? "true" : undefined}
				aria-describedby={form?.error ? "invitation-error" : undefined}
			/>
		</div>
		<StatusMessage message={form?.error} tone="error" id="invitation-error" nonce={form} />
		<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Continuer</button>
	</form>

	<a class="btn ghost small" href={data.signedIn ? "/groupes" : "/connexion"}>{data.signedIn ? "Annuler" : "Retour à la connexion"}</a>
</AuthShell>
