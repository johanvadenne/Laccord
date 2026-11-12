<script lang="ts">
	import { enhance } from "$app/forms";
	import { tick } from "svelte";
	import EventResponseButtons from "$lib/components/EventResponseButtons.svelte";
	import Icon from "$lib/components/Icon.svelte";
	import MemberLink from "$lib/components/MemberLink.svelte";
	import MenuDetails from "$lib/components/MenuDetails.svelte";
	import PageHead from "$lib/components/PageHead.svelte";
	import StatusChip from "$lib/components/StatusChip.svelte";
	import StatusMessage from "$lib/components/StatusMessage.svelte";
	import { formatEventDay, formatEventHour, formatEventWhen, participantsText, placesText, STATUS_LABELS } from "$lib/events";
	import { keepFocus } from "$lib/keepFocus";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const e = $derived(data.evenement);
	const scope = $derived(form && "scope" in form ? form.scope : null);
	const message = $derived(form && "message" in form && form.message ? form.message : null);
	const error = $derived(form && "error" in form && form.error ? form.error : null);
	const placesLine = $derived(placesText(e));
	const reference = $derived(new Date(data.now));
	const manageMenu = $derived(e.canEdit || e.canCancel || e.canWithdraw);
	const participantsTotal = $derived(e.totaux.vient + e.totaux.peutEtre);
	const agendaHref = $derived(`/groupes/${data.group.id}?onglet=agenda`);
	const decideGuard = createSubmitGuard();
	const refuseGuard = createSubmitGuard();
	const cancelGuard = createSubmitGuard();
	const withdrawGuard = createSubmitGuard();
	const removeGuard = createSubmitGuard();

	// Une action de gestion (annuler, valider, refuser) retire parfois le bouton qui avait le focus : il serait perdu sur <body>.
	// Dans ce cas, le focus va sur le message de résultat (jamais volé si le focus est déjà sur un contrôle de la page).
	let gestionStatus: HTMLElement | undefined = $state();
	$effect(() => {
		if (scope === "gestion" && (message || error)) {
			void tick().then(() => {
				const active = document.activeElement;
				if (!active || active === document.body || !active.isConnected) gestionStatus?.focus({ preventScroll: true });
			});
		}
	});

	// Après la redirection qui suit une modification, le focus va sur le message de confirmation.
	let notice: HTMLElement | undefined = $state();
	$effect(() => {
		if (data.created || data.proposed || data.modified) notice?.focus({ preventScroll: true });
	});
</script>

<svelte:head>
	<title>{e.titre} · {data.group.name} · Laccord</title>
</svelte:head>

{#snippet removeButton(userId: string, label: string)}
	{#if e.canRemoveResponses}
		<form class="inline-form" method="post" action="?/retirerReponse" use:enhance={(input) => removeGuard.wrap(keepFocus)(input)}>
			<input type="hidden" name="userId" value={userId} />
			<button type="submit" class="secondary small" aria-label={label}>Retirer</button>
		</form>
	{/if}
{/snippet}

<PageHead backHref={data.confirmCancel ? `/groupes/${data.group.id}/evenements/${e.id}` : agendaHref} backLabel={data.confirmCancel ? "Retour à l'événement" : "Retour à l'agenda"} title={e.titre} ugc>
	{#snippet actions()}
		{#if manageMenu && !data.confirmCancel}
			<MenuDetails id="event-menu" label="Plus d'actions pour l'événement" align="right" summaryClass="more-button">
				{#snippet summary()}<Icon name="ellipsis" size={22} />{/snippet}
				{#snippet children(close)}
					{#if e.canEdit}<a href="/groupes/{data.group.id}/evenements/{e.id}/modifier" onclick={close}>Modifier</a>{/if}
					{#if e.canEdit && e.statut === "PUBLIE"}<a href="/groupes/{data.group.id}/evenements/{e.id}/invites" onclick={close}>Invités extérieurs</a>{/if}
					{#if e.canCancel}<a href="?annuler=1" onclick={close}>Annuler l'événement</a>{/if}
					{#if e.canWithdraw}
						<form method="post" action="?/retirer" use:enhance={(input) => withdrawGuard.wrap(keepFocus)(input)}>
							<button type="submit" onclick={close}>Retirer ma proposition</button>
						</form>
					{/if}
				{/snippet}
			</MenuDetails>
		{/if}
	{/snippet}
</PageHead>

{#if data.confirmCancel}
	<!-- Annuler l'événement : confirmation (texte conservé), vue rendue par le serveur (sans JavaScript aussi). -->
	<section class="confirm" aria-labelledby="h-annuler">
		<h2 id="h-annuler"><Icon name="octagon-alert" size={22} /> Annuler l'événement</h2>
		<p>L'événement reste visible dans l'agenda avec la mention « Annulé » ; les participants sont prévenus et ne peuvent plus répondre.</p>
		<form method="post" action="?/annuler" class="add-form" use:enhance={(input) => cancelGuard.wrap()(input)}>
			<div class="field">
				<label class="lbl" for="annul-motif">Motif (facultatif)</label>
				<textarea id="annul-motif" name="motif" rows="3" maxlength="500"></textarea>
			</div>
			<div class="actions">
				<button type="submit" class="btn danger" aria-disabled={cancelGuard.pending ? "true" : undefined}>Confirmer l'annulation</button>
				<a class="btn ghost" href="/groupes/{data.group.id}/evenements/{e.id}">Annuler</a>
			</div>
		</form>
		<StatusMessage tone="error" message={scope === "gestion" ? error : null} nonce={form} />
	</section>
{:else}
	<p class="line">
		{#if e.statutAffiche !== "A_VENIR"}<StatusChip label={STATUS_LABELS[e.statutAffiche]} icon={e.statutAffiche === "EN_ATTENTE_VALIDATION" ? "clock" : "x"} tone={e.statutAffiche === "EN_ATTENTE_VALIDATION" ? "action" : "warn"} />{/if}
		{#if e.complet && e.statutAffiche === "A_VENIR"}<StatusChip label="Complet" icon="lock" tone="warn" />{/if}
		{#if e.maReponse?.reponse === "EN_ATTENTE"}<StatusChip label="Liste d'attente" icon="clock" />{/if}
	</p>

	<p class="when">
		<time datetime={e.startsAt}>{formatEventWhen(e.startsAt, e.endsAt, reference)}</time>{#if e.lieu}{" · "}<span data-ugc>{e.lieu}</span>{/if}
	</p>
	{#if e.lieu && e.itineraireUrl}
		<p class="route">
			<a class="standalone-link" href={e.itineraireUrl} target="_blank" rel="noopener noreferrer">Itinéraire <span class="sr-only">vers {e.lieu} (s'ouvre dans un nouvel onglet)</span></a>
		</p>
	{/if}

	{#if data.modified}
		<p class="notice" role="status" tabindex="-1" bind:this={notice}>
			{#if data.noNotice}
				Les modifications sont enregistrées, mais aucun nouvel avis n'a été envoyé : le nombre maximal d'avis par heure est atteint pour cet événement. Les participants verront les changements en ouvrant la page.
			{:else}
				Les modifications sont enregistrées. Les personnes concernées sont prévenues d'un changement de date, d'heure ou de lieu, au bout de deux minutes si vous modifiez encore.
			{/if}
		</p>
	{:else if data.created}
		<p class="notice" role="status" tabindex="-1" bind:this={notice}>L'événement est publié : les membres du groupe sont prévenus.</p>
	{:else if data.proposed}
		<p class="notice" role="status" tabindex="-1" bind:this={notice}>Votre proposition est enregistrée. Elle est « en attente de validation » : seuls vous et les administrateurs et modérateurs la voient.</p>
	{/if}

	{#if e.statutAffiche === "ANNULE"}
		<div class="banner danger">
			<p><strong><Icon name="octagon-alert" size={18} /> Annulé</strong>{#if e.annuleAt} le <time datetime={e.annuleAt}>{formatEventDay(e.annuleAt, reference)}</time>{/if}</p>
			<p>{e.motifAnnulation ? "Motif : " : "Aucun motif n'a été indiqué."}{#if e.motifAnnulation}<span data-ugc>{e.motifAnnulation}</span>{/if}</p>
		</div>
	{:else if e.statutAffiche === "REFUSE"}
		<div class="banner danger">
			<p><strong><Icon name="x" size={18} /> Proposition refusée</strong></p>
			<p>{e.motifRefus ? "Motif : " : "Aucun motif n'a été indiqué."}{#if e.motifRefus}<span data-ugc>{e.motifRefus}</span>{/if}</p>
		</div>
	{:else if e.statutAffiche === "EN_ATTENTE_VALIDATION" && !e.canDecide}
		<div class="banner warn">
			<p><strong><Icon name="clock" size={18} /> En attente de validation</strong></p>
			<p>Un administrateur ou un modérateur doit valider cette proposition avant sa publication.</p>
		</div>
	{/if}

	{#if e.canDecide}
		<!-- Décision sur une proposition (R-1087) : un bloc d'action unique en haut, un seul bouton plein. -->
		<section class="decision" aria-label="Décider de la proposition">
			<form method="post" action="?/valider" use:enhance={(input) => decideGuard.wrap(keepFocus)(input)}>
				<button type="submit" class="btn" aria-disabled={decideGuard.pending ? "true" : undefined}>Valider et publier</button>
			</form>
			<details class="refuse">
				<summary>Refuser</summary>
				<form method="post" action="?/refuser" class="add-form" use:enhance={(input) => refuseGuard.wrap(keepFocus)(input)}>
					<div class="field">
						<label class="lbl" for="refus-motif">Motif du refus</label>
						<textarea id="refus-motif" name="motif" rows="3" maxlength="500" required></textarea>
						<p class="hint">Le motif est envoyé à l'auteur.</p>
					</div>
					<div class="actions">
						<button type="submit" class="btn secondary" aria-disabled={refuseGuard.pending ? "true" : undefined}>Refuser la proposition</button>
					</div>
				</form>
			</details>
		</section>
	{/if}

	{#if e.statut === "PUBLIE"}
		<EventResponseButtons event={e} message={scope === "reponse" ? message : null} error={scope === "reponse" ? error : null} />
	{/if}

	{#if e.description}
		<details class="desc" open={e.description.length <= 280}>
			<summary>Description</summary>
			<div class="text" data-ugc>{e.description}</div>
		</details>
	{/if}

	{#if e.projectId}
		<p class="project">Projet : <a href="/projets/{e.projectId}"><span data-ugc>{e.projectName ?? "voir le projet"}</span></a></p>
	{/if}

	{#if e.statut === "PUBLIE" || e.statut === "ANNULE"}
		<details class="people">
			<summary>Participants ({participantsTotal})</summary>
			<p class="count">
				{participantsText(e.totaux.vient)}{#if e.totaux.peutEtre > 0} · {e.totaux.peutEtre} peut-être{/if}{#if e.totaux.enAttente > 0} · {e.totaux.enAttente} en liste d'attente{/if}
				{#if placesLine}· <strong>{placesLine}</strong>{/if}
			</p>
			<p class="org">Organisateur : <MemberLink list groupId={data.group.id} userId={e.organizerUserId} label={e.organisateurNom ?? "Un membre du groupe"} members={data.memberNames} /></p>
			{#if e.inscriptionActive && e.repondreAvant}
				<p>Répondre avant le <time datetime={e.repondreAvant}>{formatEventDay(e.repondreAvant, reference)}, {formatEventHour(e.repondreAvant)}</time></p>
			{/if}
			{#if data.participants?.vient}
				{#if data.participants.vient.length > 0}
					<h2 class="h3">Ils viennent</h2>
					<ul class="names">
						{#each data.participants.vient as p (p.userId)}<li><MemberLink list groupId={data.group.id} userId={p.userId} label={p.nom} members={data.memberNames} />{p.personnes > 1 ? ` (${p.personnes} personnes)` : ""}{@render removeButton(p.userId, `Retirer la réponse de ${p.nom}`)}</li>{/each}
					</ul>
				{/if}
				{#if data.participants.peutEtre && data.participants.peutEtre.length > 0}
					<h2 class="h3">Peut-être</h2>
					<ul class="names">
						{#each data.participants.peutEtre as p (p.userId)}<li><MemberLink list groupId={data.group.id} userId={p.userId} label={p.nom} members={data.memberNames} />{p.personnes > 1 ? ` (${p.personnes} personnes)` : ""}{@render removeButton(p.userId, `Retirer la réponse de ${p.nom}`)}</li>{/each}
					</ul>
				{/if}
				{#if data.participants.enAttente && data.participants.enAttente.length > 0}
					<h2 class="h3">En liste d'attente</h2>
					<ol class="names">
						{#each data.participants.enAttente as p (p.userId)}<li><MemberLink list groupId={data.group.id} userId={p.userId} label={p.nom} members={data.memberNames} />{p.personnes > 1 ? ` (${p.personnes} personnes)` : ""}{@render removeButton(p.userId, `Retirer ${p.nom} de la liste d'attente`)}</li>{/each}
					</ol>
				{/if}
				{#if data.participants.neVientPas && data.participants.neVientPas.length > 0}
					<h2 class="h3">Ne viennent pas</h2>
					<ul class="names">
						{#each data.participants.neVientPas as p (p.userId)}<li><MemberLink list groupId={data.group.id} userId={p.userId} label={p.nom} members={data.memberNames} /></li>{/each}
					</ul>
				{/if}
			{:else if data.participants}
				<p class="hint">Seul le nombre de participants est affiché, jamais leurs noms.</p>
			{/if}
		</details>

		<details class="calendar">
			<summary>Ajouter à mon calendrier</summary>
			<p>
				<a class="standalone-link" href="/groupes/{data.group.id}/evenements/{e.id}/calendrier.ics" download>Télécharger le fichier <span class="sr-only">(.ics)</span></a>
			</p>
		</details>
	{/if}

	<!-- Résultat des actions de gestion : présent dès que l'on gère l'événement, et APRÈS l'action même quand plus aucun bouton ne reste. -->
	{#if e.canDecide || e.canEdit || e.canCancel || e.canWithdraw || e.canRemoveResponses || scope === "gestion"}
		<p class="status" role="status" tabindex="-1" bind:this={gestionStatus} data-gestion-status data-focus-fallback>{scope === "gestion" && message ? message : ""}</p>
		{#if scope === "gestion" && error}<p class="field-error" role="alert">{error}</p>{/if}
	{/if}
{/if}

<style>
	.line {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin: 0;
	}

	.line:empty {
		display: none;
	}

	.when {
		margin: var(--space-1) 0 var(--space-2);
		font-weight: 600;
		overflow-wrap: break-word;
	}

	.route,
	.project {
		margin: 0 0 var(--space-2);
	}

	.banner {
		border: 2px solid;
		border-radius: var(--radius-button);
		padding: var(--space-2) var(--space-3);
		margin: var(--space-2) 0;
	}

	.banner p {
		margin: 0.25rem 0;
	}

	.banner.danger {
		border-color: var(--color-danger);
		background: var(--color-danger-bg);
		color: var(--color-danger-ink);
	}

	.banner.warn {
		border-color: var(--color-warning-border);
		background: var(--color-warning-bg);
		color: var(--color-ink-soft);
	}

	.notice {
		border: 1px solid var(--color-accent);
		background: var(--color-tint);
		border-radius: var(--radius-button);
		padding: var(--space-2) var(--space-3);
	}

	.decision {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		margin: var(--space-3) 0;
	}

	details > summary {
		display: flex;
		align-items: center;
		min-height: 44px;
		font-weight: 600;
		color: var(--color-accent-dark);
		cursor: pointer;
	}

	.text {
		white-space: pre-line;
		overflow-wrap: break-word;
		background: var(--color-surface);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		padding: var(--space-3) var(--space-4);
		line-height: 1.6;
	}

	.h3 {
		font-size: 1rem;
		margin: var(--space-3) 0 var(--space-1);
	}

	.names {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	ol.names {
		list-style: decimal inside;
	}

	.names li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		min-height: 44px;
	}

	.inline-form {
		display: inline;
	}

	.inline-form button {
		min-height: 44px;
		padding: 0 var(--space-3);
		border: 2px solid var(--color-accent);
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--color-accent-dark);
		font: inherit;
		font-weight: 600;
		cursor: pointer;
	}

	.org {
		display: flex;
		align-items: center;
		gap: var(--space-1);
		flex-wrap: wrap;
	}

	.hint {
		margin: 0;
		color: var(--color-ink-soft);
		font-size: var(--text-small);
	}

	.status {
		min-height: 0;
		margin: var(--space-2) 0 0;
		font-weight: 600;
	}

	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: var(--radius-button);
		padding: var(--space-2) var(--space-3);
	}

	.confirm {
		border: 3px solid var(--color-danger);
		border-radius: var(--radius-card);
		background: var(--color-danger-bg);
		color: var(--color-danger-ink);
		padding: var(--space-4);
	}

	.confirm h2 {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: 0 0 var(--space-2);
		font-size: 1.2rem;
		color: var(--color-danger-ink);
	}

	.btn.danger,
	.btn.danger:hover {
		background: var(--color-danger);
		border-color: var(--color-danger);
		color: var(--color-on-danger);
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
</style>
