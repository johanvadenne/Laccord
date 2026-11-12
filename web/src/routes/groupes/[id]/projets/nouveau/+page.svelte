<script lang="ts">
	import ProjectForm from "$lib/components/ProjectForm.svelte";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<svelte:head>
	<title>Créer un projet · {data.groupName} · Laccord</title>
</svelte:head>

<h1>Créer un projet</h1>
<p class="ctx">Dans <span data-ugc>{data.groupName}</span></p>

<ProjectForm {form} cancelHref="/groupes/{data.groupId}" />

<style>
	.ctx {
		margin: 0 0 var(--space-3);
		color: var(--color-ink-soft);
	}
</style>
