<script lang="ts">
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<svelte:head>
	<title>Quitter le groupe — Laccord</title>
</svelte:head>

<h1>Quitter le groupe</h1>

{#if !data.isMember}
	<p class="field-error" role="alert">Vous ne faites pas partie de ce groupe.</p>
	<p><a class="standalone-link" href="/groupes">Revenir à mes groupes</a></p>
{:else}
	<p class="lead">
		Voulez-vous vraiment quitter <strong>{data.groupName}</strong> ? Vous ne verrez plus ses projets ni ses sujets. Pour
		revenir, il faudra une nouvelle invitation, puis la validation d'un administrateur. Vos contributions passées restent visibles.
	</p>
	{#if data.isAdmin}
		<p class="hint">
			Vous êtes administrateur : si vous êtes le dernier, désignez d'abord un autre administrateur avant de partir.
		</p>
	{/if}

	{#if form?.error}
		<p class="field-error" role="alert">
			{form.error}
			{#if form.lastAdmin}
				<a class="standalone-link" href="/groupes/{data.groupId}/parametres/transfert">Désigner un autre administrateur</a>
			{/if}
		</p>
	{/if}

	<form method="post">
		<button type="submit">Oui, quitter le groupe</button>
		<a class="cancel" href="/groupes/{data.groupId}/parametres">Non, rester dans le groupe</a>
	</form>
{/if}

<style>
	.lead {
		max-width: 38em;
	}

	.hint {
		max-width: 38em;
		color: var(--color-ink-soft);
	}

	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 8px;
		padding: 0.6rem 0.9rem;
		max-width: 38em;
	}

	form {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
		align-items: center;
		margin-top: 1.25rem;
	}

	button {
		padding: 0.6rem 1.2rem;
		background: var(--color-danger);
		color: var(--color-on-danger);
		border: none;
		border-radius: 10px;
		font-weight: 600;
		cursor: pointer;
	}

	.cancel {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
	}
</style>
