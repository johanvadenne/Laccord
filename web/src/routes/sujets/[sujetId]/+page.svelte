<script lang="ts">
	import { enhance } from "$app/forms";
	import { afterNavigate, goto } from "$app/navigation";
	import { onMount, tick } from "svelte";
	import ContribDialog from "$lib/components/ContribDialog.svelte";
	import Frise from "$lib/components/Frise.svelte";
	import HelpButton from "$lib/components/HelpButton.svelte";
	import Icon from "$lib/components/Icon.svelte";
	import ListRows from "$lib/components/ListRows.svelte";
	import MenuDetails from "$lib/components/MenuDetails.svelte";
	import PageHead from "$lib/components/PageHead.svelte";
	import ReasonBalance from "$lib/components/ReasonBalance.svelte";
	import StatusChip from "$lib/components/StatusChip.svelte";
	import StatusMessage from "$lib/components/StatusMessage.svelte";
	import SujetActionBlock from "$lib/components/SujetActionBlock.svelte";
	import SujetTabs from "$lib/components/SujetTabs.svelte";
	import TasksPanel from "$lib/components/TasksPanel.svelte";
	import VisuallyHidden from "$lib/components/VisuallyHidden.svelte";
	import { contribHref } from "$lib/contribOptions";
	import { focusPageContent } from "$lib/dialogFocus";
	import { lastContributionEvent } from "$lib/notificationsStream";
	import { actionUrl, noticeKeepsFocus, successNotice } from "$lib/sujetActions";
	import { CHOIX_STATUS_LABELS, PROBLEME_STATUS_LABELS, QUESTION_STATUS_LABELS } from "$lib/sujetLabels";
	import { sujetTabHref, TAB_LABELS } from "$lib/sujetTabs";
	import { splitDescription, stepHelp } from "$lib/sujetView";
	import { sujetStep } from "$lib/projectSections";
	import { plural } from "$lib/textHelpers";
	import { truncateForLinkLabel } from "$lib/text";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	// Tranche 6 (R-683) : bandeau « nouvelle(s) contribution(s) » déclenché en direct par SSE quand un autre membre publie pendant le débat —
	// jamais inséré dans la liste sous les yeux de la personne.
	let newContributionsCount = $state(0);
	let lastHandledContributionAt = 0;
	$effect(() => {
		const evt = $lastContributionEvent;
		if (evt && data.sujet && evt.sujetId === data.sujet.id && evt.receivedAt !== lastHandledContributionAt) {
			lastHandledContributionAt = evt.receivedAt;
			newContributionsCount += 1;
		}
	});

	const names = $derived(new Map((data.memberNames ?? []).map((m) => [m.userId, m.name ?? null] as const)));
	const guard = createSubmitGuard();

	const actionError = $derived(form && "error" in form && typeof form.error === "string" ? form.error : null);
	const refuseError = $derived(actionError && form && "context" in form && form.context === "refuse" ? actionError : null);
	const topError = $derived(refuseError ? null : actionError);
	const notice = $derived(successNotice(form) ?? ("publishedMessage" in data ? data.publishedMessage : null));

	/** Boutons à bascule (D'accord, avis, vote d'intérêt) : le message est annoncé (role=status) SANS prendre le focus, la personne garde sa place. */
	const keepsFocus = $derived(noticeKeepsFocus(form));

	const sujet = $derived(data.forbidden ? null : data.sujet);
	const pendingDesignation = $derived(
		data.forbidden ? null : (data.responsables.find((r) => r.userId === data.userId && r.statut === "PROPOSE") ?? null),
	);
	const step = $derived(sujet ? sujetStep(sujet.status) : null);
	const description = $derived(sujet ? splitDescription(sujet.description) : { head: "", rest: "" });
	const points = $derived(data.forbidden ? [] : (data.pointsAccord?.top ?? []));
	const shownPoints = $derived(points.slice(0, 3));
	/** Points d'accord à valider (administrateur ou modérateur, au statut Débat) parmi les trois affichés. */
	const pendingPoints = $derived(
		!data.forbidden && data.isAdminOrModo && sujet?.status === "DEBAT" && !data.projectClosed ? shownPoints.filter((p) => p.statut === "EN_COURS") : [],
	);
	const reactAction = $derived(data.forbidden ? "" : actionUrl("reagir", data.tab, data.voir));
	/** Vue complète d'un camp (`?voir=`) : une page recentrée sur ce camp, sans bloc d'action ni onglets (retour à la balance). */
	const focusedCamp = $derived(!data.forbidden && data.tab === "debat" && data.voir !== null && data.extra !== null);
	const addHere = $derived(!data.forbidden && data.addKinds.length > 0);

	/** Focus sur la confirmation APRÈS la navigation (SvelteKit remet le focus sur <body> à la fin d'une navigation). */
	async function focusNotice() {
		await tick();
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
		const box = document.getElementById("sujet-notice");
		if (box && (box.textContent ?? "").trim() !== "") box.focus();
		else focusPageContent();
	}

	afterNavigate(() => {
		if (!data.forbidden && data.publishedMessage) void focusNotice();
	});

	onMount(() => {
		// Ancien lien de notification `#argument-<id>` : la raison n'est plus forcément dans la balance (3 par camp) ; elle a alors sa page.
		const match = /^#argument-([A-Za-z0-9_-]{1,64})$/.exec(location.hash);
		if (match && !document.getElementById(`argument-${match[1]}`) && sujet) {
			void goto(`/sujets/${sujet.id}/raisons/${match[1]}`, { replaceState: true });
		}
	});

	const QUESTIONS_SORT = (a: { status: string }, b: { status: string }) => Number(b.status === "OUVERTE") - Number(a.status === "OUVERTE");
	const listFor = $derived.by(() => {
		if (data.forbidden) return { rows: [], total: 0 };
		const limit = data.wantsAll ? Number.MAX_SAFE_INTEGER : 5;
		if (data.tab === "questions") {
			const sorted = [...(data.questions ?? [])].sort(QUESTIONS_SORT);
			return {
				total: sorted.length,
				rows: sorted.slice(0, limit).map((q) => ({
					id: q.id,
					title: q.title,
					status: QUESTION_STATUS_LABELS[q.status] ?? q.status,
					meta: q.interestedCount ? plural(q.interestedCount, "personne intéressée", "personnes intéressées") : null,
					href: `/sujets/${data.sujet.id}/questions/${q.id}`,
				})),
			};
		}
		if (data.tab === "problemes") {
			const list = data.problemes ?? [];
			return {
				total: list.length,
				rows: list.slice(0, limit).map((p) => ({ id: p.id, title: p.title, status: PROBLEME_STATUS_LABELS[p.status] ?? p.status, meta: null, href: `/sujets/${data.sujet.id}/problemes/${p.id}` })),
			};
		}
		const list = data.choixList ?? [];
		return {
			total: list.length,
			rows: list.slice(0, limit).map((c) => ({ id: c.id, title: c.title, status: CHOIX_STATUS_LABELS[c.status] ?? c.status, meta: null, href: `/sujets/${data.sujet.id}/choix/${c.id}` })),
		};
	});
	const EMPTY = { questions: "Aucune question pour l'instant. Une question, peut-être ?", problemes: "Aucun problème signalé pour l'instant.", choix: "Aucun choix à faire pour l'instant." } as const;
</script>

<svelte:head>
	<title>{sujet && !data.forbidden ? `${TAB_LABELS[data.tab]} · ${sujet.title} · Laccord` : "Sujet · Laccord"}</title>
</svelte:head>

{#if data.forbidden || !sujet || !step}
	<h1>Sujet introuvable</h1>
	<p class="field-error" role="alert">Ce sujet est introuvable, ou vous n'y avez pas accès.</p>
	<p><a class="standalone-link" href="/groupes">Revenir à mes groupes</a></p>
{:else}
	<PageHead backHref={data.projectHref ?? "/groupes"} backLabel="Retour au projet {data.projectName ?? ''}" title={sujet.title} ugc>
		{#snippet actions()}
			{#if data.isAdmin && sujet.status === "DEBAT" && !data.projectClosed}
				<MenuDetails id="sujet-menu" label="Plus d'actions pour le sujet" align="right" summaryClass="more-button">
					{#snippet summary()}<Icon name="ellipsis" size={22} />{/snippet}
					{#snippet children(close)}
						<a href="/sujets/{sujet.id}/cloturer-debat" onclick={close}>Clore le débat</a>
					{/snippet}
				</MenuDetails>
			{/if}
		{/snippet}
	</PageHead>

	<div class="stepline">
		{#if step.current > 0}<span class="frise" aria-hidden="true"><Frise {step} /></span>{/if}
		<p class="step">{data.stepLine}</p>
		<HelpButton id="aide-etape" subject="comment fonctionne cette étape" text={stepHelp(sujet.status)} />
	</div>

	<StatusMessage tone="success" message={notice} id="sujet-notice" focusable={!keepsFocus} nonce={form} />
	<StatusMessage tone="error" message={topError} focusable nonce={form} />

	{#if !data.isActive}
		<p class="status" role="status">Seul un membre actif du groupe peut participer à ce sujet.</p>
	{/if}

	{#if !focusedCamp}
	<SujetActionBlock
		{sujet}
		tab={data.tab}
		isActive={data.isActive}
		isAdmin={data.isAdmin}
		isAdminOrModo={data.isAdminOrModo}
		isAuthor={data.isAuthor}
		projectClosed={data.projectClosed}
		canAdd={addHere && sujet.status === "DEBAT"}
		voteSummary={data.voteSummary}
		avisSummary={data.avisSummary}
		{pendingDesignation}
		{refuseError}
	/>
	{/if}

	{#if data.tabs.length > 1 && !focusedCamp}
		<SujetTabs sujetId={sujet.id} active={data.tab} tabs={data.tabs} />
	{/if}

	<div class="panel" id="panneau">
		{#if data.tab === "resume"}
			<section aria-labelledby="h-resume">
				<h2 id="h-resume" class="sr-only">Résumé</h2>
				<p class="description" data-ugc>{description.head}</p>
				{#if description.rest}
					<details class="read-more">
						<summary>Lire la suite</summary>
						<p class="description" data-ugc>{description.rest}</p>
					</details>
				{/if}
				{#if sujet.status === "REFUSE" && sujet.refusMotif}
					<p>Motif : <span data-ugc>{sujet.refusMotif}</span></p>
				{/if}

				{#if sujet.status === "DEBAT"}
					{#if data.avisSummary?.hasGiven && data.avisSummary.breakdown}
						<p class="line">
							Avis du groupe : {data.avisSummary.breakdown.pour} Pour · {data.avisSummary.breakdown.contre} Contre · {data.avisSummary.breakdown.sansAvis} Sans avis.
						</p>
					{:else if data.isActive}
						<p class="hint">Donnez votre avis pour voir la répartition.</p>
					{/if}
				{/if}

				{#if data.voteSummary?.breakdown && data.voteSummary.participantCount > 0}
					<p class="line">
						{sujet.status === "PAS_RETENU" ? "Résultat" : "Vote d'intérêt"} : {data.voteSummary.breakdown.oui} Oui · {data.voteSummary.breakdown.non} Non · {plural(data.voteSummary.participantCount, "votant", "votants")}.
					</p>
				{/if}

				{#if points.length > 0}
					<section class="card tint" aria-labelledby="h-points">
						<h3 id="h-points">Points d'accord</h3>
						<ul class="points">
							{#each shownPoints as point (point.argumentId)}
								{@const canValidate = pendingPoints.some((p) => p.argumentId === point.argumentId)}
								<li>
									<span class="p-text" data-ugc>{point.argumentText}</span>
									{#if point.statut === "VALIDE"}<StatusChip label="Validé" icon="circle-check" tone="ok" />{:else}<VisuallyHidden>En cours.</VisuallyHidden>{/if}
									{#if canValidate}
										<!-- Une interaction depuis le Résumé : bouton visible, nom accessible complet qui commence par le texte visible. -->
										<form method="post" action={actionUrl("validerPointAccord", data.tab)} use:enhance={(input) => guard.wrap()(input)}>
											<input type="hidden" name="argumentId" value={point.argumentId} />
											<button type="submit" class="btn small secondary" aria-label="Valider le point d'accord : {truncateForLinkLabel(point.argumentText, 40)}">Valider</button>
										</form>
									{/if}
								</li>
							{/each}
						</ul>
						{#if points.length > 3 || (data.pointsAccord?.othersCount ?? 0) > 0}
							<p class="all"><a class="standalone-link" href="/sujets/{sujet.id}/points-accord">Voir tous</a></p>
						{/if}
					</section>
				{/if}

				{#if ["RELECTURE", "VOTE_FINAL", "VALIDE", "REFUSE_AU_VOTE", "REALISATION", "TERMINE"].includes(sujet.status) && sujet.status !== "RELECTURE"}
					<p class="link"><a class="standalone-link" href="/sujets/{sujet.id}/compte-rendu">Compte rendu</a></p>
				{/if}

				{#if sujet.status === "TERMINE"}
					<p class="line">Ce sujet est terminé : {plural(data.taches.filter((t) => t.statut === "FAIT").length, "tâche faite", "tâches faites")}.</p>
				{/if}

				{#if data.canEditSujetAnonymatMode && !data.projectClosed}
					<details class="more">
						<summary>Plus d'options<span class="dflt">{" · Mode : "}{data.effectiveAnonymatMode.toLowerCase()}</span></summary>
						<form method="post" action={actionUrl("changerAnonymatSujet", "resume")} class="add-form" use:enhance={(input) => guard.wrap()(input)}>
							<div class="field">
								<label class="lbl" for="sujet-anonymat-mode">Confidentialité de ce sujet</label>
								<select id="sujet-anonymat-mode" name="mode">
									<option value="NOMINATIF" selected={data.effectiveAnonymatMode === "NOMINATIF"}>Nominatif</option>
									<option value="MIXTE" selected={data.effectiveAnonymatMode === "MIXTE"}>Mixte</option>
									<option value="ANONYME" selected={data.effectiveAnonymatMode === "ANONYME"}>Anonyme</option>
								</select>
							</div>
							<button type="submit" class="btn secondary">Enregistrer</button>
						</form>
					</details>
				{/if}
			</section>
		{:else if data.tab === "debat"}
			<h2 class="sr-only">Débat</h2>
			{#if newContributionsCount > 0}
				<p class="banner" role="status">
					{plural(newContributionsCount, "nouvelle contribution", "nouvelles contributions")}
					<button type="button" class="btn small secondary" onclick={() => location.reload()}>Afficher</button>
				</p>
			{/if}
			{#if data.balance}
				<ReasonBalance
					sujetId={sujet.id}
					balance={data.balance}
					full={data.voir && data.extra ? { side: data.voir, items: data.extra } : null}
					{names}
					{reactAction}
					canReact={data.isActive && sujet.status === "DEBAT" && !data.projectClosed}
					highlightId={data.highlightId}
				/>
			{/if}
		{:else if data.tab === "questions" || data.tab === "problemes" || data.tab === "choix"}
			<h2 class="sr-only">{data.tab === "questions" ? "Questions" : data.tab === "problemes" ? "Problèmes" : "Choix"}</h2>
			<ListRows
				rows={listFor.rows}
				total={listFor.total}
				allHref={sujetTabHref(sujet.id, data.tab, { tout: "1" })}
				empty={EMPTY[data.tab]}
				addHref={addHere ? contribHref(sujet.id, { onglet: data.tab }) : null}
			/>
		{:else if data.tab === "taches"}
			<h2 class="sr-only">Tâches</h2>
			{#if addHere}
				<div class="add-row"><a class="btn secondary" href={contribHref(sujet.id, { onglet: "taches" })} data-contrib><Icon name="plus" size={20} /><span>Ajouter</span></a></div>
			{/if}
			<TasksPanel
				sujetId={sujet.id}
				status={sujet.status}
				responsables={data.responsables}
				taches={data.taches}
				{names}
				me={data.userId}
				isAdmin={data.isAdmin}
				showAll={data.wantsAll}
			/>
		{/if}
	</div>

	<ContribDialog />
{/if}

<style>
	.stepline {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-2);
		margin: 0 0 var(--space-3);
	}

	.frise {
		display: inline-flex;
	}

	.step {
		margin: 0;
		color: var(--color-ink-soft);
		font-weight: 600;
	}

	.status {
		margin: 0 0 var(--space-3);
		color: var(--color-ink-soft);
	}

	.panel {
		max-width: 100%;
	}

	.description {
		margin: 0 0 var(--space-3);
		overflow-wrap: break-word;
	}

	.read-more > summary,
	.more > summary {
		min-height: 44px;
		display: flex;
		align-items: center;
		cursor: pointer;
		font-weight: 600;
		color: var(--color-accent-dark);
	}

	.dflt {
		font-weight: 400;
		color: var(--color-ink-soft);
	}

	.line,
	.hint {
		margin: 0 0 var(--space-3);
		color: var(--color-ink-soft);
	}

	.link {
		margin: 0;
	}

	.card.tint {
		margin: 0 0 var(--space-3);
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--color-accent);
		border-radius: var(--radius-card);
		background: var(--color-tint);
	}

	.card h3 {
		margin: 0 0 var(--space-2);
		font-size: var(--text-section);
	}

	.points {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.points li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-2);
	}

	.p-text {
		flex: 1 1 12rem;
		min-width: 0;
		font-weight: 600;
		overflow-wrap: break-word;
	}

	.points form {
		margin: 0;
	}

	.all {
		margin: var(--space-2) 0 0;
	}

	.add-row {
		margin: 0 0 var(--space-3);
	}

	.banner {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		margin: 0 0 var(--space-3);
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--color-accent);
		border-radius: var(--radius-card);
		background: var(--color-tint);
		font-weight: 600;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}

	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 6px;
		padding: 0.6rem 0.9rem;
	}
</style>
