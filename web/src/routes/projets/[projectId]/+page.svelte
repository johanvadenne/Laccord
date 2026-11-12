<script lang="ts">
	import EmptyState from "$lib/components/EmptyState.svelte";
	import Icon from "$lib/components/Icon.svelte";
	import IndicatorBubble from "$lib/components/IndicatorBubble.svelte";
	import MenuDetails from "$lib/components/MenuDetails.svelte";
	import ReadOnlyBanner from "$lib/components/ReadOnlyBanner.svelte";
	import StatusChip from "$lib/components/StatusChip.svelte";
	import { sujetChip } from "$lib/projectSections";
	import { SUJET_STATUS_LABELS } from "$lib/sujetLabels";
	import { actionIndicator, plural, shortActionLine } from "$lib/textHelpers";
	import type { PageData } from "./$types";

	let { data }: { data: PageData } = $props();

	const project = $derived(data.forbidden ? null : data.project);
	const topAction = $derived(!data.forbidden ? (data.actions[0] ?? null) : null);
	const otherActions = $derived(!data.forbidden ? data.actions.slice(1) : []);
	const linkedTotal = $derived(data.forbidden ? 0 : data.annoncesTotal + data.evenementsTotal + data.sondagesTotal);
	const hasDescription = $derived(!!project && !!(project.pourquoi || project.quoi || project.qui || project.quand));

	function actionHref(action: { kind: string; sujetId: string }): string {
		return action.kind === "RESPONSABLE" ? `/sujets/${action.sujetId}/realisation` : `/sujets/${action.sujetId}`;
	}
</script>

<svelte:head>
	<title>{project ? `${project.name} · Laccord` : "Projet · Laccord"}</title>
</svelte:head>

{#if data.forbidden || !project}
	<h1>Projet introuvable</h1>
	<p class="field-error" role="alert">Ce projet est introuvable ou vous n'y avez pas accès.</p>
	<p><a class="standalone-link" href="/groupes">Revenir à mes groupes</a></p>
{:else}
	<header class="head">
		<a class="back" href="/groupes/{data.groupId}" aria-label="Retour au groupe {data.groupName}"><Icon name="arrow-left" size={24} /></a>
		<div class="title">
			<h1 data-ugc>{project.name}</h1>
			<p class="ctx"><a class="standalone-link" href="/groupes/{data.groupId}" data-ugc>{data.groupName}</a></p>
		</div>
		<div class="head-actions">
			<!-- « Ajouter » (barre haute) porte déjà le contexte du projet : pas de second bouton ici. -->
			{#if data.isAdminOrModo}
				<MenuDetails id="project-menu" label="Plus d'actions pour le projet {project.name}" align="right" summaryClass="more-button">
					{#snippet summary()}<Icon name="ellipsis" size={22} />{/snippet}
					{#snippet children(close)}
						{#if data.closed}
							<a href="/projets/{project.id}/rouvrir" onclick={close}>Rouvrir le projet</a>
						{:else}
							<a href="/projets/{project.id}/cloturer" onclick={close}>Clore le projet</a>
						{/if}
					{/snippet}
				</MenuDetails>
			{/if}
		</div>
	</header>

	{#if data.closed && project.closedAt}
		<ReadOnlyBanner closedAt={project.closedAt} />
		<section class="bilan" aria-labelledby="h-bilan">
			<h2 id="h-bilan">Ce que nous avons accompli</h2>
			<p>
				{plural(data.accomplished.length, "sujet réalisé", "sujets réalisés")}{#if data.durationDays}{" · projet mené en " + plural(data.durationDays, "jour", "jours")}{/if}
			</p>
			{#if data.accomplished.length > 0}
				<ul>
					{#each data.accomplished as item (item.id)}
						<li><a href="/sujets/{item.id}" data-ugc>{item.title}</a></li>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}

	{#if topAction}
		<section class="todo" aria-labelledby="h-todo">
			<h2 id="h-todo">À faire pour vous</h2>
			<p class="todo-title" data-ugc>{topAction.title}</p>
			<p class="todo-text">{shortActionLine(topAction.libelle, 1) ?? topAction.libelle}</p>
			<a class="btn big" href={actionHref(topAction)}>{topAction.bouton}<span class="sr-only"> : {topAction.title}</span></a>
			{#if otherActions.length > 0}
				<details class="others">
					<summary>Voir {otherActions.length === 1 ? "l'autre" : `les ${otherActions.length} autres`}</summary>
					<ul>
						{#each otherActions as action (action.sujetId + action.kind)}
							<li>
								<span>{shortActionLine(action.libelle, 1) ?? action.libelle}</span>
								<a class="btn secondary small" href={actionHref(action)}>{action.bouton}<span class="sr-only"> : {action.title}</span></a>
							</li>
						{/each}
					</ul>
				</details>
			{/if}
		</section>
	{/if}

	{#if data.showSearch}
		<details class="more" open={data.q !== ""}>
			<summary>Rechercher un sujet</summary>
			<form method="get" role="search" class="search" aria-label="Rechercher un sujet du projet">
				<label for="q">Mot du titre</label>
				<div class="search-row">
					<input id="q" name="q" type="search" value={data.q} autocomplete="off" />
					<button type="submit" class="btn small">Rechercher</button>
				</div>
			</form>
		</details>
	{/if}

	{#if data.totalSujets === 0}
		<EmptyState message="Aucun sujet pour l'instant. Lancez la discussion ?">
			{#snippet action()}
				{#if !data.closed}<a class="btn" href="/ajouter?projet={project.id}" data-dialog>Ajouter</a>{/if}
			{/snippet}
		</EmptyState>
	{:else if data.groups.length === 0}
		<p class="empty-title">Aucun sujet ne correspond à « {data.q} ».</p>
	{:else}
		{#each data.groups as group (group.key)}
			{#if group.collapsed}
				<details class="stage">
					<summary class="stage-summary">{group.title} ({group.sujets.length})</summary>
					<ul class="sujets">
						{#each group.sujets as sujet (sujet.id)}
							{@const chip = sujet.outcome ? { label: sujet.outcome.word, icon: sujetChip(sujet.status, SUJET_STATUS_LABELS).icon, tone: "neutral" as const } : sujetChip(sujet.status, SUJET_STATUS_LABELS)}
							<li class="sujet">
								<a class="row" href="/sujets/{sujet.id}">
									<span class="row-main">
										<span class="row-title" data-ugc>{sujet.title}</span>
										<StatusChip label={chip.label} icon={chip.icon} tone={chip.tone} />
									</span>
									<span class="chev" aria-hidden="true"><Icon name="chevron-down" size={18} /></span>
								</a>
							</li>
						{/each}
					</ul>
				</details>
			{:else}
				<section class="stage" aria-labelledby="h-{group.key}">
					<h2 id="h-{group.key}">{group.title} ({group.sujets.length})</h2>
					<ul class="sujets">
						{#each group.sujets as sujet (sujet.id)}
							{@const chip = sujetChip(sujet.status, SUJET_STATUS_LABELS)}
							<li class="sujet">
								<a class="row" href="/sujets/{sujet.id}">
									<span class="row-main">
										<span class="row-title" data-ugc>{sujet.title}</span>
										<span class="row-meta">
											<StatusChip label={chip.label} icon={chip.icon} tone={chip.tone} />
											{#if sujet.info}<span class="info">{sujet.info}</span>{/if}
										</span>
									</span>
									{#if data.actionBySujet[sujet.id]}
										<IndicatorBubble indicateur={actionIndicator(data.actionBySujet[sujet.id] ?? 0)} />
									{/if}
									<span class="chev" aria-hidden="true"><Icon name="chevron-down" size={18} /></span>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		{/each}
	{/if}

	{#if hasDescription}
		<details class="about">
			<summary>À propos du projet</summary>
			<dl class="meta">
				{#if project.pourquoi}<div><dt>Pourquoi</dt><dd data-ugc>{project.pourquoi}</dd></div>{/if}
				{#if project.quoi}<div><dt>Quoi</dt><dd data-ugc>{project.quoi}</dd></div>{/if}
				{#if project.qui}<div><dt>Qui</dt><dd data-ugc>{project.qui}</dd></div>{/if}
				{#if project.quand}<div><dt>Quand</dt><dd data-ugc>{project.quand}</dd></div>{/if}
			</dl>
		</details>
	{/if}

	{#if linkedTotal > 0}
		<details class="linked">
			<summary>Annonces, événements et sondages du projet ({linkedTotal})</summary>
			<ul>
				{#if data.annoncesTotal > 0}
					<li><a href="/groupes/{data.groupId}/annonces?projet={project.id}">{plural(data.annoncesTotal, "annonce", "annonces")}</a></li>
				{/if}
				{#if data.evenementsTotal > 0}
					<li><a href="/groupes/{data.groupId}/agenda?projet={project.id}">{plural(data.evenementsTotal, "événement à venir", "événements à venir")}</a></li>
				{/if}
				{#if data.sondagesTotal > 0}
					<li><a href="/groupes/{data.groupId}/sondages?projet={project.id}">{plural(data.sondagesTotal, "sondage en cours", "sondages en cours")}</a></li>
				{/if}
			</ul>
		</details>
	{/if}
{/if}

<style>
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}

	.head {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		margin-bottom: var(--space-4);
	}

	.back {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		border-radius: var(--radius-button);
		color: var(--color-ink);
		flex-shrink: 0;
	}

	.back:hover {
		background: var(--color-sunken);
	}

	.title {
		flex: 1 1 12rem;
		min-width: 0;
	}

	h1 {
		margin: 0;
		font-size: var(--text-title);
		line-height: 1.25;
		overflow-wrap: break-word;
	}

	.ctx {
		margin: 0;
		font-size: var(--text-small);
		overflow-wrap: break-word;
	}

	.ctx a {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
	}

	.head-actions {
		display: flex;
		align-items: center;
		gap: var(--space-1);
		margin-left: auto;
	}

	:global(.more-button) {
		justify-content: center;
		color: var(--color-ink);
		width: 44px;
		min-width: 44px;
		padding: 0;
		flex-shrink: 0;
	}

	.bilan {
		background: var(--color-ok-bg);
		color: var(--color-ok-ink);
		border-radius: var(--radius-card);
		padding: var(--space-3) var(--space-4);
		margin-bottom: var(--space-4);
	}

	.bilan h2 {
		margin: 0 0 var(--space-1);
		font-size: var(--text-section);
	}

	.bilan a {
		color: inherit;
	}

	/* Action principale du projet : UN seul bouton plein. */
	.todo {
		background: var(--color-warning-bg);
		border: 1px solid var(--color-warning-border);
		border-radius: var(--radius-card);
		padding: var(--space-3);
		margin-bottom: var(--space-4);
	}

	.todo h2 {
		margin: 0 0 var(--space-1);
		font-size: var(--text-section);
	}

	.todo-title {
		margin: 0;
		font-weight: 700;
		overflow-wrap: break-word;
	}

	.todo-text {
		margin: 0 0 var(--space-3);
		color: var(--color-ink-soft);
		overflow-wrap: break-word;
	}

	.big {
		width: 100%;
		box-sizing: border-box;
	}

	.others summary {
		display: flex;
		align-items: center;
		min-height: 44px;
		font-weight: 600;
		color: var(--color-accent-dark);
		cursor: pointer;
	}

	.others ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.others li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		padding: var(--space-1) 0;
	}

	.search label {
		display: block;
		font-weight: 600;
		margin-bottom: var(--space-1);
	}

	.search-row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.search-row input {
		flex: 1 1 10rem;
		min-width: 0;
		min-height: 48px;
		padding: 0.5rem 0.75rem;
		border: 2px solid var(--color-field-border);
		border-radius: var(--radius-button);
		font: inherit;
	}

	.stage {
		margin-bottom: var(--space-4);
	}

	.stage h2,
	.stage-summary {
		margin: 0 0 var(--space-2);
		font-size: var(--text-section);
		font-weight: 700;
	}

	.stage-summary {
		display: flex;
		align-items: center;
		min-height: 44px;
		cursor: pointer;
	}

	.sujets {
		list-style: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		background: var(--color-surface);
		overflow: hidden;
	}

	.sujet + .sujet {
		border-top: 1px solid var(--color-border);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		min-height: 56px;
		padding: var(--space-2) var(--space-3);
		color: var(--color-ink);
		text-decoration: none;
	}

	.row:hover .row-title {
		text-decoration: underline;
	}

	.row:focus-visible {
		outline-offset: -3px;
	}

	.row-main {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		flex: 1 1 8rem;
		min-width: 0;
	}

	.row-title {
		font-weight: 600;
		overflow-wrap: break-word;
	}

	.row-meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-2);
	}

	.info {
		color: var(--color-ink-soft);
		font-size: var(--text-small);
	}

	.chev {
		display: inline-flex;
		color: var(--color-ink-soft);
		transform: rotate(-90deg);
	}

	.empty-title {
		font-weight: 700;
	}

	.about,
	.linked {
		margin-bottom: var(--space-3);
	}

	.about summary,
	.linked summary {
		display: flex;
		align-items: center;
		min-height: 44px;
		font-weight: 600;
		color: var(--color-accent-dark);
		cursor: pointer;
	}

	.meta {
		margin: 0;
	}

	.meta div {
		margin-bottom: var(--space-2);
	}

	.meta dt {
		font-weight: 700;
	}

	.meta dd {
		margin: 0;
		overflow-wrap: break-word;
	}

	.linked ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.linked li a {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
	}
</style>
