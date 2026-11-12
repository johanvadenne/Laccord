<script lang="ts">
	import { onMount, tick } from "svelte";
	import { enhance } from "$app/forms";
	import type { SubmitFunction } from "@sveltejs/kit";
	import type { TodoActionDto, TodoResponse } from "@laccord/api/contract";
	import EmptyState from "$lib/components/EmptyState.svelte";
	import HelpButton from "$lib/components/HelpButton.svelte";
	import Icon from "$lib/components/Icon.svelte";
	import StatusMessage from "$lib/components/StatusMessage.svelte";
	import TodoCard from "$lib/components/TodoCard.svelte";
	import VisuallyHidden from "$lib/components/VisuallyHidden.svelte";
	import { lastHomeEvent } from "$lib/notificationsStream";
	import {
		accessibleSuffix,
		cardContext,
		cardTitle,
		greetingName,
		isStaleSnapshot,
		hasVisibleTodoChange,
		kindLabel,
		KIND_META,
		mergeTodoUpdate,
		primaryHref,
		primaryLabel,
		summaryText,
		whenFullText,
		whenText,
	} from "$lib/todo";
	import type { ActionData, PageData } from "./$types";

	const POLL_INTERVAL_MS = 60_000;
	const ACTION_NOTE_MS = 8000;
	const HELP = "Les plus urgentes sont en haut. Chaque carte mène à une seule action, tous vos groupes confondus.";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	// Liste affichée : repart des données serveur à chaque navigation / action, puis reçoit les mises à jour en direct sans bouger (R-222).
	let shown = $derived<TodoActionDto[]>(data.todo?.actions ?? []);
	let total = $derived<number>(data.todo?.total ?? 0);
	let nouveautes = $derived<TodoResponse["nouveautes"]>(data.todo?.nouveautes ?? []);
	let generatedAt = $derived<string | null>(data.todo?.generatedAt ?? null);
	// L'état d'erreur de chargement disparaît dès qu'une relecture réussit.
	let loadError = $derived<string | null>(data.loadError);
	// Instantané plus récent dont la liste (ajout, retrait, ordre) diffère : en attente du retour sur l'écran ou de « Actualiser la liste ».
	let pendingFresh = $state<TodoResponse | null>(null);
	// Deux régions distinctes : la mise à jour en direct et le résultat d'une action (effacé après quelques secondes).
	let liveNote = $state("");
	let actionNote = $state("");
	let liveNoteTimer: ReturnType<typeof setTimeout> | null = null;
	let actionNoteTimer: ReturnType<typeof setTimeout> | null = null;
	let inFlight: AbortController | null = null;
	let list: HTMLUListElement | undefined = $state();
	let title: HTMLHeadingElement | undefined = $state();
	let emptyMessage: HTMLElement | undefined = $state();

	const now = $derived(generatedAt ? new Date(generatedAt) : new Date(0));
	const name = $derived(greetingName(data.user?.name ?? null));
	const hasCards = $derived(shown.length > 0);

	$effect(() => {
		void data.todo;
		pendingFresh = null;
	});

	// Le résultat d'une action n'est pas affiché indéfiniment.
	$effect(() => {
		const message = form && "message" in form ? (form.message as string) : "";
		if (!message) return;
		actionNote = message;
		if (actionNoteTimer) clearTimeout(actionNoteTimer);
		actionNoteTimer = setTimeout(() => (actionNote = ""), ACTION_NOTE_MS);
	});

	function announce(text: string): void {
		liveNote = text;
		if (liveNoteTimer) clearTimeout(liveNoteTimer);
		liveNoteTimer = setTimeout(() => (liveNote = ""), 6000);
	}

	/** Relit la liste. `applyList` : on revient sur l'écran, la nouvelle liste est appliquée tout de suite ; sinon seul le contenu change. */
	async function reload(applyList: boolean): Promise<void> {
		inFlight?.abort();
		const controller = new AbortController();
		inFlight = controller;
		let body: TodoResponse;
		try {
			const response = await fetch("/accueil/donnees?liste=a-faire", { headers: { accept: "application/json" }, signal: controller.signal });
			if (!response.ok || controller.signal.aborted) return;
			body = (await response.json()) as TodoResponse;
		} catch {
			return;
		}
		if (controller.signal.aborted || !Array.isArray(body.actions)) return;
		if (isStaleSnapshot(body.generatedAt, generatedAt)) return;
		const wasError = loadError !== null;
		loadError = null;
		const merged = mergeTodoUpdate(shown, body.actions);
		const next = applyList || wasError ? body.actions : merged.items;
		const changed = hasVisibleTodoChange(shown, next);
		if (applyList || wasError) {
			shown = body.actions;
			pendingFresh = null;
		} else {
			shown = merged.items;
			pendingFresh = merged.listChanged ? body : null;
		}
		total = body.total;
		nouveautes = body.nouveautes;
		generatedAt = body.generatedAt;
		if (changed && !wasError) announce("Liste mise à jour.");
	}

	function applyPending(): void {
		const fresh = pendingFresh;
		pendingFresh = null;
		if (!fresh) return;
		shown = fresh.actions;
		total = fresh.total;
		nouveautes = fresh.nouveautes;
		generatedAt = fresh.generatedAt;
	}

	onMount(() => {
		let first = true;
		let timer: ReturnType<typeof setTimeout> | null = null;
		const stop = lastHomeEvent.subscribe(() => {
			if (first) {
				first = false;
				return;
			}
			if (timer) clearTimeout(timer);
			timer = setTimeout(() => void reload(false), 700);
		});
		const onVisible = () => {
			if (document.visibilityState === "visible") {
				if (timer) clearTimeout(timer);
				void reload(true);
			}
		};
		document.addEventListener("visibilitychange", onVisible);
		const poll = setInterval(() => {
			if (document.visibilityState === "visible") void reload(false);
		}, POLL_INTERVAL_MS);
		return () => {
			clearInterval(poll);
			stop();
			inFlight?.abort();
			if (timer) clearTimeout(timer);
			if (liveNoteTimer) clearTimeout(liveNoteTimer);
			if (actionNoteTimer) clearTimeout(actionNoteTimer);
			document.removeEventListener("visibilitychange", onVisible);
		};
	});

	/**
	 * Après une réponse réussie, la carte disparaît de la liste : le focus passe à la carte qui prend sa place (son bouton principal),
	 * à défaut à la phrase de l'état vide, à défaut au titre. Il ne tombe jamais sur <body>. En cas d'erreur, le message de la carte
	 * (role="alert") le prend.
	 */
	const afterAnswer: SubmitFunction = ({ formElement }) => {
		const item = formElement.closest("li");
		const index = list && item ? Array.from(list.children).indexOf(item) : -1;
		return async ({ result, update }) => {
			await update({ reset: false });
			await tick();
			if (result.type !== "success") return;
			const primaries = list ? Array.from(list.querySelectorAll<HTMLElement>("[data-primary]")) : [];
			const target = primaries[Math.min(Math.max(index, 0), primaries.length - 1)] ?? emptyMessage ?? title;
			target?.focus();
		};
	};

	const formError = $derived(form && "error" in form ? (form.error as string) : null);
	const formEventId = $derived(form && "eventId" in form ? (form.eventId as string | null) : null);
	const formAnnouncementId = $derived(form && "announcementId" in form ? (form.announcementId as string | null) : null);
	const ficheFor = $derived(form && "fiche" in form && form.fiche ? formEventId : null);
</script>

<svelte:head>
	<title>À faire · Laccord</title>
</svelte:head>

{#if loadError}
	<h1 tabindex="-1" bind:this={title}>À faire</h1>
	<StatusMessage tone="error" message={loadError} />
	<div class="retry"><a class="btn primary" href="/a-faire" data-sveltekit-reload>Réessayer</a></div>
{:else}
	<header class="intro">
		<h1 tabindex="-1" bind:this={title}>{name ? `Bonjour ${name}` : "Bonjour"}</h1>
		{#if total > 0}
			<div class="summary">
				<p>{summaryText(total)}</p>
				<HelpButton id="aide-a-faire" subject="comment lire cette liste" text={HELP} />
			</div>
		{/if}
	</header>

	<!-- Régions de statut présentes dès le départ (une région ajoutée en même temps que son texte n'est pas annoncée). -->
	<StatusMessage tone="success" message={actionNote || null} />
	<StatusMessage tone="info" message={liveNote || null} />
	<StatusMessage tone="info" message={pendingFresh ? "La liste a changé." : null} />
	{#if pendingFresh}
		<div class="order-note"><button type="button" class="btn" onclick={applyPending}>Actualiser la liste</button></div>
	{/if}

	{#if hasCards}
		<h2 class="sr-only">À faire maintenant</h2>
		<ul class="cards" bind:this={list} aria-label="À faire maintenant">
			{#each shown as action (action.id)}
				{@const meta = KIND_META[action.kind]}
				{@const href = primaryHref(action)}
				<li>
					<TodoCard
						id="carte-{action.id.replace(/[^A-Za-z0-9_-]/g, '-')}"
						kind={kindLabel(action)}
						icon={meta.icon}
						title={cardTitle(action)}
						ugcTitle={action.kind !== "ADHESION" && action.kind !== "EVENEMENT_VALIDATION"}
						context={cardContext(action)}
						when={whenText(action, now)}
						whenFull={whenFullText(action, now)}
					>
						{#snippet actions()}
							{#if action.kind === "EVENEMENT_REPONSE" && action.eventId}
								{#if ficheFor === action.eventId && href}
									<a class="btn primary" {href} data-primary>Répondre<VisuallyHidden> : {action.title}</VisuallyHidden></a>
								{:else}
									<form method="post" action="?/repondre" use:enhance={afterAnswer} class="inline">
										<input type="hidden" name="eventId" value={action.eventId} />
										<button type="submit" name="reponse" value="VIENT" class="btn primary" data-primary>Je viens<VisuallyHidden> : {action.title}</VisuallyHidden></button>
										<button type="submit" name="reponse" value="NE_VIENT_PAS" class="btn ghost">Je ne viens pas<VisuallyHidden> : {action.title}</VisuallyHidden></button>
									</form>
								{/if}
							{:else if action.kind === "ANNONCE_LECTURE" && action.announcementId}
								<form method="post" action="?/lire" use:enhance={afterAnswer} class="inline">
									<input type="hidden" name="announcementId" value={action.announcementId} />
									<button type="submit" class="btn primary" data-primary>J'ai lu<VisuallyHidden> : {action.title}</VisuallyHidden></button>
								</form>
								{#if href}<a class="btn ghost" {href}>Lire<VisuallyHidden> : {action.title}</VisuallyHidden></a>{/if}
							{:else if href}
								<a class="btn primary" {href} data-primary>
									{primaryLabel(action.kind)}{#if accessibleSuffix(action)}<VisuallyHidden> : {accessibleSuffix(action)}</VisuallyHidden>{/if}
								</a>
							{/if}
						{/snippet}
					</TodoCard>
					{#if formError && ((action.eventId && formEventId === action.eventId) || (action.announcementId && formAnnouncementId === action.announcementId))}
						<div class="card-error"><StatusMessage tone="error" message={formError} focusable /></div>
					{/if}
				</li>
			{/each}
		</ul>
	{:else if data.noGroup}
		<EmptyState message="Vous n'êtes dans aucun groupe pour le moment." bind:messageEl={emptyMessage}>
			{#snippet action()}
				<span class="two">
					<a class="btn primary" href="/groupes/nouveau">Créer un groupe</a>
					<a class="btn" href="/rejoindre">Rejoindre un groupe</a>
				</span>
			{/snippet}
		</EmptyState>
	{:else}
		<EmptyState message="Rien ne vous attend pour le moment." bind:messageEl={emptyMessage}>
			{#snippet action()}
				<a class="btn primary" href="/groupes">Voir mes groupes</a>
			{/snippet}
		</EmptyState>
	{/if}

	{#if formError && !hasCards}
		<StatusMessage tone="error" message={formError} focusable />
	{/if}

	{#if nouveautes.length > 0}
		<details class="news">
			<summary>
				<span>Du nouveau</span>
				<span class="n">{nouveautes.reduce((sum, g) => sum + g.count, 0)}</span>
				<span class="chev"><Icon name="chevron-down" size={18} /></span>
			</summary>
			<ul>
				{#each nouveautes as g (g.groupId)}
					<li>
						<a href="/groupes/{g.groupId}"><span data-ugc>{g.groupName}</span><span class="count">{g.count === 1 ? "1 nouveauté" : `${g.count} nouveautés`}</span></a>
					</li>
				{/each}
			</ul>
		</details>
	{/if}
{/if}

<style>
	.intro {
		margin-bottom: var(--space-3);
	}

	h1 {
		margin: var(--space-2) 0 0;
		font-size: var(--text-title);
	}

	h1:focus {
		outline: none;
	}

	.summary {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0 var(--space-1);
		color: var(--color-ink-soft);
	}

	.summary p {
		margin: 0;
	}

	.summary :global(p.text),
	.summary :global(details.fallback) {
		flex-basis: 100%;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		padding: 0;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
		border: 0;
	}

	.cards {
		list-style: none;
		margin: var(--space-3) 0 var(--space-4);
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.card-error {
		margin-top: var(--space-2);
	}

	.inline {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		margin: 0;
	}

	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 48px;
		padding: 0 1.25rem;
		border: 2px solid var(--color-accent);
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--color-accent-dark);
		font: inherit;
		font-weight: 600;
		text-align: center;
		text-decoration: none;
		cursor: pointer;
	}

	.btn:hover {
		background: var(--color-tint);
	}

	.btn.primary {
		background: var(--color-accent);
		color: var(--color-accent-contrast);
	}

	.btn.primary:hover {
		background: var(--color-accent-dark);
	}

	.btn.ghost {
		border-color: transparent;
		text-decoration: underline;
		padding: 0 0.75rem;
	}

	.two {
		display: inline-flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--space-2);
	}

	.retry,
	.order-note {
		margin-top: var(--space-3);
	}

	.news {
		margin-top: var(--space-4);
		background: var(--color-surface);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		padding: 0 var(--space-4);
	}

	.news summary {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 48px;
		cursor: pointer;
		list-style: none;
		font-weight: 700;
		color: var(--color-accent-dark);
	}

	.news summary::-webkit-details-marker {
		display: none;
	}

	.chev {
		display: inline-flex;
		margin-left: auto;
		transition: transform 0.15s;
	}

	.news[open] .chev {
		transform: rotate(180deg);
	}

	.n {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 1.75rem;
		height: 1.75rem;
		padding: 0 0.5rem;
		border-radius: var(--radius-pill);
		background: var(--color-news);
		color: var(--color-bubble-ink);
		font-size: var(--text-chip);
		font-weight: 700;
	}

	.news ul {
		list-style: none;
		margin: 0;
		padding: 0 0 var(--space-2);
	}

	.news a {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: var(--space-3);
		min-height: 44px;
		color: var(--color-ink);
		text-decoration: none;
		font-weight: 600;
	}

	.count {
		color: var(--color-ink-soft);
		font-weight: 400;
		font-size: var(--text-small);
		white-space: nowrap;
	}
</style>
