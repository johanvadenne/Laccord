<script lang="ts">
	import AnnouncementForm from "$lib/components/AnnouncementForm.svelte";
	import { announceTitle } from "$lib/announcements";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const values = $derived(form && "values" in form && form.values ? form.values : data.initial);
	const error = $derived(form && "error" in form && form.error ? form.error : null);
	const confirmUrgent = $derived(Boolean(form && "confirmUrgent" in form && form.confirmUrgent));
</script>

<svelte:head>
	<title>Modifier l'annonce — {data.group.name} — Laccord</title>
</svelte:head>

<h1>Modifier l'annonce</h1>
<p class="lead">{announceTitle(data.annonce.niveau, data.annonce.titre)}</p>

<AnnouncementForm
	{values}
	projects={data.projects}
	canUrgent={data.canUrgent}
	readDefaults={data.readDefaults}
	submitAction="?/enregistrer"
	submitLabel="Enregistrer les modifications"
	cancelHref="/groupes/{data.group.id}/annonces/{data.annonce.id}"
	{error}
	{confirmUrgent}
	allowSchedule={data.reschedulable}
	publishedNote={data.publishedNote}
	autoReadDefault={false}
/>

<style>
	.lead {
		color: var(--color-ink-soft);
		overflow-wrap: break-word;
	}
</style>
