<script lang="ts">
	import { enhance } from "$app/forms";
	import FormErrorFocus from "$lib/components/FormErrorFocus.svelte";
	import PageHead from "$lib/components/PageHead.svelte";
	import StatusMessage from "$lib/components/StatusMessage.svelte";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();
	const guard = createSubmitGuard();
</script>

<svelte:head>
	<title>Clore le débat · {data.sujetTitle} · Laccord</title>
</svelte:head>

<FormErrorFocus {form} />
<PageHead backHref="/sujets/{data.sujetId}" backLabel="Retour au sujet {data.sujetTitle}" title="Clore le débat" kicker={data.sujetTitle} />

<!-- Texte d'action grave conservé tel quel (hors plafond de mots). -->
<p class="lead">
	Génère automatiquement le compte rendu à partir des contributions actuelles, et fait passer le sujet en Relecture. Cette action est définitive.
</p>

<StatusMessage tone="error" message={form?.error} focusable nonce={form} />

<form method="post" class="add-form" use:enhance={(input) => guard.wrap()(input)}>
	<div class="actions">
		<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Clore le débat</button>
		<a class="btn ghost" href="/sujets/{data.sujetId}">Annuler</a>
	</div>
</form>

<style>
	.lead {
		max-width: 38em;
	}

	@media (max-width: 22rem) {
		.lead {
			font-size: 0.875rem;
		}
	}
</style>
