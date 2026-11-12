<script lang="ts">
	import { enhance } from "$app/forms";
	import { keepFocus } from "$lib/keepFocus";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();
	const exp = $derived(data.exportStatus);
	const error = $derived(form && "error" in form ? form.error : null);

	const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris" });
	const when = (iso: string | null) => (iso ? dateFormat.format(new Date(iso)) : "");
	const active = $derived(exp.state === "DEMANDEE" || exp.state === "EN_PREPARATION" || exp.state === "PRETE");
</script>

<svelte:head>
	<title>Paramètres, mes données — Laccord</title>
</svelte:head>

<h1>Mes données</h1>

{#if error}
	<p class="field-error" role="alert">{error}</p>
{/if}

<section aria-labelledby="h-copie">
	<h2 id="h-copie">Télécharger mes données</h2>
	<p>
		Vous pouvez demander une copie de vos données (profil, groupes, contributions, annonces, événements et sondages créés, inscriptions, réponses aux
		sondages nominatifs, préférences, connexions). Elle est préparée en arrière-plan et un lien de téléchargement vous est envoyé par e-mail,
		<strong>valable 7 jours</strong>.
	</p>
	<p class="hint">
		Les votes ne figurent pas dans cette copie : ils sont secrets et jamais reliés à votre identité. Elle ne contient aucune donnée d'autres personnes.
	</p>

	{#if form && "requested" in form}
		<p class="confirmation" role="status" data-focus-fallback tabindex="-1">Demande enregistrée : vous recevrez un e-mail dès que votre copie sera prête.</p>
	{/if}
	{#if form && "revoked" in form}
		<p class="confirmation" role="status" data-focus-fallback tabindex="-1">Demande révoquée : le lien ne fonctionne plus et le fichier est effacé.</p>
	{/if}

	{#if exp.state === "DEMANDEE" || exp.state === "EN_PREPARATION"}
		<p class="status" role="status">Votre copie est en cours de préparation (demandée le {when(exp.requestedAt)}). Vous recevrez un e-mail.</p>
	{:else if exp.state === "PRETE"}
		<p class="status" role="status">
			Votre copie est prête : le lien a été envoyé par e-mail. Il est valable jusqu'au {when(exp.expiresAt)} ({exp.downloadsLeft} téléchargement(s) restant(s)).
		</p>
	{:else if exp.state === "EXPIREE"}
		<p class="hint">Votre dernier lien a expiré. Vous pouvez demander une nouvelle copie.</p>
	{:else if exp.state === "ECHEC"}
		<p class="hint">La préparation de votre dernière copie a échoué. Vous pouvez refaire une demande.</p>
	{/if}

	<div class="row">
		{#if active && exp.id}
			<form method="post" action="?/revokeExport" use:enhance={keepFocus}>
				<input type="hidden" name="exportId" value={exp.id} />
				<button type="submit" class="secondary">Révoquer cette demande</button>
			</form>
		{:else}
			<form method="post" action="?/requestExport" use:enhance={keepFocus}>
				<button type="submit">Demander une copie de mes données</button>
			</form>
		{/if}
	</div>
	<p class="hint">Limites : une demande active à la fois et trois demandes par jour au plus.</p>
</section>

<section aria-labelledby="h-suppression" class="danger-zone">
	<h2 id="h-suppression">Supprimer mon compte</h2>
	<p>
		La suppression est définitive <strong>30 jours</strong> après la demande. D'ici là, il suffit de vous reconnecter pour l'annuler. Pensez à
		télécharger vos données avant.
	</p>
	<p><a class="button-link danger" href="/parametres/donnees/suppression">Supprimer mon compte…</a></p>
</section>

<style>
	section {
		margin-top: 1.75rem;
	}
	.danger-zone {
		border: 2px solid var(--color-danger);
		border-radius: 8px;
		padding: 0.75rem 1rem;
		background: var(--color-surface);
	}
	.hint {
		color: var(--color-ink-soft);
		max-width: 40em;
	}
	.status {
		border-left: 4px solid var(--color-accent);
		background: var(--color-tint);
		padding: 0.5rem 0.8rem;
		max-width: 40em;
	}
	.row {
		margin: 0.75rem 0;
	}
	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 6px;
		padding: 0.5rem 0.8rem;
	}
	.confirmation {
		color: var(--color-accent-dark);
		background: var(--color-tint);
		border: 1px solid var(--color-accent);
		border-radius: 6px;
		padding: 0.4rem 0.7rem;
		max-width: 36em;
	}
	button,
	.button-link {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		padding: 0.4rem 1.1rem;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		border: none;
		border-radius: 6px;
		font-weight: 600;
		text-decoration: none;
		cursor: pointer;
	}
	button.secondary {
		background: var(--color-surface);
		color: var(--color-ink);
		border: 1px solid var(--color-muted-border);
	}
	.button-link.danger {
		background: var(--color-danger);
		color: var(--color-on-danger);
	}
</style>
