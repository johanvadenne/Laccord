<script lang="ts">
	import { enhance } from "$app/forms";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();
	const error = $derived(form && "error" in form && form.error ? form.error : null);
</script>

<svelte:head>
	<title>Confirmer le transfert de l'administration — {data.groupName} — Laccord</title>
</svelte:head>

<h1>Confirmer le transfert de l'administration</h1>

{#if error}
	<p class="field-error" role="alert">{error}</p>
{/if}

<section aria-labelledby="h-effets" class="effects">
	<h2 id="h-effets">Ce qui va se passer dans {data.groupName}</h2>
	<ul>
		<li>Vous deviendrez <strong>modérateur</strong>.</li>
		<li><strong>{data.targetName}</strong> sera <strong>administrateur</strong>.</li>
		<li>Vous ne pourrez plus changer les rôles ni les paramètres du groupe. {data.targetName} pourra de nouveau vous nommer administrateur.</li>
	</ul>
	<p class="reassure">Le changement est immédiat. Vos contributions passées ne sont pas modifiées. Ensuite, vous pourrez quitter le groupe ou supprimer votre compte.</p>
</section>

<form method="post" use:enhance>
	<input type="hidden" name="userId" value={data.targetUserId} />
	<button type="submit">Confirmer : transférer l'administration à {data.targetName}</button>
	<a class="cancel" href={`/groupes/${data.groupId}/parametres/transfert`}>Annuler, choisir une autre personne</a>
</form>

<style>
	.effects {
		max-width: 40em;
	}
	h2 {
		font-size: 1.05rem;
		margin: 0 0 0.3rem;
	}
	li {
		margin: 0.35rem 0;
		overflow-wrap: break-word;
	}
	.reassure {
		color: var(--color-ink-soft);
	}
	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 6px;
		padding: 0.5rem 0.8rem;
		max-width: 40em;
	}
	form {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
		align-items: center;
		margin-top: 1.25rem;
	}
	button {
		min-height: 44px;
		padding: 0.4rem 1.1rem;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		border: none;
		border-radius: 6px;
		font-weight: 700;
		cursor: pointer;
		overflow-wrap: break-word;
	}
	.cancel {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
	}
</style>
