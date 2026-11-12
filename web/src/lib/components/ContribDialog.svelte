<script lang="ts">
	import { goto } from "$app/navigation";
	import type { SubmitFunction } from "@sveltejs/kit";
	import { onMount, tick } from "svelte";
	import { contribAction, toContribState, type ContribFormState } from "$lib/contribForm";
	import { CONTRIB_LABELS, parseContribHref, tabOfKind, type ContribKind, type ContribRow } from "$lib/contribOptions";
	import { parseContribPayload, type ContribPayload } from "$lib/contribPayload";
	import { firstField, focusFirstError } from "$lib/dialogFocus";
	import { GENERIC_ERROR } from "$lib/formState";
	import ContribForm from "./ContribForm.svelte";
	import ContribList from "./ContribList.svelte";
	import Dialog from "./Dialog.svelte";
	import StatusMessage from "./StatusMessage.svelte";

	/**
	 * Boîte « Que voulez-vous ajouter ? » d'un sujet (tranche 20). Le déclencheur est un VRAI lien (`/sujets/<id>/ajouter`, `data-contrib`) : sans
	 * JavaScript il ouvre la page de repli ; avec JavaScript ce composant intercepte le clic et affiche le MÊME formulaire dans une boîte, posté vers
	 * la MÊME action serveur. Même discipline que la boîte de la tranche 19 : envoi en cours = boîte occupée (Échap, croix, fond et Annuler ignorés),
	 * réponse tardive d'une session précédente ignorée, erreur dans la boîte avec focus sur le champ en cause, et la boîte reste ouverte
	 * jusqu'à la FIN de la navigation de succès.
	 */
	type View =
		| { kind: "chargement" }
		| { kind: "erreur"; href: string }
		| { kind: "refus"; message: string }
		| { kind: "liste" }
		| { kind: "formulaire"; contrib: ContribKind };

	let open = $state(false);
	let trigger = $state<HTMLElement | null>(null);
	let view = $state<View>({ kind: "chargement" });
	let payload = $state<Extract<ContribPayload, { view: "contrib" }> | null>(null);
	let form = $state<ContribFormState | null>(null);
	let restoreFocus = $state(true);
	let submitting = $state(false);
	let content: HTMLElement | undefined = $state();
	let requestId = 0;
	/** Change à chaque ouverture : une réponse tardive d'une session précédente est ignorée. */
	let session = 0;
	let listHref = $state("");
	let sujetId = $state("");

	const title = $derived(view.kind === "formulaire" ? CONTRIB_LABELS[view.contrib] : view.kind === "liste" ? "Que voulez-vous ajouter ?" : "Ajouter");
	const status = $derived(submitting ? "Envoi en cours…" : view.kind === "chargement" ? "Chargement…" : "");

	async function focusFirst() {
		await tick();
		if (!content) return;
		const field = firstField(content);
		if (field) field.focus();
		// Vue sans champ (la liste, après « Retour à la liste ») : le focus va sur le titre de la boîte, jamais sur <body>.
		else content.closest("dialog")?.querySelector<HTMLElement>("h2")?.focus();
	}

	function show(next: View) {
		form = null;
		view = next;
		void focusFirst();
	}

	async function load(href: string, mine: number) {
		const id = ++requestId;
		view = { kind: "chargement" };
		try {
			const response = await fetch(href, { headers: { accept: "application/json" } });
			if (id !== requestId || mine !== session) return;
			if (!response.ok) {
				view = { kind: "erreur", href };
				return;
			}
			const parsed = parseContribPayload(await response.json());
			if (id !== requestId || mine !== session) return;
			if (!parsed) {
				view = { kind: "erreur", href };
				return;
			}
			if (parsed.view === "refus") {
				view = { kind: "refus", message: parsed.message };
				return;
			}
			payload = parsed;
			sujetId = parsed.sujetId;
			show(parsed.selected ? { kind: "formulaire", contrib: parsed.selected } : { kind: "liste" });
		} catch {
			if (id === requestId && mine === session) view = { kind: "erreur", href };
		}
	}

	function openFor(anchor: HTMLAnchorElement): boolean {
		const href = anchor.getAttribute("href") ?? "";
		const target = parseContribHref(href);
		if (!target) return false;
		session += 1;
		trigger = anchor;
		restoreFocus = true;
		submitting = false;
		form = null;
		payload = null;
		sujetId = target.sujetId;
		// Le lien « Retour à la liste » ramène au choix (même adresse sans `type`).
		const url = new URL(href, "http://laccord.invalid");
		url.searchParams.delete("type");
		listHref = `${url.pathname}${url.search}`;
		open = true;
		void load(href, session);
		return true;
	}

	onMount(() => {
		function onclick(event: MouseEvent) {
			if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
			const anchor = (event.target as Element | null)?.closest?.("a[data-contrib]");
			if (!(anchor instanceof HTMLAnchorElement)) return;
			if ((anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return;
			if (anchor.closest("dialog")) return;
			if (openFor(anchor)) event.preventDefault();
		}
		// Phase de capture : le routeur de SvelteKit écoute aussi les clics et naviguerait avant nous.
		document.addEventListener("click", onclick, true);
		return () => document.removeEventListener("click", onclick, true);
	});

	function select(row: ContribRow, event: MouseEvent) {
		if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		event.preventDefault();
		show({ kind: "formulaire", contrib: row.key });
	}

	function cancel() {
		if (submitting) return;
		open = false;
	}

	function backToList() {
		if (submitting) return;
		show({ kind: "liste" });
	}

	async function showFailure(next: ContribFormState) {
		form = next;
		await tick();
		if (content) focusFirstError(content);
	}

	/** Traitement commun de la réponse : erreur dans la boîte, ou navigation de succès (la boîte reste ouverte jusqu'à son terme). */
	function handler(contrib: ContribKind): SubmitFunction {
		return ({ controller }) => {
			submitting = true;
			controller.signal.addEventListener("abort", () => (submitting = false), { once: true });
			const mine = session;
			return async ({ result }) => {
				try {
					// Boîte fermée ou rouverte entre-temps : aucune navigation surprise, aucune erreur écrite dans une autre vue.
					if (mine !== session || !open) return;
					const done =
						result.type === "redirect"
							? result.location
							: result.type === "success" && (contrib === "tache" || contrib === "responsable")
								? `/sujets/${encodeURIComponent(sujetId)}?onglet=${tabOfKind(contrib)}&publie=${contrib}`
								: null;
					if (done) {
						await goto(done, { invalidateAll: true });
						if (mine !== session) return;
						restoreFocus = false;
						open = false;
					} else if (result.type === "failure") {
						await showFailure(toContribState(result.data));
					} else {
						await showFailure({ error: GENERIC_ERROR });
					}
				} catch {
					if (mine === session) await showFailure({ error: GENERIC_ERROR });
				} finally {
					submitting = false;
				}
			};
		};
	}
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
		{:else if view.kind === "liste" && payload}
			<ContribList rows={payload.rows} onselect={select} />
		{:else if view.kind === "formulaire" && payload}
			{#key view.contrib}
				<ContribForm
					kind={view.contrib}
					{form}
					action={contribAction(sujetId, view.contrib)}
					submit={handler(view.contrib)}
					cancelHref="/sujets/{encodeURIComponent(sujetId)}"
					oncancel={cancel}
					anonymatMode={payload.anonymatMode}
					members={payload.members}
					backHref={payload.rows.length > 1 ? listHref : undefined}
					onback={backToList}
				/>
			{/key}
		{/if}
	</div>
</Dialog>

<style>
	.muted {
		margin: 0 0 var(--space-3);
		color: var(--color-ink-soft);
	}
</style>
