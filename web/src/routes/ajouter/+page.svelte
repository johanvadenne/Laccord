<script lang="ts">
	import AddList from "$lib/components/AddList.svelte";
	import type { PageData } from "./$types";

	let { data }: { data: PageData } = $props();
</script>

<svelte:head>
	<title>Ajouter · Laccord</title>
</svelte:head>

{#if data.choose}
	<h1>Dans quel projet ?</h1>
	<ul class="plain">
		{#each data.choose as project (project.id)}
			<li><a class="pick" href="/projets/{project.id}/sujets/nouveau"><span data-ugc>{project.name}</span></a></li>
		{/each}
	</ul>
	<p><a class="standalone-link" href="/ajouter?groupe={data.group?.id}">Retour</a></p>
{:else}
	<h1>Que voulez-vous ajouter&nbsp;?</h1>
	<AddList rows={data.rows} />
{/if}

<style>
	.plain {
		list-style: none;
		margin: 0 0 var(--space-4);
		padding: 0;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		background: var(--color-surface);
		overflow: hidden;
	}

	.plain li + li {
		border-top: 1px solid var(--color-border);
	}

	.pick {
		display: flex;
		align-items: center;
		min-height: 56px;
		padding: var(--space-2) var(--space-4);
		font-weight: 600;
		overflow-wrap: break-word;
	}
</style>
