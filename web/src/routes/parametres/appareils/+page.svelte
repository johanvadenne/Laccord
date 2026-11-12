<script lang="ts">
	import { tick } from "svelte";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const actionError = $derived(form && "error" in form ? form.error : null);
	const confirmed = $derived(form && "revoked" in form ? form.revoked === true : false);
	const target = $derived(data.sessions.find((s) => s.id === data.confirming) ?? null);

	let confirmHeading: HTMLHeadingElement | undefined = $state();

	// La confirmation s'ouvre par un lien : le focus va sur son titre pour que le clavier et le lecteur d'écran y arrivent.
	$effect(() => {
		if (data.confirming && confirmHeading) void tick().then(() => confirmHeading?.focus());
	});

	const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" });
	const when = (iso: string) => dateFormat.format(new Date(iso));
</script>

<svelte:head>
	<title>Mes appareils connectés — Laccord</title>
</svelte:head>

<h1>Sécurité : mes appareils connectés</h1>
<p class="hint">
	Chaque navigateur ou application connecté à votre compte apparaît ici. Déconnecter un appareil ferme sa session
	immédiatement. Si vous ne reconnaissez pas un appareil, déconnectez-le puis reconnectez-vous.
</p>

{#if actionError}
	<p class="field-error" role="alert">{actionError}</p>
{/if}
{#if confirmed}
	<p class="confirmation" role="status">Appareil déconnecté.</p>
{/if}

{#if data.confirming}
	<section class="confirm" aria-labelledby="h-confirm">
		<h2 id="h-confirm" tabindex="-1" bind:this={confirmHeading}>
			{#if target}
				Déconnecter « {target.device} » ?
			{:else}
				Déconnecter tous les appareils ?
			{/if}
		</h2>
		<p>
			{#if target?.current}
				C'est l'appareil que vous utilisez : vous serez renvoyé vers la page de connexion.
			{:else if target}
				Sa session sera fermée tout de suite ; il faudra se reconnecter sur cet appareil.
			{:else}
				Toutes les sessions seront fermées, y compris celle-ci : vous serez renvoyé vers la page de connexion.
			{/if}
		</p>
		<div class="actions">
			{#if target}
				<form method="post" action="?/revoke">
					<input type="hidden" name="sessionId" value={target.id} />
					<button type="submit" class="danger">Confirmer la déconnexion</button>
				</form>
			{:else}
				<form method="post" action="?/revokeAll">
					<button type="submit" class="danger">Confirmer : tout déconnecter</button>
				</form>
			{/if}
			<a class="standalone-link" href="/parametres/appareils">Annuler</a>
		</div>
	</section>
{/if}

<section aria-labelledby="h-liste">
	<h2 id="h-liste">Sessions actives</h2>
	{#if data.sessions.length === 0}
		<p class="hint">Aucune session active.</p>
	{:else}
		<div class="table-wrap">
			<table>
				<caption class="visually-hidden">Appareils connectés à votre compte</caption>
				<thead>
					<tr>
						<th scope="col">Appareil</th>
						<th scope="col">Dernière activité</th>
						<th scope="col">Connecté depuis</th>
						<th scope="col"><span class="visually-hidden">Action</span></th>
					</tr>
				</thead>
				<tbody>
					{#each data.sessions as session (session.id)}
						<tr>
							<th scope="row">
								{session.device}
								{#if session.current}<span class="badge">cet appareil</span>{/if}
							</th>
							<td data-label="Dernière activité"><time datetime={session.lastSeenAt}>{when(session.lastSeenAt)}</time></td>
							<td data-label="Connecté depuis"><time datetime={session.createdAt}>{when(session.createdAt)}</time></td>
							<td data-label="Action">
								<a
									class="button-link"
									href={`/parametres/appareils?confirmer=${encodeURIComponent(session.id)}`}
									aria-label={`Déconnecter ${session.device}${session.current ? " (cet appareil)" : ""}, dernière activité ${when(session.lastSeenAt)}`}
								>
									Déconnecter
								</a>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<p>
			<a class="button-link" href="/parametres/appareils?confirmer=tous">Déconnecter tous les appareils</a>
		</p>
	{/if}
</section>

<style>
	.hint {
		color: var(--color-ink-soft);
		max-width: 40em;
	}
	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 6px;
		padding: 0.6rem 0.9rem;
		max-width: 36em;
	}
	.confirmation {
		color: var(--color-accent-dark);
		background: var(--color-tint);
		border: 1px solid var(--color-accent);
		border-radius: 6px;
		padding: 0.4rem 0.7rem;
		max-width: 36em;
	}
	section {
		margin-top: 2rem;
	}
	.confirm {
		border: 2px solid var(--color-error);
		border-radius: 8px;
		padding: 0.8rem 1rem;
		background: var(--color-surface);
		max-width: 36em;
	}
	.confirm h2 {
		margin-top: 0;
	}
	.actions {
		display: flex;
		gap: 1rem;
		align-items: center;
		flex-wrap: wrap;
	}
	.table-wrap {
		overflow-x: auto;
		/* Contient les éléments positionnés (texte masqué visuellement) : sans cela ils échappent au défilement du tableau et élargissent la page. */
		position: relative;
	}
	table {
		border-collapse: collapse;
		width: 100%;
		min-width: 30em;
	}
	th,
	td {
		text-align: left;
		padding: 0.6rem 0.7rem;
		border-bottom: 1px solid var(--color-border);
		vertical-align: middle;
	}
	thead th {
		font-size: 0.9rem;
		color: var(--color-ink-soft);
		white-space: nowrap;
	}
	/* Petit ecran OU texte agrandi (les media queries en em suivent la taille du texte du navigateur) : le tableau s'EMPILE, une carte par appareil,
	   sans defilement horizontal ni mot coupe. Les en-tetes restent lus par les lecteurs d'ecran (masques visuellement seulement). */
	@media (max-width: 48em) {
		.table-wrap {
			overflow-x: visible;
		}
		table {
			min-width: 0;
			display: block;
		}
		thead {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip: rect(0 0 0 0);
		}
		tbody,
		tr {
			display: block;
		}
		tr {
			border: 1px solid var(--color-border);
			border-radius: 8px;
			padding: 0.4rem 0.75rem;
			margin-bottom: 0.75rem;
			background: var(--color-surface);
		}
		th,
		td {
			display: block;
			border-bottom: none;
			padding: 0.3rem 0;
			overflow-wrap: break-word;
		}
		td[data-label]::before {
			content: attr(data-label) " : ";
			font-weight: 600;
			color: var(--color-ink-soft);
		}
		td[data-label="Action"]::before {
			content: none;
		}
		a.button-link,
		button {
			white-space: normal;
			overflow-wrap: break-word;
			text-align: left;
			max-width: 100%;
			box-sizing: border-box;
		}
	}
	.badge {
		display: inline-block;
		margin-left: 0.4rem;
		padding: 0.05rem 0.45rem;
		font-size: 0.8rem;
		font-weight: 600;
		border: 1px solid var(--color-accent-dark);
		color: var(--color-accent-dark);
		border-radius: 999px;
	}
	.button-link,
	button {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		min-width: 44px;
		padding: 0.4rem 0.9rem;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		border: none;
		border-radius: 6px;
		font-weight: 600;
		text-decoration: none;
		white-space: nowrap;
		cursor: pointer;
		font-family: inherit;
		font-size: 1rem;
	}
	button.danger {
		background: var(--color-danger);
		color: var(--color-on-danger);
	}
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
</style>
