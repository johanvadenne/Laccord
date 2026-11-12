<script lang="ts">
	import InviteForm from "$lib/components/InviteForm.svelte";
	import StatusMessage from "$lib/components/StatusMessage.svelte";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<svelte:head>
	<title>Inviter des membres · {data.groupName} · Laccord</title>
</svelte:head>

<h1>Inviter des membres</h1>
<p class="ctx">Dans <span data-ugc>{data.groupName}</span></p>

{#if !data.isAdmin}
	<StatusMessage tone="error" message="Seul un administrateur actif de ce groupe peut inviter." />
{:else}
	{#if data.listFailed}
		<StatusMessage tone="warning" message="Les liens existants ne peuvent pas être lus pour le moment." />
	{/if}
	<InviteForm invitations={data.invitations} {form} />
{/if}

<p><a class="standalone-link" href="/groupes/{data.groupId}">Retour au groupe</a></p>

<style>
	.ctx {
		margin: 0 0 var(--space-3);
		color: var(--color-ink-soft);
	}
</style>
