<script lang="ts">
	import { enhance } from "$app/forms";
	import type { ActionData, PageData } from "./$types";

	let { form }: { data: PageData; form: ActionData } = $props();
	const error = $derived(form && "error" in form ? form.error : null);
	const blockingGroups = $derived(form && "groups" in form && Array.isArray(form.groups) ? form.groups : []);
</script>

<svelte:head>
	<title>Supprimer mon compte — Laccord</title>
</svelte:head>

<h1>Supprimer mon compte</h1>

<p class="lead">Lisez ce qui se passe avant de confirmer. Rien n'est supprimé tout de suite : vous avez 30 jours pour changer d'avis.</p>

<section aria-labelledby="h-consequences">
	<h2 id="h-consequences">Ce que devient votre compte</h2>
	<ul>
		<li><strong>Tout de suite</strong> : votre compte est désactivé et vos autres appareils sont déconnectés. En vous reconnectant, vous pourrez annuler la suppression.</li>
		<li><strong>Après 30 jours</strong> : votre adresse e-mail, votre nom, vos appareils, vos préférences et vos copies de données sont supprimés. Votre adresse peut ensuite être réutilisée.</li>
		<li><strong>Vos contributions</strong> (arguments, réponses, solutions…) restent visibles sous le nom « Ancien membre » : plus rien ne permet de les relier à vous.</li>
		<li><strong>Vos votes</strong> restent comptés dans les totaux. Ils sont secrets et n'ont jamais été reliés à votre identité.</li>
		<li><strong>Les textes que vous avez écrits</strong> (arguments, réponses, notes) sont conservés tels quels : si vous avez écrit votre nom dans un texte, il y reste.</li>
		<li><strong>Vos réponses aux sondages nominatifs</strong> sont anonymisées.</li>
		<li><strong>Vos inscriptions aux événements à venir</strong> sont supprimées (la liste d'attente avance). Vos responsabilités de tâches sont retirées et les organisateurs sont prévenus.</li>
		<li><strong>Vos groupes</strong> : vous en sortez. Si vous êtes le seul administrateur d'un groupe qui a d'autres membres, désignez d'abord un autre administrateur.</li>
	</ul>
	<p class="warning">
		<strong>Sauvegardes et irréversibilité.</strong> Une fois les 30 jours écoulés, la suppression est irréversible. Les sauvegardes réalisées avant la
		suppression conservent vos données jusqu'à leur rotation (7 jours), puis elles disparaissent aussi.
	</p>
	<p>Avant de continuer, vous pouvez <a href="/parametres/donnees">télécharger une copie de vos données</a>.</p>
</section>

<section aria-labelledby="h-confirmer">
	<h2 id="h-confirmer">Confirmer</h2>
	{#if error}
		<div class="field-error" role="alert">
			<p>{error}</p>
			{#if blockingGroups.length > 0}
				<ul class="blocking">
					{#each blockingGroups as group (group.id)}
						<li><a class="standalone-link" href="/groupes/{group.id}/parametres/transfert">Désigner un autre administrateur pour « {group.name} »</a></li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}
	<form method="post" action="?/delete" use:enhance>
		<label for="confirmation">Retapez votre adresse e-mail, ou le mot SUPPRIMER <span class="req">(obligatoire)</span></label>
		<input id="confirmation" name="confirmation" type="text" required autocomplete="off" autocapitalize="off" spellcheck="false" aria-invalid={error ? "true" : undefined} />
		<div class="row">
			<button type="submit" class="danger">Supprimer mon compte dans 30 jours</button>
			<a class="standalone-link" href="/parametres/donnees">Annuler, garder mon compte</a>
		</div>
	</form>
</section>

<style>
	section {
		margin-top: 1.5rem;
	}
	.lead {
		max-width: 40em;
	}
	ul {
		max-width: 44em;
		padding-left: 1.2rem;
	}
	li {
		margin: 0.4rem 0;
	}
	.warning {
		border-left: 4px solid var(--color-warning-border);
		background: var(--color-warning-bg);
		padding: 0.6rem 0.9rem;
		max-width: 44em;
	}
	form {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		max-width: 30em;
	}
	input {
		padding: 0.5rem 0.65rem;
		border: 1px solid var(--color-muted-border);
		border-radius: 6px;
		background: var(--color-surface);
		color: var(--color-ink);
		font: inherit;
	}
	.blocking {
		margin: 0.4rem 0 0;
		padding-left: 1.2rem;
	}
	.req {
		font-weight: 400;
		color: var(--color-ink-soft);
	}
	.row {
		display: flex;
		gap: 1rem;
		align-items: center;
		flex-wrap: wrap;
	}
	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 6px;
		padding: 0.5rem 0.8rem;
		max-width: 44em;
	}
	button.danger {
		min-height: 44px;
		padding: 0.4rem 1.1rem;
		background: var(--color-danger);
		color: var(--color-on-danger);
		border: none;
		border-radius: 6px;
		font-weight: 700;
		cursor: pointer;
	}
</style>
