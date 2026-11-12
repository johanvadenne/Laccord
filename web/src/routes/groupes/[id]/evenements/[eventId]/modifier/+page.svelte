<script lang="ts">
	import EventForm from "$lib/components/EventForm.svelte";
	import { isEventFormValues } from "$lib/eventForm";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const values = $derived(form && "values" in form && isEventFormValues(form.values) ? form.values : data.initial);
	const error = $derived(form && "error" in form && form.error ? form.error : null);
</script>

<svelte:head>
	<title>Modifier {data.evenement.titre} — {data.group.name} — Laccord</title>
</svelte:head>

<h1>Modifier l'événement</h1>
<p class="lead">Un changement de date, d'heure ou de lieu prévient les personnes qui ont répondu « Je viens » ou « Peut-être », avec ce qui a changé.</p>

<EventForm
	{values}
	initial={data.initial}
	projects={data.projects}
	submitAction="?/enregistrer"
	submitLabel="Enregistrer les modifications"
	cancelHref="/groupes/{data.group.id}/evenements/{data.evenement.id}"
	{error}
	mode="modifier"
	lockProject
/>

<style>
	.lead {
		max-width: 38em;
		color: var(--color-ink-soft);
	}
</style>
