<script lang="ts">
	import { enhance } from "$app/forms";
	import { ROLE_CONSEQUENCES, ROLE_DESCRIPTIONS, ROLE_LABELS } from "$lib/roles";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();
	const error = $derived(form && "error" in form && form.error ? form.error : null);
	const lastAdmin = $derived(!!(form && "lastAdmin" in form && form.lastAdmin));
	const same = $derived(data.currentRole === data.requestedRole);
	const ficheHref = $derived(`/groupes/${data.groupId}/membres/${data.userId}#role`);
	const losesAdmin = $derived(data.self && data.currentRole === "ADMINISTRATEUR" && data.requestedRole !== "ADMINISTRATEUR");
</script>

<svelte:head>
	<title>Confirmer le rôle de {data.name} — {data.groupName} — Laccord</title>
</svelte:head>

<h1>Confirmer le changement de rôle</h1>

{#if error}
	<p class="field-error" role="alert">
		{error}
		{#if lastAdmin}
			<a class="standalone-link" href={`/groupes/${data.groupId}/parametres/transfert`}>Transférer l'administration</a>
		{/if}
	</p>
{/if}

{#if same}
	<p class="lead">{data.name} a déjà le rôle <strong>{ROLE_LABELS[data.requestedRole]}</strong> : rien ne changerait.</p>
	<p><a class="standalone-link" href={ficheHref}>Retour à la fiche de {data.name}</a></p>
{:else}
	<p class="lead">
		{#if data.self}Vous passeriez{:else}{data.name} passerait{/if} du rôle <strong>{ROLE_LABELS[data.currentRole]}</strong> au rôle
		<strong>{ROLE_LABELS[data.requestedRole]}</strong> dans le groupe <strong>{data.groupName}</strong>.
	</p>
	<section aria-labelledby="h-effet" class="effect">
		<h2 id="h-effet">Ce que change ce rôle</h2>
		<p><strong>{ROLE_LABELS[data.requestedRole]}</strong> : {ROLE_DESCRIPTIONS[data.requestedRole]}</p>
		<p>{ROLE_CONSEQUENCES[data.requestedRole]}</p>
		{#if losesAdmin}
			<p class="notice">Vous ne pourrez plus changer les rôles ni les paramètres du groupe. Un autre administrateur devra le faire.</p>
		{/if}
		<p class="reassure">Le changement est immédiat. Les contributions passées ne sont pas modifiées, et vous pourrez changer ce rôle de nouveau.</p>
	</section>

	<form method="post" use:enhance>
		<input type="hidden" name="role" value={data.requestedRole} />
		<button type="submit">Confirmer : rôle {ROLE_LABELS[data.requestedRole]} pour {data.name}</button>
		<a class="cancel" href={ficheHref}>Annuler, ne rien changer</a>
	</form>
{/if}

<style>
	.lead {
		max-width: 40em;
		overflow-wrap: break-word;
	}
	.effect {
		max-width: 40em;
		margin-top: 1rem;
	}
	h2 {
		font-size: 1.05rem;
		margin: 0 0 0.3rem;
	}
	.notice {
		border-left: 4px solid var(--color-warning-border);
		background: var(--color-warning-bg);
		padding: 0.5rem 0.8rem;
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
