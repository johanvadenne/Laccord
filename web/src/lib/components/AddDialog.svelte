<script lang="ts">
	import { afterNavigate, goto } from "$app/navigation";
	import type { SubmitFunction } from "@sveltejs/kit";
	import { onMount, tick } from "svelte";
	import { parseDialogHref, type AddRow, type DialogTarget } from "$lib/addOptions";
	import { parseDialogPayload, type DialogPayload, type InviteLink } from "$lib/dialogPayload";
	import { firstField, focusFirstError, focusNoticeAfterNavigation } from "$lib/dialogFocus";
	import { toCreationState, type CreationState } from "$lib/creationState";
	import { GENERIC_ERROR, toFormState, type FormState } from "$lib/formState";
	import AddList from "./AddList.svelte";
	import AnnouncementForm from "./AnnouncementForm.svelte";
	import Dialog from "./Dialog.svelte";
	import EventForm from "./EventForm.svelte";
	import GroupForm from "./GroupForm.svelte";
	import InviteForm from "./InviteForm.svelte";
	import PollForm from "./PollForm.svelte";
	import ProjectForm from "./ProjectForm.svelte";
	import StatusMessage from "./StatusMessage.svelte";
	import SujetForm from "./SujetForm.svelte";

	/**
	 * Boîte « Ajouter » et boîte « Inviter » (tranche 19). Les déclencheurs sont de VRAIS liens portant `data-dialog` (`/ajouter`,
	 * `/groupes/nouveau`, `/groupes/{id}/inviter`…) : sans JavaScript, ils ouvrent la page de repli ; avec JavaScript, ce composant
	 * intercepte le clic et affiche le MÊME formulaire dans une boîte. Les formulaires sont les mêmes composants que ceux des pages et
	 * postent vers la même action serveur ; seule la réponse est traitée ici (erreur dans la boîte, redirection de succès).
	 *
	 * Envoi en cours : la boîte ne se ferme pas (`busy`), une réponse qui arrive après une fermeture ou une réouverture est ignorée
	 * (`session`), et la navigation ne ferme la boîte que si elle l'a elle-même provoquée (`expectNav`).
	 */
	type Known = Exclude<DialogPayload, { view: "refus" }>;
	type View =
		| { kind: "chargement"; title: string }
		| { kind: "erreur"; href: string }
		| { kind: "refus"; message: string }
		| { kind: "liste"; payload: Extract<Known, { view: "liste" }> }
		| { kind: "groupe" }
		| { kind: "projet"; groupId: string; groupName: string }
		| { kind: "sujet"; projectName: string | null; needsValidation: boolean; projects: Array<{ id: string; name: string }>; projectId: string; closed: boolean }
		| { kind: "inviter"; groupId: string; groupName: string; invitations: InviteLink[]; listFailed: boolean }
		| { kind: "annonce"; data: Extract<Known, { view: "annonce" }> }
		| { kind: "evenement"; data: Extract<Known, { view: "evenement" }> }
		| { kind: "sondage"; data: Extract<Known, { view: "sondage" }> };

	let open = $state(false);
	let trigger = $state<HTMLElement | null>(null);
	let view = $state<View>({ kind: "chargement", title: "Ajouter" });
	let form = $state<FormState | null>(null);
	/** Dernier résultat d'un formulaire de création (annonce, événement, sondage) : erreur, champ fautif, étape urgente. */
	let creation = $state<CreationState | null>(null);
	let sujetProjectId = $state("");
	let restoreFocus = $state(true);
	let submitting = $state(false);
	let content: HTMLElement | undefined = $state();
	let listPayload: Extract<Known, { view: "liste" }> | null = null;
	let requestId = 0;
	/** Change à chaque ouverture : une réponse tardive d'une session précédente est ignorée. */
	let session = 0;
	/** Vrai quand la boîte a elle-même provoqué la navigation en cours (ligne vers une page existante). */
	let expectNav = false;

	const TITLES: Record<string, string> = {
		chargement: "Ajouter",
		erreur: "Ajouter",
		refus: "Ajouter",
		liste: "Que voulez-vous ajouter ?",
		groupe: "Créer un groupe",
		projet: "Créer un projet",
		sujet: "Proposer un sujet",
		inviter: "Inviter des membres",
		annonce: "Une annonce",
		evenement: "Un événement",
		sondage: "Un sondage",
	};

	const title = $derived.by(() => {
		if (view.kind === "chargement") return view.title;
		if (view.kind === "sujet" && view.projects.length <= 1 && view.projectName) return `Un sujet dans « ${view.projectName} »`;
		if (view.kind === "evenement" && view.data.mode === "proposer") return "Proposer un événement";
		return TITLES[view.kind] ?? "Ajouter";
	});

	const status = $derived(submitting ? "Envoi en cours…" : view.kind === "chargement" ? "Chargement…" : "");

	function dataUrl(target: DialogTarget): string {
		const query = new URLSearchParams();
		switch (target.kind) {
			case "liste":
				if (target.groupId) query.set("groupe", target.groupId);
				if (target.projectId) query.set("projet", target.projectId);
				// Ouverte depuis un onglet du groupe : le formulaire du type s'ouvre directement (le serveur revérifie les droits).
				if (target.direct && target.groupId) query.set("vue", target.direct);
				break;
			case "annonce":
			case "evenement":
			case "sondage":
				query.set("vue", target.kind);
				query.set("groupe", target.groupId);
				if (target.projectId) query.set("projet", target.projectId);
				break;
			case "projet":
				query.set("vue", "projet");
				query.set("groupe", target.groupId);
				break;
			case "sujet":
				query.set("vue", "sujet");
				query.set("projet", target.projectId);
				break;
			case "inviter":
				query.set("vue", "inviter");
				query.set("groupe", target.groupId);
				break;
			case "groupe":
				query.set("vue", "groupe");
				break;
		}
		const text = query.toString();
		return `/ajouter${text ? `?${text}` : ""}`;
	}

	function applyPayload(payload: DialogPayload) {
		form = null;
		creation = null;
		switch (payload.view) {
			case "liste":
				listPayload = payload;
				view = { kind: "liste", payload };
				break;
			case "groupe":
				view = { kind: "groupe" };
				break;
			case "projet":
				view = { kind: "projet", groupId: payload.groupId, groupName: payload.groupName };
				break;
			case "sujet":
				sujetProjectId = payload.projectId;
				view = { kind: "sujet", projectName: payload.projectName, needsValidation: payload.needsValidation, projects: [], projectId: payload.projectId, closed: payload.closed };
				break;
			case "inviter":
				view = { kind: "inviter", groupId: payload.groupId, groupName: payload.groupName, invitations: payload.invitations, listFailed: payload.listFailed };
				break;
			case "annonce":
				view = { kind: "annonce", data: payload };
				break;
			case "evenement":
				view = { kind: "evenement", data: payload };
				break;
			case "sondage":
				view = { kind: "sondage", data: payload };
				break;
			case "refus":
				view = { kind: "refus", message: payload.message };
				break;
			default: {
				// Charge utile inconnue (ne devrait pas arriver après la validation) : la boîte propose la page complète.
				const unknownPayload: never = payload;
				void unknownPayload;
				view = { kind: "erreur", href: "/ajouter" };
			}
		}
		void focusFirst();
	}

	async function focusFirst() {
		await tick();
		if (!content) return;
		const field = firstField(content);
		if (field) field.focus();
	}

	async function load(target: DialogTarget, href: string) {
		const id = ++requestId;
		if (target.kind === "groupe") return applyPayload({ view: "groupe" });
		view = { kind: "chargement", title: target.kind === "inviter" ? "Inviter des membres" : "Ajouter" };
		creation = null;
		try {
			const response = await fetch(dataUrl(target), { headers: { accept: "application/json" } });
			if (id !== requestId) return;
			if (!response.ok) {
				view = { kind: "erreur", href };
				return;
			}
			const payload = parseDialogPayload(await response.json());
			if (id !== requestId) return;
			if (payload) applyPayload(payload);
			else view = { kind: "erreur", href };
		} catch {
			if (id === requestId) view = { kind: "erreur", href };
		}
	}

	function openFor(anchor: HTMLAnchorElement) {
		const href = anchor.getAttribute("href") ?? "";
		const target = parseDialogHref(href);
		if (!target) return false;
		session += 1;
		trigger = anchor;
		restoreFocus = true;
		expectNav = false;
		submitting = false;
		form = null;
		open = true;
		void load(target, href);
		return true;
	}

	onMount(() => {
		function onclick(event: MouseEvent) {
			if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
			const anchor = (event.target as Element | null)?.closest?.("a[data-dialog]");
			if (!(anchor instanceof HTMLAnchorElement)) return;
			// Nouvel onglet ou téléchargement : le lien garde son comportement.
			if ((anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return;
			// Un lien déjà DANS la boîte est traité par la boîte elle-même (AddList, Annuler).
			if (anchor.closest("dialog")) return;
			if (openFor(anchor)) event.preventDefault();
		}
		// Phase de capture : le routeur de SvelteKit écoute aussi les clics et naviguerait avant nous (la boîte doit s'ouvrir à sa place).
		document.addEventListener("click", onclick, true);
		return () => document.removeEventListener("click", onclick, true);
	});

	afterNavigate(() => {
		// Seule la navigation que la boîte a provoquée la ferme : un lien cliqué AVANT l'ouverture ne doit pas faire perdre la saisie.
		if (!open || !expectNav) return;
		expectNav = false;
		restoreFocus = false;
		open = false;
		void landOnPage();
	});

	/** SvelteKit remet le focus sur <body> à la fin d'une navigation : on le pose APRÈS, sur le contenu de la page d'arrivée. */
	async function landOnPage() {
		await tick();
		// Message de succès d'une création (onglet du groupe) d'abord ; sinon le titre de la page.
		await focusNoticeAfterNavigation("creation-notice");
	}

	function select(row: AddRow, event: MouseEvent) {
		if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		const payload = listPayload;
		if (row.key === "groupe") {
			event.preventDefault();
			applyPayload({ view: "groupe" });
		} else if (row.key === "projet" && payload?.group) {
			event.preventDefault();
			applyPayload({ view: "projet", groupId: payload.group.id, groupName: payload.group.name });
		} else if (row.key === "sujet" && payload?.sujet) {
			event.preventDefault();
			const choice = payload.sujet;
			sujetProjectId = choice.defaultProjectId;
			form = null;
			const single = choice.projects.length === 1 ? choice.projects[0]! : null;
			view = {
				kind: "sujet",
				projectName: single?.name ?? null,
				needsValidation: choice.needsValidation,
				projects: choice.projects,
				projectId: choice.defaultProjectId,
				closed: false,
			};
			void focusFirst();
		} else if ((row.key === "annonce" || row.key === "evenement" || row.key === "sondage") && payload?.group) {
			// Annonce, événement, sondage : le MÊME formulaire que la page de repli, dans la boîte (la ligne reste un vrai lien sans JavaScript).
			event.preventDefault();
			const target = parseDialogHref(row.href);
			if (target) void load(target, row.href);
		} else {
			// Autres lignes (rejoindre) : navigation normale vers la page existante, que la boîte accompagne.
			expectNav = true;
		}
	}

	function cancel() {
		if (submitting) return;
		open = false;
	}

	/** Début d'un envoi : la boîte est « occupée » jusqu'à la fin du traitement du résultat (ou l'interruption de la requête). */
	function begin(controller: AbortController): number {
		submitting = true;
		controller.signal.addEventListener("abort", () => (submitting = false), { once: true });
		return session;
	}

	async function showFailure(next: FormState) {
		form = next;
		await tick();
		if (content) focusFirstError(content);
	}

	/** Échec d'un formulaire de création : message, champ fautif (focus), saisie gardée (l'état des champs vit dans le formulaire). */
	async function showCreationFailure(next: CreationState) {
		creation = next;
		await tick();
		if (content) focusFirstError(content);
	}

	/** Traitement commun de la réponse d'une action : erreur dans la boîte, ou redirection de succès. */
	function handler(forCreation = false): SubmitFunction {
		return ({ controller }) => {
			const mine = begin(controller);
			return async ({ result }) => {
				try {
					// Boîte fermée ou rouverte entre-temps : aucune navigation surprise, aucune erreur écrite dans une autre vue.
					if (mine !== session || !open) return;
					if (result.type === "redirect") {
						expectNav = false;
						restoreFocus = false;
						open = false;
						await goto(result.location, { invalidateAll: true });
						await landOnPage();
					} else if (result.type === "failure") {
						if (forCreation) await showCreationFailure(toCreationState(result.data));
						else await showFailure(toFormState(result.data));
					} else if (result.type === "success" && forCreation) {
						// Étape de confirmation d'une annonce urgente (R-1021), ou retour au formulaire : l'état vient du serveur.
						creation = toCreationState(result.data);
						await tick();
					} else if (forCreation) {
						await showCreationFailure({ error: GENERIC_ERROR, confirmUrgent: false });
					} else {
						await showFailure({ error: GENERIC_ERROR });
					}
				} finally {
					submitting = false;
				}
			};
		};
	}

	/** Relit les liens actifs après « Créer » ou « Désactiver » ; une réponse tardive ou en erreur n'est jamais avalée en silence. */
	async function reloadInvite(): Promise<void> {
		if (view.kind !== "inviter") return;
		const { groupId } = view;
		const mine = session;
		const id = ++requestId;
		const current = () => id === requestId && mine === session && open && view.kind === "inviter" && view.groupId === groupId;
		const failure = () => {
			if (current()) form = { error: "Les liens n'ont pas pu être relus. Fermez la fenêtre et rouvrez-la pour les voir." };
		};
		try {
			const response = await fetch(dataUrl({ kind: "inviter", groupId }), { headers: { accept: "application/json" } });
			if (!current()) return;
			if (!response.ok) return failure();
			const payload = parseDialogPayload(await response.json());
			if (!current()) return;
			if (payload?.view === "inviter" || payload?.view === "refus") applyPayload(payload);
			else failure();
		} catch {
			failure();
		}
	}

	const submitInvite: SubmitFunction = ({ controller }) => {
		const mine = begin(controller);
		return async ({ result }) => {
			try {
				if (mine !== session || !open) return;
				if (result.type === "failure") form = toFormState(result.data);
				else if (result.type === "success") await reloadInvite();
				else form = { error: GENERIC_ERROR };
			} finally {
				submitting = false;
			}
		};
	};
</script>

<Dialog bind:open {title} {trigger} {restoreFocus} busy={submitting} {status}>
	<div bind:this={content}>
		{#if view.kind === "chargement"}
			<p class="muted">Chargement…</p>
		{:else if view.kind === "erreur"}
			<StatusMessage tone="error" message="Impossible d'ouvrir cette fenêtre pour le moment." />
			<p><a class="standalone-link" href={view.href}>Ouvrir la page complète</a></p>
		{:else if view.kind === "refus"}
			<StatusMessage tone="warning" message={view.message} />
		{:else if view.kind === "liste"}
			<AddList rows={view.payload.rows} onselect={select} />
		{:else if view.kind === "groupe"}
			<GroupForm {form} action="/groupes/nouveau" submit={handler()} cancelHref="/groupes" oncancel={cancel} />
		{:else if view.kind === "projet"}
			<p class="ctx">Dans <span data-ugc>{view.groupName}</span></p>
			<ProjectForm {form} action="/groupes/{encodeURIComponent(view.groupId)}/projets/nouveau" submit={handler()} cancelHref="/groupes/{encodeURIComponent(view.groupId)}" oncancel={cancel} />
		{:else if view.kind === "sujet"}
			{#if view.closed}
				<StatusMessage tone="warning" message="Ce projet est clos : on ne peut plus y proposer de sujet." />
			{:else}
				<SujetForm
					{form}
					action="/projets/{encodeURIComponent(sujetProjectId)}/sujets/nouveau"
					submit={handler()}
					cancelHref="/projets/{encodeURIComponent(sujetProjectId)}"
					oncancel={cancel}
					needsValidation={view.needsValidation}
					projects={view.projects}
					bind:projectId={sujetProjectId}
				/>
			{/if}
		{:else if view.kind === "annonce"}
			{@const data = view.data}
			{@const base = `/groupes/${encodeURIComponent(data.groupId)}/annonces/nouvelle`}
			<AnnouncementForm
				values={data.initial}
				projects={data.projects}
				canUrgent={data.canUrgent}
				readDefaults={data.readDefaults}
				submitAction="{base}?/publier"
				revertAction="{base}?/revenir"
				submitLabel="Publier"
				cancelHref="/groupes/{encodeURIComponent(data.groupId)}?onglet=annonces"
				error={creation?.error ?? null}
				field={creation?.field === "titre" || creation?.field === "texte" ? creation.field : null}
				nonce={creation}
				confirmUrgent={creation?.confirmUrgent ?? false}
				submit={handler(true)}
				oncancel={cancel}
			/>
		{:else if view.kind === "evenement"}
			{@const data = view.data}
			<EventForm
				values={data.initial}
				projects={data.projects}
				submitAction="/groupes/{encodeURIComponent(data.groupId)}/evenements/nouveau?/enregistrer"
				submitLabel={data.mode === "proposer" ? "Proposer" : "Ajouter à l'agenda"}
				cancelHref="/groupes/{encodeURIComponent(data.groupId)}?onglet=agenda"
				mode={data.mode}
				error={creation?.error ?? null}
				field={creation?.field === "titre" || creation?.field === "startsDate" || creation?.field === "lieu" ? creation.field : null}
				nonce={creation}
				submit={handler(true)}
				oncancel={cancel}
			/>
		{:else if view.kind === "sondage"}
			{@const data = view.data}
			<PollForm
				values={data.initial}
				projects={data.projects}
				submitAction="/groupes/{encodeURIComponent(data.groupId)}/sondages/nouveau?/enregistrer"
				cancelHref="/groupes/{encodeURIComponent(data.groupId)}?onglet=agenda&vue=sondages"
				error={creation?.error ?? null}
				field={creation?.field === "question" || creation?.field === "option" ? creation.field : null}
				nonce={creation}
				defaultDays={data.defaultDays}
				anonMin={data.anonMin}
				submit={handler(true)}
				oncancel={cancel}
			/>
		{:else if view.kind === "inviter"}
			{#if view.listFailed}<StatusMessage tone="warning" message="Les liens existants ne peuvent pas être lus pour le moment." />{/if}
			<InviteForm invitations={view.invitations} {form} submit={submitInvite} base="/groupes/{encodeURIComponent(view.groupId)}/inviter" />
		{/if}
	</div>
</Dialog>

<style>
	.muted,
	.ctx {
		margin: 0 0 var(--space-3);
		color: var(--color-ink-soft);
	}
</style>
