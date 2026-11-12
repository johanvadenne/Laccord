<script lang="ts">
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<svelte:head>
	<title>Rouvrir le projet — Laccord</title>
</svelte:head>

<h1>Rouvrir le projet</h1>

	<p class="lead">
		Vous allez rouvrir <strong>{data.project.name}</strong>. Les membres pourront de nouveau y contribuer et voter.
	</p>

	{#if form?.error}<p class="field-error" role="alert">{form.error}</p>{/if}

	<form method="post">
		<button type="submit">Confirmer la réouverture</button>
		<a class="cancel" href="/projets/{data.project.id}">Annuler</a>
	</form>

<style>
	.lead {
		max-width: 38em;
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
		background: var(--color-accent);
		color: var(--color-accent-contrast);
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
