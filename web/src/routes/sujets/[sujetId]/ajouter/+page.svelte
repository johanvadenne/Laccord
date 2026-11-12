<script lang="ts">
	import ContribForm from "$lib/components/ContribForm.svelte";
	import ContribList from "$lib/components/ContribList.svelte";
	import FormErrorFocus from "$lib/components/FormErrorFocus.svelte";
	import PageHead from "$lib/components/PageHead.svelte";
	import { contribAction, toContribState } from "$lib/contribForm";
	import { CONTRIB_LABELS, contribHref } from "$lib/contribOptions";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	// Après un échec sans JavaScript, la page revient sur le formulaire du type fautif (le type vient de l'action).
	const failedKind = $derived(form && "kind" in form && typeof form.kind === "string" ? data.kinds.find((k) => k === form.kind) ?? null : null);
	const shown = $derived(failedKind ?? data.selected);
	const state = $derived(form ? toContribState(form) : null);
	const listHref = $derived(contribHref(data.sujetId, { onglet: data.onglet }));
</script>

<svelte:head>
	<title>Ajouter · {data.sujetTitle} · Laccord</title>
</svelte:head>

<FormErrorFocus {form} />
<PageHead
	backHref="/sujets/{data.sujetId}"
	backLabel="Retour au sujet {data.sujetTitle}"
	title={shown ? CONTRIB_LABELS[shown] : "Que voulez-vous ajouter ?"}
/>

{#if data.kinds.length === 0}
	<p class="status" role="status">Vous ne pouvez rien ajouter à ce sujet pour le moment.</p>
{:else if shown}
	<ContribForm
		kind={shown}
		form={state}
		action={contribAction(data.sujetId, shown)}
		cancelHref="/sujets/{data.sujetId}"
		anonymatMode={data.anonymatMode}
		members={data.members}
		backHref={data.rows.length > 1 ? listHref : undefined}
	/>
{:else}
	<ContribList rows={data.rows} />
{/if}

<style>
	.status {
		margin: 0;
		color: var(--color-ink-soft);
	}
</style>
