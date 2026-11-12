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
	<title>Bienvenue · Laccord</title>
</svelte:head>

<AuthShell
	title="Bienvenue"
	help={{ id: "aide-nom", subject: "votre nom", text: "C'est le nom que verront les autres membres de vos groupes. Vous pourrez le changer plus tard dans Mon compte." }}
>
	<form method="post" class="add-form" novalidate use:enhance={guard.wrap()}>
		{#if data.invite}<input type="hidden" name="invite" value={data.invite} />{/if}
		<div class="field">
			<label class="lbl" for="name">Votre nom</label>
			<input
				id="name"
				name="name"
				type="text"
				autocomplete="name"
				enterkeyhint="done"
				required
				maxlength="80"
				value={form?.name ?? data.suggestedName ?? ""}
				aria-describedby={form?.error ? "name-error" : undefined}
				aria-invalid={form?.error ? "true" : undefined}
			/>
		</div>
		<StatusMessage message={form?.error} tone="error" id="name-error" nonce={form} />
		<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Continuer</button>
	</form>
</AuthShell>
