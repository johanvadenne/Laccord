<script lang="ts">
	import { enhance } from "$app/forms";
	import EmptyState from "$lib/components/EmptyState.svelte";
	import FilterChips from "$lib/components/FilterChips.svelte";
	import GroupTabs from "$lib/components/GroupTabs.svelte";
	import HelpButton from "$lib/components/HelpButton.svelte";
	import Icon from "$lib/components/Icon.svelte";
	import IndicatorBubble from "$lib/components/IndicatorBubble.svelte";
	import MemberLink from "$lib/components/MemberLink.svelte";
	import MenuDetails from "$lib/components/MenuDetails.svelte";
	import RequestsBanner from "$lib/components/RequestsBanner.svelte";
	import StatusChip from "$lib/components/StatusChip.svelte";
	import StatusMessage from "$lib/components/StatusMessage.svelte";
	import TabList from "$lib/components/TabList.svelte";
	import { formatLongDate } from "$lib/dates";
		import { groupColor, groupInitial } from "$lib/format";
	import { agendaHref, announcementsHref, groupTabHref, tabTitle } from "$lib/groupTab";
	import { afterNavigate, replaceState } from "$app/navigation";
	import { focusNoticeAfterNavigation } from "$lib/dialogFocus";
	import { page } from "$app/state";
	import { setUnreadCount } from "$lib/notificationsStream";
		import { actionIndicator, describeResume, plural, shortActionLine } from "$lib/textHelpers";
	import { cardTitle, kindLabel, primaryHref } from "$lib/todo";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const ROLE_LABELS: Record<string, string> = {
		ADMINISTRATEUR: "Administrateur",
		MODERATEUR: "Modérateur",
		MEMBRE: "Membre",
	};

	// R-232 : ouvrir le groupe efface ses nouveautés (jamais ses actions attendues, R-233). Fait ici, côté
	// navigateur, une fois la page réellement affichée : un `load` serveur peut être déclenché par un simple survol.
	// `$effect` (et non `onMount`) : le composant n'est pas remonté quand seul `params.id` change (groupe A -> B),
	// l'effet se relance donc dès que `data.group.id` ou `data.state` change ; la requête précédente est annulée.
	// `openedGroupId` est une valeur primitive dérivée : l'effet ne se relance pas quand les données du MÊME groupe sont rechargées.
	const openedGroupId = $derived(data.state === "actif" ? data.group.id : null);
	$effect(() => {
		const groupId = openedGroupId;
		if (groupId === null) return;
		const controller = new AbortController();
		void fetch(`/groupes/${encodeURIComponent(groupId)}/lu`, { method: "POST", signal: controller.signal })
			.then((response) => (response.ok ? response.json() : null))
			.then((body: { unreadCount: number } | null) => {
				if (!controller.signal.aborted && body && typeof body.unreadCount === "number") setUnreadCount(body.unreadCount);
			})
			.catch(() => {
				// Réseau indisponible ou requête annulée : les nouveautés restent affichées, sans message bloquant.
			});
		return () => controller.abort();
	});

	// Succès d'une création (boîte ou page) : le message est focalisé APRÈS la navigation (SvelteKit remet le focus sur <body>), puis l'adresse est
	// nettoyée (replaceState) pour qu'un rechargement ne rejoue ni le message ni la mise en évidence.
	afterNavigate(() => {
		const params = page.url.searchParams;
		if (!params.has("publie")) return;
		void focusNoticeAfterNavigation("creation-notice").then(() => {
			const clean = new URL(page.url);
			clean.searchParams.delete("publie");
			clean.searchParams.delete("nouvelle");
			replaceState(clean, page.state);
		});
	});

	// Tous les membres listés sont des membres actifs : chacun a une fiche.
	const participantLinks = $derived((data.state === "actif" ? data.participants : []).map((p) => ({ userId: p.userId, linkable: true })));
	// « Ajouter » depuis un onglet Annonces ou Agenda ouvre directement le bon formulaire (le serveur revérifie le droit).
	const addHref = $derived(
		`/ajouter?groupe=${encodeURIComponent(data.group.id)}${data.tab === "annonces" ? "&ajout=annonce" : data.tab === "agenda" ? (data.agendaTab?.view === "sondages" ? "&ajout=sondage" : "&ajout=evenement") : ""}`,
	);

	// « Prochaines étapes » : repliée dès qu'une autre carte d'attente existe ou que deux étapes sont faites (une seule carte ouverte par défaut).
	const stepsDone = $derived(data.state === "actif" && data.steps?.visible ? data.steps.steps.filter((s) => s.done).length : 0);
	const stepsOpen = $derived(data.state === "actif" && !data.todo && stepsDone < 2);
</script>

<svelte:head>
	<title>{data.state === "actif" && data.tab !== "projets" ? tabTitle(data.tab === "annonces" ? "Annonces" : data.tab === "agenda" ? "Agenda" : "Membres", data.group.name) : data.group.name ? `${data.group.name} · Laccord` : "Groupe · Laccord"}</title>
</svelte:head>

{#if data.state === "attente"}
	<h1><span data-ugc>{data.group.name}</span></h1>
	<p class="notice">
		<Icon name="clock" size={18} /> Votre demande est en attente de validation par l'administrateur. Vous pourrez ouvrir le groupe dès qu'elle sera acceptée.
	</p>
	{#if form && "error" in form && form.error}<StatusMessage tone="error" message={form.error} />{/if}
	<form method="post" action="?/annuler" class="inline">
		<button type="submit" class="btn secondary">Annuler ma demande</button>
	</form>
	<p><a class="standalone-link" href="/groupes">Revenir à mes groupes</a></p>
{:else}
	<header class="group-head">
		<a class="back" href="/groupes" aria-label="Retour à mes groupes"><Icon name="arrow-left" size={22} /></a>
		<span class="initial" style:background={groupColor(data.group.id)} aria-hidden="true">{groupInitial(data.group.name)}</span>
		<div class="title">
			<h1 data-ugc>{data.group.name}</h1>
			<p class="role">{ROLE_LABELS[data.role] ?? "Membre"}</p>
		</div>
		<div class="head-actions">
			{#if data.isAdmin}
				<a class="btn secondary small" href="/groupes/{data.group.id}/inviter" data-dialog>Inviter</a>
			{/if}
			<MenuDetails id="group-menu" label="Plus d'actions pour le groupe {data.group.name}" align="right" summaryClass="more-button">
				{#snippet summary()}<Icon name="ellipsis" size={22} />{/snippet}
				{#snippet children(close)}
					{#if data.isAdmin}
						<a href="/groupes/{data.group.id}/parametres" onclick={close}>Paramètres du groupe</a>
					{/if}
					{#if data.isAdminOrModo}<a href="/groupes/{data.group.id}/moderation" onclick={close}>Modération</a>{/if}
					{#if !data.isAdmin}
						<!-- Réglages PERSONNELS seulement (notifications, sanctions) : cette page ne montre rien de réservé à l'administrateur. -->
						<a href="/groupes/{data.group.id}/parametres" onclick={close}>Mes réglages dans ce groupe</a>
					{/if}
					{#if data.isAdmin}<a href="/groupes/{data.group.id}/parametres/transfert" onclick={close}>Transférer l'administration</a>{/if}
					<hr />
					<a href="/groupes/{data.group.id}/quitter" onclick={close}>Quitter le groupe</a>
				{/snippet}
			</MenuDetails>
		</div>
	</header>

	<!-- Régions de résultat toujours présentes (le texte y est injecté : une région créée avec son texte n'est pas annoncée). -->
	<StatusMessage tone="success" message={form && "message" in form ? form.message : ""} />
	<StatusMessage tone="error" message={form && "error" in form ? form.error : ""} />

	{#if data.tab === "projets"}
		{#if data.todo}
			<section class="todo-here" aria-labelledby="h-ici">
				<h2 id="h-ici">À faire ici</h2>
				<ul>
					{#each data.todo.lines as action (action.id)}
						{@const href = primaryHref(action)}
						<li>
							{#if href}
								<a class="line" {href}>
									<StatusChip label={kindLabel(action)} icon="alert" tone="action" />
									<span class="line-title" data-ugc={action.kind === "ADHESION" || action.kind === "EVENEMENT_VALIDATION" ? undefined : ""}>{cardTitle(action)}</span>
									<span class="chev" aria-hidden="true"><Icon name="chevron-down" size={18} /></span>
								</a>
							{:else}
								<span class="line"><StatusChip label={kindLabel(action)} icon="alert" tone="action" /><span class="line-title">{cardTitle(action)}</span></span>
							{/if}
						</li>
					{/each}
				</ul>
				{#if data.todo.others > 0}
					<a class="btn ghost small" href="/a-faire">Voir {data.todo.others === 1 ? "l'autre" : `les ${data.todo.others} autres`}</a>
				{/if}
			</section>
		{:else if data.steps?.visible}
			<details class="steps" open={stepsOpen}>
				<summary>
					<span class="steps-title">Prochaines étapes</span>
					<span class="chev" aria-hidden="true"><Icon name="chevron-down" size={18} /></span>
				</summary>
				<ul>
					{#each data.steps.steps as step (step.key)}
						<li class:done={step.done}>
							<span class="box" aria-hidden="true">{step.done ? "✓" : ""}</span>
							<span class="sr-only">{step.done ? "Fait : " : "À faire : "}</span>
							{#if step.done}{step.label}{:else}<a href={step.href}>{step.label}</a>{/if}
						</li>
					{/each}
				</ul>
				<form method="post" action="?/fermerEtapes" use:enhance>
					<button type="submit" class="btn ghost small">Fermer cette carte</button>
				</form>
			</details>
		{/if}
	{/if}

	<GroupTabs groupId={data.group.id} active={data.tab} requests={data.isAdmin ? data.requests.length : 0} />

	{#if data.tab === "projets"}
		<FilterChips
			label="Afficher les projets"
			items={[
				{ key: "en-cours", label: "En cours", href: groupTabHref(data.group.id, "projets"), current: data.filter === "en-cours" },
				{ key: "clos", label: "Clos", href: groupTabHref(data.group.id, "projets", "clos"), current: data.filter === "clos" },
			]}
		/>

		{#if data.filter === "en-cours"}
			{#if data.open.length === 0}
				<EmptyState message={data.isAdminOrModo ? "Pas encore de projet. Lancez le premier ?" : "Pas encore de projet. Vous serez prévenu dès qu'il y en aura un."}>
					{#snippet action()}
						{#if data.isAdminOrModo}<a class="btn" href={addHref} data-dialog>Ajouter</a>{/if}
						<HelpButton id="aide-projets" subject="les projets" text="Un projet réunit les sujets de débat d'un même thème ou chantier, par exemple « Aménagement du lac »." />
					{/snippet}
				</EmptyState>
			{:else}
				<ul class="cards">
					{#each data.open as project (project.id)}
						<li class="card">
							<a class="card-link" href="/projets/{project.id}">
								<span class="card-text">
									<span class="card-name" data-ugc>{project.name}</span>
									<span class="card-info" class:urgent={project.actionsAttendues > 0}>{shortActionLine(project.ligneAction, project.actionsAttendues) ?? describeResume(project.resume)}</span>
								</span>
								<IndicatorBubble indicateur={actionIndicator(project.actionsAttendues)} />
								<span class="chev" aria-hidden="true"><Icon name="chevron-down" size={18} /></span>
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		{:else}
			{#if data.closedTotal > 0}
				<details class="more" open={data.q !== ""}>
					<summary>Rechercher un projet clos</summary>
					<form method="get" role="search" class="search" aria-label="Rechercher un projet clos">
						<input type="hidden" name="filtre" value="clos" />
						<label for="q">Nom du projet</label>
						<div class="search-row">
							<input id="q" name="q" type="search" value={data.q} autocomplete="off" />
							<button type="submit" class="btn small">Rechercher</button>
						</div>
					</form>
				</details>
			{/if}
			{#if data.closed.length === 0}
				<EmptyState message={data.q ? `Aucun projet clos ne correspond à « ${data.q} ».` : "Aucun projet clos pour l'instant."} />
			{:else}
				<ul class="cards">
					{#each data.closed as project (project.id)}
						<li class="card closed">
							<a class="card-link" href="/projets/{project.id}">
								<span class="card-text">
									<span class="card-name" data-ugc>{project.name}</span>
									<span class="card-info">{#if project.closedAt}Clos le {formatLongDate(project.closedAt)} · {/if}{describeResume(project.resume, { closed: true })}</span>
								</span>
								<span class="lock" aria-hidden="true"><Icon name="lock" size={18} /></span>
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		{/if}
	{:else if data.tab === "annonces"}
		{#if data.creation}<StatusMessage tone="success" message={data.creation.message} focusable id="creation-notice" />{/if}
		{#if data.tabFailed || !data.annoncesTab}
			<StatusMessage tone="error" message="Les annonces ne peuvent pas être lues pour le moment. Réessayez dans un instant." />
		{:else}
			{@const tab = data.annoncesTab}
			<FilterChips
				label="Afficher les annonces"
				items={[
					{ key: "en-cours", label: "En cours", href: announcementsHref(data.group.id), current: tab.list === "en-cours" },
					{ key: "archives", label: "Archives", href: announcementsHref(data.group.id, "archives"), current: tab.list === "archives" },
					...(tab.canSeeRetired ? [{ key: "retirees", label: "Retirées", href: announcementsHref(data.group.id, "retirees"), current: tab.list === "retirees" }] : []),
				]}
			/>
			{#if tab.total === 0}
				<EmptyState message={tab.list === "en-cours" ? "Rien à lire pour l'instant." : tab.list === "archives" ? "Aucune annonce archivée." : "Aucune annonce retirée."}>
					{#snippet action()}
						{#if data.isAdminOrModo && tab.list === "en-cours"}<a class="btn" href={addHref} data-dialog>Ajouter</a>{/if}
					{/snippet}
				</EmptyState>
			{:else}
				<TabList rows={tab.rows} hidden={tab.hidden} allHref={tab.allHref} />
			{/if}
		{/if}
	{:else if data.tab === "agenda"}
		{#if data.creation}<StatusMessage tone="success" message={data.creation.message} focusable id="creation-notice" />{/if}
		{#if data.tabFailed || !data.agendaTab}
			<StatusMessage tone="error" message="L'agenda ne peut pas être lu pour le moment. Réessayez dans un instant." />
		{:else}
			{@const tab = data.agendaTab}
			<FilterChips
				label="Afficher l'agenda"
				items={[
					{ key: "evenements", label: "Événements", href: agendaHref(data.group.id), current: tab.view === "evenements" },
					{ key: "sondages", label: "Sondages", href: agendaHref(data.group.id, "sondages"), current: tab.view === "sondages" },
				]}
			/>
			{#if tab.total === 0 && tab.finishedTotal === 0}
				<EmptyState message={tab.view === "evenements" ? "Rien de prévu pour l'instant." : "Aucun sondage pour l'instant."}>
					{#snippet action()}
						{#if tab.view === "evenements" || data.isAdminOrModo}<a class="btn" href={addHref} data-dialog>Ajouter</a>{/if}
					{/snippet}
				</EmptyState>
			{:else}
				{#if tab.total === 0}
					<p class="quiet">{tab.view === "evenements" ? "Rien de prévu pour l'instant." : "Aucun sondage en cours."}</p>
				{:else}
					<TabList rows={tab.rows} hidden={tab.hidden} allHref={tab.allHref} />
				{/if}
				{#if tab.view === "sondages" && tab.finishedTotal > 0}
					<details class="finished">
						<summary>Terminés ({tab.finishedTotal})</summary>
						<TabList rows={tab.finishedRows} hidden={tab.finishedHidden} allHref="/groupes/{data.group.id}/sondages?onglet=termines" />
					</details>
				{/if}
			{/if}
			{#if tab.view === "evenements"}
				<p class="links"><a class="standalone-link" href="/groupes/{data.group.id}/agenda?vue=calendrier">Voir le calendrier</a></p>
			{/if}
		{/if}
	{:else}
		{#if data.isAdmin}
			{#if data.requestsFailed}
				<StatusMessage tone="warning" message="Les demandes d'adhésion ne peuvent pas être lues pour le moment. Réessayez dans un instant." />
			{/if}
			<RequestsBanner requests={data.requests} allHref="/groupes/{data.group.id}/membres" />
		{/if}
		<h2 id="liste-membres" tabindex="-1" class="section-title">{plural(data.participants.length, "membre", "membres")}</h2>
		{#if data.isAdmin}<p class="manage-hint">Ouvrez un membre pour gérer son rôle.</p>{/if}
		<ul class="people" aria-labelledby="liste-membres">
			{#each data.participants as person (person.userId)}
				<li>
					<span class="person-name"><MemberLink list groupId={data.group.id} userId={person.userId} label={person.name ?? "(nom non renseigné)"} members={participantLinks} />{#if person.userId === data.userId}<span class="muted">&nbsp;(vous)</span>{/if}{#if person.suspended}<span class="muted"> · suspendu</span>{/if}{#if person.principalName}<span class="muted" data-ugc> · {person.principalName}</span>{/if}</span>
					{#if person.role !== "MEMBRE"}<span class="role-badge">{ROLE_LABELS[person.role]}</span>{/if}
				</li>
			{/each}
		</ul>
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

	.group-head {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		margin-bottom: var(--space-2);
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

	.initial {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		border-radius: var(--radius-button);
		color: #fff;
		font-weight: 700;
		font-size: 1.25rem;
		flex-shrink: 0;
	}

	/* Sous 30 rem (375 px), l'initiale décorative cède sa place à « Inviter » et au menu : l'en-tête tient sur une seule rangée. */
	@media (max-width: 30rem) {
		.initial {
			display: none;
		}
	}

	.title {
		flex: 1 1 7rem;
		min-width: 0;
	}

	h1 {
		margin: 0;
		font-size: var(--text-title);
		line-height: 1.25;
		overflow-wrap: break-word;
	}

	.role {
		margin: 0;
		color: var(--color-ink-soft);
		font-size: var(--text-small);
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

	.notice {
		background: var(--color-warning-bg);
		border: 1px solid var(--color-warning-border);
		border-radius: var(--radius-card);
		padding: var(--space-3) var(--space-4);
	}

	.inline {
		margin: var(--space-3) 0;
	}

	/* Carte « À faire ici » (miel) : trois lignes au plus. */
	.todo-here {
		background: var(--color-warning-bg);
		border: 1px solid var(--color-warning-border);
		border-radius: var(--radius-card);
		padding: var(--space-2) var(--space-3);
		margin: 0 0 var(--space-3);
	}

	.todo-here h2,
	.steps-title {
		margin: 0 0 var(--space-1);
		font-size: var(--text-section);
		font-weight: 700;
	}

	.todo-here ul,
	.steps ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-3);
		min-height: 44px;
		padding: 0;
		color: var(--color-ink);
		text-decoration: none;
	}

	a.line:hover .line-title {
		text-decoration: underline;
	}

	.line-title {
		flex: 1 1 8rem;
		min-width: 0;
		font-weight: 600;
		overflow-wrap: break-word;
	}

	.chev {
		display: inline-flex;
		color: var(--color-ink-soft);
		transform: rotate(-90deg);
	}

	/* Carte « Prochaines étapes » repliable. */
	.steps {
		border: 1px solid var(--color-accent);
		border-radius: var(--radius-card);
		background: var(--color-tint);
		padding: 0 var(--space-4) var(--space-2);
		margin: 0 0 var(--space-4);
	}

	.steps summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		min-height: 48px;
		cursor: pointer;
		list-style: none;
	}

	.steps summary::-webkit-details-marker {
		display: none;
	}

	.steps summary .chev {
		transform: none;
	}

	.steps[open] summary .chev {
		transform: rotate(180deg);
	}

	.steps li {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 44px;
	}

	.steps .box {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.4rem;
		height: 1.4rem;
		border: 2px solid var(--color-accent-dark);
		border-radius: 4px;
		font-weight: 800;
		flex-shrink: 0;
	}

	.steps li a {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
	}

	.steps li.done {
		color: var(--color-ink-soft);
		text-decoration: line-through;
	}

	/* Filtre En cours / Clos et bouton Ajouter de la page. */
	.cards {
		list-style: none;
		margin: 0 0 var(--space-4);
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.card {
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		background: var(--color-surface);
		box-shadow: var(--shadow-card);
	}

	.card.closed {
		background: var(--color-sunken);
	}

	.card-link {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		padding: var(--space-2) var(--space-3);
		color: inherit;
		text-decoration: none;
		min-height: 76px;
		border-radius: var(--radius-card);
	}

	.card-link:hover .card-name {
		text-decoration: underline;
	}

	.card-text {
		display: flex;
		flex-direction: column;
		flex: 1 1 8rem;
		min-width: 0;
	}

	.card-name {
		font-weight: 700;
		font-size: 1.125rem;
		overflow-wrap: break-word;
	}

	.card-info {
		color: var(--color-ink-soft);
		font-size: var(--text-small);
		overflow-wrap: break-word;
	}

	.card-info.urgent {
		color: var(--color-warn-ink);
		font-weight: 600;
	}

	.lock {
		color: var(--color-ink-soft);
	}

	.search {
		margin-bottom: var(--space-3);
	}

	.search label {
		font-weight: 600;
		display: block;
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

	.quiet {
		margin: 0 0 var(--space-3);
		color: var(--color-ink-soft);
	}

	.finished > summary {
		display: flex;
		align-items: center;
		min-height: 56px;
		font-weight: 600;
		cursor: pointer;
	}

	.links {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
	}

	.section-title {
		font-size: var(--text-section);
		margin: 0 0 var(--space-2);
	}

	.section-title:focus {
		outline: none;
	}

	.people {
		list-style: none;
		margin: 0 0 var(--space-8);
		padding: 0;
	}

	.people li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-3);
		min-height: 52px;
		border-bottom: 1px solid var(--color-border);
	}

	.person-name {
		font-weight: 600;
		min-width: 0;
		overflow-wrap: break-word;
	}

	.muted {
		color: var(--color-ink-soft);
		font-weight: 400;
	}

	.role-badge {
		border: 1px solid var(--color-accent);
		color: var(--color-accent-dark);
		border-radius: var(--radius-pill);
		padding: 0.1rem 0.7rem;
		font-size: var(--text-chip);
		font-weight: 600;
		/* Un rôle ne se coupe jamais au milieu d'un mot (200 %) : la ligne passe à la suivante. */
		white-space: nowrap;
	}

	.people :global(.member-link) {
		min-height: 44px;
	}

	.manage-hint {
		margin: 0 0 var(--space-2);
		color: var(--color-ink-soft);
		font-size: var(--text-small);
	}
</style>
