<script lang="ts">
	import { enhance } from "$app/forms";
	import { tick } from "svelte";
	import Icon from "$lib/components/Icon.svelte";
	import MemberLink from "$lib/components/MemberLink.svelte";
	import MenuDetails from "$lib/components/MenuDetails.svelte";
	import PageHead from "$lib/components/PageHead.svelte";
	import PollAnswerForm from "$lib/components/PollAnswerForm.svelte";
	import PollResults from "$lib/components/PollResults.svelte";
	import StatusChip from "$lib/components/StatusChip.svelte";
	import StatusMessage from "$lib/components/StatusMessage.svelte";
	import { keepFocus } from "$lib/keepFocus";
	import { anonymityText, deadlineText, optionText, visibilityText, VALUE_LABELS } from "$lib/polls";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const p = $derived(data.sondage);
	const now = $derived(new Date(data.now));
	const scope = $derived(form && "scope" in form ? form.scope : null);
	const message = $derived(form && "message" in form && form.message ? form.message : null);
	const error = $derived(form && "error" in form && form.error ? form.error : null);
	const mode = $derived(anonymityText(p, data.resultats.seuilAnonymeMin));
	const finished = $derived(p.statut === "TERMINE");
	const bestIds = $derived(data.resultats.resultats?.meilleuresOptions ?? []);
	const optionById = $derived(new Map(p.options.map((o) => [o.id, o])));
	const manageMenu = $derived(p.canClose || p.canCreateDebate || p.canCreateEvent);
	const pollsHref = $derived(`/groupes/${data.group.id}?onglet=agenda&vue=sondages`);
	const closeGuard = createSubmitGuard();
	const debateGuard = createSubmitGuard();
	const eventGuard = createSubmitGuard();

	// Une action de gestion retire parfois le bouton qui avait le focus : il serait perdu sur <body>. Le focus va alors sur le
	// message de résultat (jamais volé si le focus est déjà sur un contrôle de la page).
	let gestionStatus: HTMLElement | undefined = $state();
	$effect(() => {
		if ((scope === "gestion" || scope === "passerelle") && (message || error)) {
			void tick().then(() => {
				const active = document.activeElement;
				if (!active || active === document.body || !active.isConnected) gestionStatus?.focus({ preventScroll: true });
			});
		}
	});

	// Après la redirection qui suit la création, le focus va sur le message de confirmation.
	let notice: HTMLElement | undefined = $state();
	$effect(() => {
		if (data.created) notice?.focus({ preventScroll: true });
	});

	function answerLine(optionId: string, valeur: string): string {
		const o = optionById.get(optionId);
		const label = o ? optionText(o, now) : "Réponse";
		return p.format === "DATES" ? `${label} : ${valeur === "OUI" || valeur === "SI_BESOIN" || valeur === "NON" ? VALUE_LABELS[valeur] : valeur}` : label;
	}
</script>

<svelte:head>
	<title>{p.question} · Sondage · {data.group.name} · Laccord</title>
</svelte:head>

<PageHead
	backHref={data.gerer ? `/groupes/${data.group.id}/sondages/${p.id}` : pollsHref}
	backLabel={data.gerer ? "Retour au sondage" : "Retour aux sondages"}
	title={p.question}
	ugc
>
	{#snippet actions()}
		{#if manageMenu && !data.gerer}
			<MenuDetails id="poll-menu" label="Plus d'actions pour le sondage" align="right" summaryClass="more-button">
				{#snippet summary()}<Icon name="ellipsis" size={22} />{/snippet}
				{#snippet children(close)}
					{#if p.canClose}<a href="/groupes/{data.group.id}/sondages/{p.id}/invites" onclick={close}>Invités</a>{/if}
					{#if p.canClose}<a href="?gerer=terminer" onclick={close}>Terminer</a>{/if}
					{#if p.canCreateDebate}<a href="?gerer=sujet" onclick={close}>Transformer en sujet</a>{/if}
					{#if p.canCreateEvent}<a href="?gerer=evenement" onclick={close}>Transformer en événement</a>{/if}
				{/snippet}
			</MenuDetails>
		{/if}
	{/snippet}
</PageHead>

{#if data.gerer === "terminer"}
	<section class="confirm" aria-labelledby="h-terminer">
		<h2 id="h-terminer"><Icon name="octagon-alert" size={22} /> Terminer le sondage</h2>
		<p>Le sondage se termine tout de suite : on ne peut plus répondre, les résultats sont visibles et annoncés une fois aux membres.</p>
		<form method="post" action="?/cloturer" class="add-form" use:enhance={(input) => closeGuard.wrap()(input)}>
			<div class="actions">
				<button type="submit" class="btn danger" aria-disabled={closeGuard.pending ? "true" : undefined}>Confirmer la clôture</button>
				<a class="btn ghost" href="/groupes/{data.group.id}/sondages/{p.id}">Annuler</a>
			</div>
		</form>
		<StatusMessage tone="error" message={scope === "gestion" ? error : null} nonce={form} />
	</section>
{:else if data.gerer === "sujet"}
	<section class="manage" aria-labelledby="h-debat">
		<h2 id="h-debat">Transformer en sujet de débat</h2>
		<p>Aucune réponse ne dépasse {p.seuilDebatPct} %. En faire un sujet de débat ?</p>
		{#if p.debatSujetId}
			<p><a class="standalone-link" href="/sujets/{p.debatSujetId}">Voir le sujet de débat déjà créé</a></p>
		{:else if data.projects.length === 0}
			<p class="hint">Il faut un projet en cours pour ouvrir un sujet de débat.</p>
		{:else}
			<form method="post" action="?/creerDebat" class="add-form" use:enhance={(input) => debateGuard.wrap(keepFocus)(input)}>
				<div class="field">
					<label class="lbl" for="debat-projet">Projet du sujet</label>
					<select id="debat-projet" name="projectId" required>
						{#each data.projects as project (project.id)}
							<option value={project.id}>{project.name}</option>
						{/each}
					</select>
					<p class="hint">Le sujet reprend la question et le résumé des réponses comme point de départ, sans aucun nom.</p>
				</div>
				<div class="actions">
					<button type="submit" class="btn" aria-disabled={debateGuard.pending ? "true" : undefined}>En faire un sujet de débat</button>
					<a class="btn ghost" href="/groupes/{data.group.id}/sondages/{p.id}">Annuler</a>
				</div>
			</form>
		{/if}
		<StatusMessage tone="error" message={scope === "passerelle" ? error : null} nonce={form} />
	</section>
{:else if data.gerer === "evenement"}
	<section class="manage" aria-labelledby="h-evenement">
		<h2 id="h-evenement">Transformer en événement</h2>
		{#if p.evenementId}
			<p><a class="standalone-link" href="/groupes/{data.group.id}/evenements/{p.evenementId}">Voir l'événement déjà créé</a></p>
		{:else}
			<form method="post" action="?/creerEvenement" class="add-form" use:enhance={(input) => eventGuard.wrap(keepFocus)(input)}>
				{#if bestIds.length > 1}
					<div class="field">
						<label class="lbl" for="evenement-date">Date retenue</label>
						<select id="evenement-date" name="optionId" required>
							{#each bestIds as id (id)}
								{@const o = optionById.get(id)}
								<option value={id}>{o ? optionText(o, now) : "Date"}</option>
							{/each}
						</select>
						<p class="hint">Plusieurs dates sont à égalité : choisissez-en une.</p>
					</div>
				{:else}
					<p>L'événement sera créé à la meilleure date, dans le même groupe{p.projectId ? " et le même projet" : ""}.</p>
				{/if}
				<div class="actions">
					<button type="submit" class="btn" aria-disabled={eventGuard.pending ? "true" : undefined}>Créer l'événement</button>
					<a class="btn ghost" href="/groupes/{data.group.id}/sondages/{p.id}">Annuler</a>
				</div>
			</form>
		{/if}
		<StatusMessage tone="error" message={scope === "passerelle" ? error : null} nonce={form} />
	</section>
{:else}
	<p class="line">
		<StatusChip label={finished ? "Terminé" : "En cours"} icon={finished ? "lock" : "clock"} tone={finished ? "neutral" : "action"} />
		<StatusChip label={p.anonyme ? "Réponses anonymes" : "Réponses nominatives"} icon={p.anonyme ? "lock" : "info"} />
		<span class="deadline">{deadlineText(p, now)}</span>
	</p>

	{#if data.created}
		<p class="notice" role="status" tabindex="-1" bind:this={notice}>Le sondage est publié : les membres du groupe sont prévenus.</p>
	{/if}

	<PollAnswerForm sondage={p} {now} message={scope === "reponse" ? message : null} error={scope === "reponse" ? error : null} />

	<PollResults sondage={p} resultats={data.resultats} {now} />

	<details class="mode">
		<summary>Mode et noms</summary>
		<p><strong>{mode.title}</strong></p>
		<p>{mode.detail}</p>
		{#if !p.anonyme}<p>{visibilityText(p)}</p>{/if}
		<p class="secret" data-testid="secret">
			<Icon name="lock" size={16} />
			{#if p.anonyme}
				<span>
					Ce sondage est anonyme : les autres membres, les administrateurs du groupe et quiconque lit la base sans la clé du serveur ne voient pas qui a répondu quoi, et les résultats
					n'apparaissent qu'à la fin pour qu'on ne puisse pas le deviner. Ce n'est pas une protection contre celui qui détient à la fois la base de données et la clé du serveur.
				</span>
			{:else}
				<span>Ce sondage est nominatif : les administrateurs et modérateurs voient qui a répondu quoi. Les autres membres ne voient que les résultats d'ensemble.</span>
			{/if}
		</p>
		<p class="hint">Un sondage est indicatif : il prend la température du groupe, il ne remplace pas un vote.</p>
		<p>
			{#if p.projectId}Projet : <a href="/projets/{p.projectId}"><span data-ugc>{p.projectName ?? "voir le projet"}</span></a>{:else}Tout le groupe{/if}
			{" · "}Proposé par <MemberLink list groupId={data.group.id} userId={p.createdByUserId} label={p.auteurNom ?? "un administrateur"} members={data.memberNames} />
		</p>
		{#if data.participants}
			<h2 class="h3">Qui a répondu quoi</h2>
			<p class="hint">Visible des administrateurs et modérateurs seulement : ce sondage est nominatif.</p>
			{#if data.participants.participants.length === 0}
				<p>Personne n'a encore répondu.</p>
			{:else}
				<dl class="names">
					{#each data.participants.participants as person (person.userId)}
						<div>
							<dt><MemberLink list groupId={data.group.id} userId={person.userId} label={person.nom} members={data.memberNames} /></dt>
							<dd>
								<ul>
									{#each p.format === "DATES" ? person.reponses : person.reponses.filter((r) => r.valeur === "OUI") as r (r.optionId)}
										<li>{answerLine(r.optionId, r.valeur)}</li>
									{/each}
								</ul>
							</dd>
						</div>
					{/each}
				</dl>
			{/if}
		{/if}
	</details>

	<!-- Résultat des actions de gestion : présent dès que l'on gère le sondage, et APRÈS l'action même quand plus aucun bouton ne reste. -->
	{#if manageMenu || scope === "gestion" || scope === "passerelle"}
		<p class="status" role="status" tabindex="-1" bind:this={gestionStatus} data-gestion-status data-focus-fallback>
			{#if (scope === "gestion" || scope === "passerelle") && message}{message}{/if}
		</p>
		{#if (scope === "gestion" || scope === "passerelle") && error}<p class="field-error" role="alert">{error}</p>{/if}
		{#if scope === "passerelle" && form && "sujetId" in form && form.sujetId}
			<p><a class="standalone-link" href="/sujets/{form.sujetId}">Ouvrir le sujet de débat</a></p>
		{/if}
		{#if scope === "passerelle" && form && "eventId" in form && form.eventId}
			<p><a class="standalone-link" href="/groupes/{data.group.id}/evenements/{form.eventId}">Ouvrir l'événement</a></p>
		{/if}
	{/if}
{/if}

<style>
	.line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		margin: 0 0 var(--space-2);
	}

	.deadline {
		color: var(--color-ink-soft);
		font-size: var(--text-small);
	}

	.notice {
		border: 1px solid var(--color-accent);
		background: var(--color-tint);
		border-radius: var(--radius-button);
		padding: var(--space-2) var(--space-3);
	}

	.mode > summary {
		display: flex;
		align-items: center;
		min-height: 44px;
		font-weight: 600;
		color: var(--color-accent-dark);
		cursor: pointer;
	}

	.secret {
		display: flex;
		gap: var(--space-2);
		align-items: flex-start;
	}

	.hint {
		color: var(--color-ink-soft);
		margin: 0;
		font-size: var(--text-small);
	}

	.h3 {
		font-size: 1rem;
		margin: var(--space-3) 0 var(--space-1);
	}

	.names {
		margin: 0;
		display: grid;
		gap: var(--space-2);
	}

	.names dt {
		font-weight: 700;
	}

	.names dd {
		margin: 0;
	}

	.names ul {
		margin: 0;
		padding-left: 1.2rem;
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

	.manage h2 {
		font-size: 1.1rem;
		margin: var(--space-2) 0;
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
</style>
