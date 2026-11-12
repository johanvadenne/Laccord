<script lang="ts">
	import { plural } from "$lib/textHelpers";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<svelte:head>
	<title>Clore le projet — Laccord</title>
</svelte:head>

<h1>Clore le projet</h1>

	<p class="lead">
		Vous allez clore <strong>{data.project.name}</strong>. Un projet clos reste entièrement consultable, mais
		personne ne peut plus y contribuer, voter ou le modifier. Vous pourrez le rouvrir plus tard.
	</p>

	{#if data.unfinished.length > 0}
		<div class="warning" role="note">
			<p>
				<strong>Attention :</strong>
				{plural(data.unfinished.length, "sujet n'est pas terminé", "sujets ne sont pas terminés")}. Ils resteront affichés
				tels quels, en lecture seule, sans pouvoir avancer :
			</p>
			<ul>
				{#each data.unfinished as sujet (sujet.id)}
					<li>{sujet.title}</li>
				{/each}
			</ul>
		</div>
	{/if}

	{#if form?.error}<p class="field-error" role="alert">{form.error}</p>{/if}

	<form method="post">
		<button type="submit">Confirmer la clôture</button>
		<a class="cancel" href="/projets/{data.project.id}">Annuler</a>
	</form>

<style>
	.lead {
		max-width: 38em;
	}

	.warning {
		background: var(--color-warning-bg);
		border: 1px solid var(--color-warning-border);
		border-radius: 10px;
		padding: 0.75rem 1rem;
		max-width: 38em;
		margin: 1rem 0;
	}

	.warning ul {
		margin: 0.25rem 0 0;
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
