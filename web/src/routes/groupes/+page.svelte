<script lang="ts">
	import { onMount } from "svelte";
	import { invalidateAll } from "$app/navigation";
	import type { HomeGroupResponse } from "@laccord/api/contract";
	import CreateMenu from "$lib/components/CreateMenu.svelte";
	import GroupList from "$lib/components/GroupList.svelte";
	import { hasMeaningfulChange, mergeHomeUpdate } from "$lib/homeMerge";
	import { lastHomeEvent } from "$lib/notificationsStream";
	import type { ActionData, PageData } from "./$types";

	const POLL_INTERVAL_MS = 60_000;

	let { data, form }: { data: PageData; form: ActionData } = $props();

	// Liste affichée : repart des données serveur à chaque navigation / action,
	// puis reçoit les mises à jour en direct (R-221) sans réordonner (R-222).
	let shown = $derived<HomeGroupResponse[]>(data.groupes);
	// Instantané plus récent mais dans un autre ordre, en attente du retour sur l'écran / du clic.
	let pendingFresh = $state<{ groupes: HomeGroupResponse[]; generatedAt: number } | null>(null);
	// Annonce discrète d'une mise à jour en direct (role="status"), effacée après quelques secondes.
	let liveNote = $state("");
	let liveNoteTimer: ReturnType<typeof setTimeout> | null = null;
	// Un seul canal de rechargement : toute requête encore en vol est annulée par la suivante.
	let inFlight: AbortController | null = null;

	function serverSnapshotAt(): number {
		const at = data.generatedAt ? Date.parse(data.generatedAt) : NaN;
		return Number.isNaN(at) ? 0 : at;
	}

	// De nouvelles données serveur (navigation, action, invalidateAll) remplacent tout instantané en attente :
	// un snapshot plus vieux que ces données ne doit jamais être appliqué ensuite.
	$effect(() => {
		void data.groupes;
		pendingFresh = null;
	});

	function announceLiveUpdate(): void {
		liveNote = "La liste de vos groupes a été mise à jour.";
		if (liveNoteTimer) clearTimeout(liveNoteTimer);
		liveNoteTimer = setTimeout(() => (liveNote = ""), 6000);
	}

	/**
	 * Relit les données de l'accueil. `applyOrder` : on revient sur l'écran, le nouvel ordre est appliqué
	 * tout de suite ; sinon (mise à jour en direct) le contenu des blocs change et l'ordre attend.
	 */
	async function reload(applyOrder: boolean): Promise<void> {
		inFlight?.abort();
		const controller = new AbortController();
		inFlight = controller;
		let body: { groupes: HomeGroupResponse[]; generatedAt?: string };
		try {
			const response = await fetch("/accueil/donnees", {
				headers: { accept: "application/json" },
				signal: controller.signal,
			});
			if (!response.ok || controller.signal.aborted) return;
			body = (await response.json()) as { groupes: HomeGroupResponse[]; generatedAt?: string };
		} catch {
			return;
		}
		if (controller.signal.aborted) return;
		const parsed = body.generatedAt ? Date.parse(body.generatedAt) : NaN;
		const freshAt = Number.isNaN(parsed) ? Date.now() : parsed;
		// Plus ancien que les données serveur déjà affichées : on l'ignore.
		if (freshAt < serverSnapshotAt()) return;
		const merged = mergeHomeUpdate(shown, body.groupes);
		const changed = hasMeaningfulChange(shown, applyOrder ? body.groupes : merged.items);
		if (applyOrder) {
			shown = body.groupes;
			pendingFresh = null;
		} else {
			shown = merged.items;
			pendingFresh = merged.orderChanged ? { groupes: body.groupes, generatedAt: freshAt } : null;
		}
		if (changed) announceLiveUpdate();
	}

	function applyPendingOrder(): void {
		const pending = pendingFresh;
		pendingFresh = null;
		if (pending && pending.generatedAt >= serverSnapshotAt()) shown = pending.groupes;
	}

	onMount(() => {
		// Chaque événement SSE (tranche 6) publie un nouvel objet dans `lastHomeEvent`, même quand le compteur de la
		// cloche ne bouge pas (réponses regroupées) : c'est le signal de rafraîchissement.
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

		// R-222 : l'ordre est appliqué quand l'utilisateur revient sur l'écran (un seul rechargement).
		const onVisible = () => {
			if (document.visibilityState === "visible") {
				if (timer) clearTimeout(timer);
				applyPendingOrder();
				void reload(true);
			}
		};
		document.addEventListener("visibilitychange", onVisible);

		// Filet de sécurité : si un événement SSE est perdu (coupure, proxy), un rechargement léger toutes les 60 s,
		// uniquement tant que l'onglet est visible (rien n'est lancé en arrière-plan).
		const poll = setInterval(() => {
			if (document.visibilityState === "visible") void reload(false);
		}, POLL_INTERVAL_MS);
		return () => {
			clearInterval(poll);
			stop();
			inFlight?.abort();
			if (timer) clearTimeout(timer);
			if (liveNoteTimer) clearTimeout(liveNoteTimer);
			document.removeEventListener("visibilitychange", onVisible);
		};
	});
</script>

<svelte:head>
	<title>Mes groupes — Laccord</title>
</svelte:head>

<div class="heading">
	<h1 tabindex="-1">Mes groupes</h1>
	<!-- Sans groupe, l'état vide propose déjà ce lien : pas de doublon. -->
	{#if data.loadError || shown.length > 0}
		<a class="join-link" href="/rejoindre">Rejoindre avec une invitation</a>
	{/if}
</div>

<!-- Annonces discrètes (RGAA) : région de statut persistante, sans déplacement du focus. -->
<p class="status" role="status">{liveNote || (form && "message" in form ? form.message : "") || (data.departed ? "Vous avez quitté le groupe." : "")}</p>
{#if form && "error" in form && form.error}
	<p class="field-error" role="alert">{form.error}</p>
{/if}

{#if pendingFresh}
	<p class="order-note" role="status">
		L'ordre de vos groupes a changé.
		<button type="button" onclick={applyPendingOrder}>Actualiser la liste</button>
	</p>
{/if}

<GroupList
	groupes={shown}
	state={data.loadError ? "error" : "ready"}
	errorMessage={data.loadError ?? undefined}
	onretry={() => void invalidateAll()}
/>

{#if !data.loadError && shown.length > 0}
	<CreateMenu options={[{ label: "Créer un groupe", href: "/groupes/nouveau" }]} />
{/if}

<style>
	.heading {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.25rem 1rem;
	}

	h1 {
		margin: 0.5rem 0;
	}

	h1:focus {
		outline: none;
	}

	.join-link {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		font-weight: 600;
	}

	.status {
		margin: 0;
		min-height: 0;
		color: var(--color-accent-dark);
		font-weight: 600;
	}

	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 8px;
		padding: 0.6rem 0.9rem;
	}

	.order-note {
		background: var(--color-warning-bg);
		border: 1px solid var(--color-warning-border);
		border-radius: 8px;
		padding: 0.5rem 0.9rem;
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1rem;
		align-items: center;
	}

	.order-note button {
		min-height: 44px;
		padding: 0 1rem;
		border: 1px solid var(--color-accent);
		background: var(--color-surface);
		color: var(--color-accent-dark);
		border-radius: 10px;
		font-weight: 600;
		cursor: pointer;
	}
</style>
