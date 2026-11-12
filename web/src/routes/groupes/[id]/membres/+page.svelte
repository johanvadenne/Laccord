<script lang="ts">
	import EmptyState from "$lib/components/EmptyState.svelte";
	import RequestsBanner from "$lib/components/RequestsBanner.svelte";
	import StatusMessage from "$lib/components/StatusMessage.svelte";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const message = $derived(form && "validated" in form ? "Demande acceptée." : form && "refused" in form ? "Demande refusée." : "");
</script>

<svelte:head>
	<title>Demandes d'adhésion · {data.groupName} · Laccord</title>
</svelte:head>

<h1>Demandes d'adhésion</h1>
<p class="ctx">Dans <span data-ugc>{data.groupName}</span></p>

{#if !data.isAdmin}
	<StatusMessage tone="error" message="Seul un administrateur actif de ce groupe peut traiter les demandes." />
{:else}
	<!-- Régions de résultat toujours présentes. -->
	<StatusMessage tone="success" {message} />
	<StatusMessage tone="error" message={form && "error" in form ? form.error : ""} />

	{#if data.requests.length === 0}
		<EmptyState message="Aucune demande à traiter pour le moment." />
	{:else}
		<RequestsBanner requests={data.requests} open accept="?/validate" refuse="?/refuse" afterEmptyId="retour-groupe" />
	{/if}
{/if}

<p><a id="retour-groupe" class="standalone-link" href="/groupes/{data.groupId}?onglet=membres">Retour aux membres</a></p>

<style>
	.ctx {
		margin: 0 0 var(--space-3);
		color: var(--color-ink-soft);
	}
</style>
