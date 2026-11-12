<script lang="ts">
	import AnnouncementForm from "$lib/components/AnnouncementForm.svelte";
	import type { AnnouncementFormValues } from "$lib/announcementForm";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const values = $derived<AnnouncementFormValues>(form && "values" in form && form.values ? form.values : data.initial);
	const error = $derived(form && "error" in form && form.error ? form.error : null);
	const field = $derived(form && "field" in form && (form.field === "titre" || form.field === "texte") ? form.field : null);
	const confirmUrgent = $derived(Boolean(form && "confirmUrgent" in form && form.confirmUrgent));
</script>

<svelte:head>
	<title>Une annonce · {data.group.name} · Laccord</title>
</svelte:head>

<h1>Une annonce</h1>

<AnnouncementForm
	{values}
	projects={data.projects}
	canUrgent={data.canUrgent}
	readDefaults={data.readDefaults}
	submitAction="?/publier"
	submitLabel={values.publish === "later" ? "Programmer" : "Publier"}
	cancelHref="/groupes/{data.group.id}?onglet=annonces"
	{error}
	{field}
	nonce={form}
	{confirmUrgent}
/>
