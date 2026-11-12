<script lang="ts">
	import PublicLinksSection from "$lib/components/PublicLinksSection.svelte";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const scope = $derived(form && "scope" in form ? form.scope : null);
	const message = $derived(form && "message" in form && form.message ? form.message : null);
	const error = $derived(form && "error" in form && form.error ? form.error : null);
	const created = $derived(form && "created" in form && form.created ? form.created : null);
</script>

<svelte:head>
	<title>Partage — {data.annonce.titre} — {data.group.name} — Laccord</title>
</svelte:head>

<h1>Partager l'annonce</h1>
<p class="subject">« {data.annonce.titre} »</p>

<PublicLinksSection
	liens={data.liens}
	{created}
	message={scope === "liens" ? message : null}
	error={scope === "liens" ? error : null}
	minDate={data.minDate}
/>

<p><a class="standalone-link" href="/groupes/{data.group.id}/annonces/{data.annonce.id}">Retour à l'annonce</a></p>

<style>
	.subject {
		margin: 0 0 1rem;
		overflow-wrap: break-word;
		color: var(--color-ink-soft);
	}
</style>
