<script lang="ts">
	import MemberChoiceList from "$lib/components/MemberChoiceList.svelte";
	import type { PageData } from "./$types";

	let { data }: { data: PageData } = $props();
</script>

<svelte:head>
	<title>Transférer l'administration — {data.groupName} — Laccord</title>
</svelte:head>

<h1>Transférer l'administration</h1>
<p class="lead">
	Choisissez le membre qui devient administrateur de <strong>{data.groupName}</strong>. Vous verrez ce qui change avant de confirmer.
</p>

{#if data.otherAdmins > 0}
	<p class="hint">
		{data.otherAdmins === 1 ? "Un autre administrateur n'est pas proposé : il l'est déjà." : "D'autres administrateurs ne sont pas proposés : ils le sont déjà."}
		Pour vous retirer l'administration, changez votre rôle depuis votre fiche. Un administrateur suspendu n'est pas compté.
	</p>
{/if}

<MemberChoiceList groupId={data.groupId} groupName={data.groupName} members={data.candidates} error={data.error} />

<p><a class="standalone-link" href={`/groupes/${data.groupId}/parametres`}>Retour aux paramètres du groupe</a></p>

<style>
	.lead,
	.hint {
		max-width: 38em;
	}
	.hint {
		color: var(--color-ink-soft);
	}
</style>
