<script lang="ts">
	import EventForm from "$lib/components/EventForm.svelte";
	import { isEventFormValues } from "$lib/eventForm";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const values = $derived(form && "values" in form && isEventFormValues(form.values) ? form.values : data.initial);
	const error = $derived(form && "error" in form && form.error ? form.error : null);
	const field = $derived(form && "field" in form && (form.field === "titre" || form.field === "startsDate" || form.field === "lieu") ? form.field : null);
	const title = $derived(data.mode === "proposer" ? "Proposer un événement" : "Un événement");
</script>

<svelte:head>
	<title>{title} · {data.group.name} · Laccord</title>
</svelte:head>

<h1>{title}</h1>

<EventForm
	{values}
	projects={data.projects}
	submitAction="?/enregistrer"
	submitLabel={data.mode === "proposer" ? "Proposer" : "Ajouter à l'agenda"}
	cancelHref="/groupes/{data.group.id}?onglet=agenda"
	{error}
	{field}
	nonce={form}
	mode={data.mode}
/>
