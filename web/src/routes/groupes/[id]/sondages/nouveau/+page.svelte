<script lang="ts">
	import PollForm from "$lib/components/PollForm.svelte";
	import { isPollFormValues } from "$lib/pollForm";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	// En cas d'erreur, le formulaire est rendu avec ce que la personne avait saisi.
	const values = $derived(form && "values" in form && isPollFormValues(form.values) ? form.values : data.initial);
	const error = $derived(form && "error" in form && form.error ? form.error : null);
	const field = $derived(form && "field" in form && (form.field === "question" || form.field === "option") ? form.field : null);
</script>

<svelte:head>
	<title>Un sondage · {data.group.name} · Laccord</title>
</svelte:head>

<h1>Un sondage</h1>

<PollForm {values} projects={data.projects} cancelHref="/groupes/{data.group.id}?onglet=agenda&vue=sondages" {error} {field} nonce={form} defaultDays={data.defaultDays} anonMin={data.anonMin} />
