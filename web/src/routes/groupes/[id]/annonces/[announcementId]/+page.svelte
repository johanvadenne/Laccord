<script lang="ts">
	import { enhance } from "$app/forms";
	import Icon from "$lib/components/Icon.svelte";
	import MemberLink from "$lib/components/MemberLink.svelte";
	import MenuDetails from "$lib/components/MenuDetails.svelte";
	import PageHead from "$lib/components/PageHead.svelte";
	import ReadConfirmation from "$lib/components/ReadConfirmation.svelte";
	import StatusChip from "$lib/components/StatusChip.svelte";
	import StatusMessage from "$lib/components/StatusMessage.svelte";
	import { announceTitle, formatDateTime, LEVELS, STATUS_LABELS, validityLabel } from "$lib/announcements";
	import { keepFocus } from "$lib/keepFocus";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const annonce = $derived(data.annonce);
	const scope = $derived(form && "scope" in form ? form.scope : null);
	const message = $derived(form && "message" in form && form.message ? form.message : null);
	const error = $derived(form && "error" in form && form.error ? form.error : null);
	const readMessage = $derived(scope === "lecture" ? message : null);
	const readError = $derived(scope === "lecture" ? error : null);
	const manageMessage = $derived(scope === "gestion" ? message : null);
	const manageError = $derived(scope === "gestion" ? error : null);
	const needsConfirmation = $derived(annonce.readConfirmationRequired && !annonce.isAuthor && annonce.statut === "EN_COURS");
	const published = $derived(annonce.statut === "EN_COURS" || annonce.statut === "ARCHIVEE");
	const canManageMenu = $derived(annonce.canEdit || annonce.canManage);
	const backHref = $derived(`/groupes/${data.group.id}?onglet=annonces`);
	const pinGuard = createSubmitGuard();
	const retireGuard = createSubmitGuard();

	// Après la redirection qui suit une publication, le focus va sur le message de confirmation (sinon il retombe sur <body>).
	let publishedNotice: HTMLElement | undefined = $state();
	$effect(() => {
		if (data.justPublished) publishedNotice?.focus({ preventScroll: true });
	});
	const trackedViewId = $derived(published && !annonce.isAuthor ? annonce.id : null);

	// La vue est enregistrée à l'ouverture, côté navigateur : un `load` serveur peut être déclenché par un simple survol
	// (préchargement) et ne doit pas avoir d'effet de bord. Une fois par annonce affichée.
	$effect(() => {
		const id = trackedViewId;
		if (id === null) return;
		const controller = new AbortController();
		void fetch(`/groupes/${encodeURIComponent(data.group.id)}/annonces/${encodeURIComponent(id)}/vue`, {
			method: "POST",
			signal: controller.signal,
		}).catch(() => {
			// Réseau indisponible ou requête annulée : sans conséquence pour la lecture.
		});
		return () => controller.abort();
	});
</script>

<svelte:head>
	<title>{announceTitle(annonce.niveau, annonce.titre)} · {data.group.name} · Laccord</title>
</svelte:head>

<PageHead
	backHref={data.confirmRetire ? `/groupes/${data.group.id}/annonces/${annonce.id}` : backHref}
	backLabel={data.confirmRetire ? "Retour à l'annonce" : "Retour aux annonces"}
	title={annonce.titre}
	ugc
>
	{#snippet actions()}
		{#if canManageMenu && !data.confirmRetire}
			<MenuDetails id="annonce-menu" label="Plus d'actions pour l'annonce" align="right" summaryClass="more-button">
				{#snippet summary()}<Icon name="ellipsis" size={22} />{/snippet}
				{#snippet children(close)}
					{#if annonce.canEdit}<a href="/groupes/{data.group.id}/annonces/{annonce.id}/modifier" onclick={close}>Modifier</a>{/if}
					{#if annonce.canManage && annonce.statut === "EN_COURS"}<a href="/groupes/{data.group.id}/annonces/{annonce.id}/partage" onclick={close}>Partager</a>{/if}
					{#if annonce.canManage && annonce.statut !== "PROGRAMMEE"}
						<form method="post" action={annonce.epingleeAt ? "?/desepingler" : "?/epingler"} use:enhance={(input) => pinGuard.wrap(keepFocus)(input)}>
							<button type="submit" onclick={close}>{annonce.epingleeAt ? "Désépingler" : "Épingler"}</button>
						</form>
					{/if}
					{#if annonce.canManage && annonce.statut !== "RETIREE"}<a href="?retirer=1" onclick={close}>Retirer</a>{/if}
				{/snippet}
			</MenuDetails>
		{/if}
	{/snippet}
</PageHead>

{#if data.confirmRetire}
	<!-- Retirer : confirmation (texte conservé), action grave sur une vue à elle, rendue par le serveur (sans JavaScript aussi). -->
	<section class="confirm" aria-labelledby="h-retirer">
		<h2 id="h-retirer"><Icon name="octagon-alert" size={22} /> Retirer l'annonce</h2>
		<p>
			Une annonce retirée disparaît pour les membres (« À la une », liste, accueil). Elle reste consultable par son auteur et les administrateurs. Cette action est définitive.
		</p>
		<form method="post" action="?/retirer" class="add-form" use:enhance={(input) => retireGuard.wrap()(input)}>
			<div class="actions">
				<button type="submit" class="btn danger" aria-disabled={retireGuard.pending ? "true" : undefined}>Confirmer le retrait de l'annonce</button>
				<a class="btn ghost" href="/groupes/{data.group.id}/annonces/{annonce.id}">Annuler</a>
			</div>
		</form>
		<StatusMessage tone="error" message={manageError} nonce={form} />
	</section>
{:else}
	<p class="line">
		<StatusChip
			label={LEVELS[annonce.niveau].label}
			icon={annonce.niveau === "INFORMATION" ? "megaphone" : "alert"}
			tone={annonce.niveau === "URGENT" ? "action" : annonce.niveau === "IMPORTANT" ? "warn" : "neutral"}
		/>
		{#if annonce.epingleeAt}<StatusChip label="Épinglée" icon="info" />{/if}
		{#if annonce.statut !== "EN_COURS"}<StatusChip label={STATUS_LABELS[annonce.statut]} icon="clock" />{/if}
		<span class="validity">{validityLabel(annonce)}</span>
	</p>
	{#if annonce.projectId}
		<p class="project"><a class="standalone-link" href="/projets/{annonce.projectId}">Projet <span data-ugc>{annonce.projectName ?? ""}</span></a></p>
	{/if}
	<p class="byline">
		Par <MemberLink list groupId={data.group.id} userId={annonce.createdByUserId} label={annonce.auteurNom ?? "un membre du groupe"} members={data.memberNames} />
	</p>

	{#if data.justPublished}
		<p class="notice" role="status" tabindex="-1" bind:this={publishedNotice}>
			{annonce.statut === "PROGRAMMEE" ? "L'annonce est programmée : personne n'est prévenu avant l'heure de publication." : "L'annonce est publiée : les membres du groupe sont prévenus."}
		</p>
	{/if}

	{#if annonce.statut === "RETIREE"}
		<p class="notice warn"><Icon name="lock" size={18} /> Cette annonce a été retirée. Seuls l'auteur et les administrateurs peuvent encore la consulter.</p>
	{/if}

	<div class="text" data-ugc>{annonce.texte}</div>

	{#if needsConfirmation}
		<ReadConfirmation confirmed={annonce.confirmeParMoi} message={readMessage} error={readError} />
	{/if}

	{#if annonce.projectId && published}
		<p class="question"><a class="standalone-link" href="/projets/{annonce.projectId}/sujets/nouveau">J'ai une question sur ce projet</a></p>
	{/if}

	{#if annonce.canSeeReaders}
		<details class="readers">
			<summary>Lectures ({annonce.vuPar ?? 0})</summary>
			<p class="seen">Vu par {annonce.vuPar ?? 0} {annonce.vuPar === 1 ? "personne" : "personnes"}</p>
			{#if data.readers && data.readers.nonConfirmes !== null}
				<p>
					{data.readers.confirmes} sur {data.readers.destinataires}
					{data.readers.destinataires === 1 ? "personne a confirmé" : "personnes ont confirmé"} la lecture.
				</p>
				{#if data.readers.nonConfirmes.length === 0}
					<p>Tout le monde a confirmé sa lecture.</p>
				{:else}
					<h2 class="h3">N'ont pas encore confirmé ({data.readers.nonConfirmes.length})</h2>
					<ul class="pending">
						{#each data.readers.nonConfirmes as person (person.userId)}
							<li>{person.nom}</li>
						{/each}
					</ul>
				{/if}
			{/if}
		</details>
	{/if}

	<StatusMessage tone="success" message={manageMessage} focusable />
	<StatusMessage tone="error" message={manageError} nonce={form} />
	<p class="sr-only">Publiée le {formatDateTime(annonce.publishAt)}.</p>
{/if}

<style>
	.line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		margin: 0 0 var(--space-1);
	}

	.validity,
	.project {
		margin: 0;
	}

	.byline {
		color: var(--color-ink-soft);
		font-size: var(--text-small);
	}

	.byline {
		display: flex;
		align-items: center;
		gap: var(--space-1);
		margin: 0 0 var(--space-2);
	}

	.text {
		white-space: pre-line;
		overflow-wrap: break-word;
		background: var(--color-surface);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		padding: var(--space-3) var(--space-4);
		margin: 0 0 var(--space-4);
		line-height: 1.6;
	}

	.notice {
		display: flex;
		align-items: flex-start;
		gap: var(--space-2);
		background: var(--color-tint);
		border: 1px solid var(--color-accent);
		border-radius: var(--radius-button);
		padding: var(--space-2) var(--space-3);
	}

	.notice.warn {
		background: var(--color-warning-bg);
		border-color: var(--color-warning-border);
	}

	.question {
		margin: var(--space-3) 0;
	}

	.readers {
		margin: var(--space-4) 0;
	}

	.readers > summary {
		display: flex;
		align-items: center;
		min-height: 44px;
		font-weight: 600;
		color: var(--color-accent-dark);
		cursor: pointer;
	}

	.h3 {
		font-size: 1rem;
		margin: var(--space-3) 0 var(--space-1);
	}

	.pending {
		margin: 0;
		padding-left: 1.2rem;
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
