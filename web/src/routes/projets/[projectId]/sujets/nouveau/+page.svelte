<script lang="ts">
	import { isProjectClosed } from "$lib/addOptions";
	import ReadOnlyBanner from "$lib/components/ReadOnlyBanner.svelte";
	import SujetForm from "$lib/components/SujetForm.svelte";
	import StatusMessage from "$lib/components/StatusMessage.svelte";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<svelte:head>
	<title>Proposer un sujet · Laccord</title>
</svelte:head>

<h1>Proposer un sujet</h1>

{#if data.forbidden || !data.project}
	<StatusMessage tone="error" message="Ce projet est introuvable, ou vous n'y avez pas accès." />
	<p><a class="standalone-link" href="/groupes">Revenir à mes groupes</a></p>
{:else if isProjectClosed(data.project) && data.project.closedAt}
	<ReadOnlyBanner closedAt={data.project.closedAt} projectHref="/projets/{data.project.id}" />
{:else}
	<p class="ctx">Dans <span data-ugc>{data.project.name}</span></p>
	<SujetForm {form} cancelHref="/projets/{data.project.id}" needsValidation={data.needsValidation} />
{/if}

<style>
	.ctx {
		margin: 0 0 var(--space-3);
		color: var(--color-ink-soft);
	}
</style>
