<script lang="ts">
	import { tick, untrack } from "svelte";
	import type { Snippet } from "svelte";
	import Icon from "./Icon.svelte";
	import { firstField, nextFocusIndex, tabbableIn } from "$lib/dialogFocus";

	/**
	 * Boîte de dialogue modale réutilisable (design-system.md §3, « Feuille d'ajout »). Élément `<dialog>` natif ouvert par `showModal()`
	 * (arrière-plan inerte, `aria-modal`) ; le piège de focus est AUSSI géré ici (Tab et Maj+Tab bouclent) pour ne pas dépendre du navigateur.
	 *
	 * - Titre `h2` relié par `aria-labelledby`. Le focus va au premier champ à l'ouverture (sinon au titre) et revient sur le bouton qui
	 *   a ouvert la boîte à la fermeture (`trigger`, sinon l'élément actif au moment de l'ouverture).
	 * - Échap ferme toujours, SAUF pendant un envoi (`busy`) : on ne ferme pas une boîte dont la requête est partie (rien ne s'abandonne à
	 *   moitié, aucune navigation surprise). Un clic sur le fond ferme SAUF si l'on a saisi quelque chose (aucune perte de saisie silencieuse) ;
	 *   un glisser qui commence dans la boîte et finit sur le fond ne la ferme pas.
	 * - `status` : phrase annoncée par une région `role="status"` toujours présente (« Chargement… », « Envoi en cours… »).
	 * - Le défilement de la page est bloqué derrière. À 375 px, feuille pleine largeur ancrée en bas ; au-delà, boîte centrée de 40 rem au plus.
	 * - Une boîte n'est jamais la seule voie : ce qu'elle contient existe aussi sous forme de vraie page (le déclencheur est un lien valide).
	 */
	let {
		open = $bindable(false),
		title,
		trigger = null,
		restoreFocus = true,
		busy = false,
		status = "",
		onclose,
		children,
	}: {
		open: boolean;
		title: string;
		/** Élément qui reprend le focus à la fermeture ; à défaut, celui qui l'avait à l'ouverture. */
		trigger?: HTMLElement | null;
		/** Faux après une navigation de succès : le focus va au contenu de la nouvelle page, pas sur le bouton d'origine. */
		restoreFocus?: boolean;
		/** Envoi en cours : la fermeture (Échap, fond, croix) est ignorée. */
		busy?: boolean;
		/** Phrase annoncée aux lecteurs d'écran. */
		status?: string;
		onclose?: () => void;
		children: Snippet;
	} = $props();

	const uid = `dlg-${Math.random().toString(36).slice(2, 9)}`;
	const titleId = `${uid}-title`;
	let dialog: HTMLDialogElement | undefined = $state();
	let heading: HTMLElement | undefined = $state();
	let opener: HTMLElement | null = null;
	let touched = false;
	let wasOpen = false;
	let previousOverflow = "";
	let pressedOn: EventTarget | null = null;
	let said = $state("");

	/** Ouvre la boîte ; faux si elle n'est pas encore liée au DOM (l'effet se relance alors quand elle l'est). */
	function show(): boolean {
		if (!dialog) return false;
		opener = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
		touched = false;
		if (typeof dialog.showModal === "function") {
			if (!dialog.open) dialog.showModal();
		} else {
			dialog.setAttribute("open", "");
		}
		previousOverflow = document.documentElement.style.overflow;
		document.documentElement.style.overflow = "hidden";
		void tick().then(focusInitial);
		return true;
	}

	function focusInitial() {
		if (!dialog) return;
		const field = firstField(dialog);
		if (field) field.focus();
		else heading?.focus();
	}

	function hide() {
		if (dialog) {
			if (typeof dialog.close === "function") dialog.close();
			else dialog.removeAttribute("open");
		}
		document.documentElement.style.overflow = previousOverflow;
		const back = opener;
		opener = null;
		if (restoreFocus && back && back.isConnected) back.focus();
		else document.getElementById("contenu")?.focus();
	}

	$effect(() => {
		const nowOpen = open;
		// `dialog` est lu ici pour que l'effet se relance quand l'élément est lié : une ouverture demandée trop tôt n'est pas perdue.
		const bound = dialog;
		untrack(() => {
			if (nowOpen && !wasOpen) {
				if (bound && show()) wasOpen = true;
			} else if (!nowOpen && wasOpen) {
				hide();
				wasOpen = false;
			}
		});
	});

	// Phrase de statut : posée un instant APRÈS l'ouverture, car une région vivante dont le texte existe dès sa création n'est pas annoncée.
	$effect(() => {
		const text = open ? status : "";
		if (!text) {
			said = "";
			return;
		}
		said = "";
		const timer = setTimeout(() => (said = text), 80);
		return () => clearTimeout(timer);
	});

	// Si le composant disparaît ouvert (navigation), le défilement de la page est rendu.
	$effect(() => () => {
		if (wasOpen) document.documentElement.style.overflow = previousOverflow;
	});

	function close() {
		if (busy) return;
		open = false;
		onclose?.();
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			close();
			return;
		}
		if (event.key !== "Tab" || !dialog) return;
		const items = tabbableIn(dialog);
		if (items.length === 0) {
			event.preventDefault();
			return;
		}
		const index = items.indexOf(document.activeElement as HTMLElement);
		const next = nextFocusIndex(index, items.length, event.shiftKey);
		// Hors de la liste (titre, corps) ou en bout de liste : on boucle nous-mêmes ; sinon le navigateur avance seul.
		if (index === -1 || (event.shiftKey && index === 0) || (!event.shiftKey && index === items.length - 1)) {
			event.preventDefault();
			items[next]?.focus();
		}
	}

	function onbackdrop(event: MouseEvent) {
		// Le panneau couvre toute la boîte : seul un clic sur le fond a la boîte elle-même pour cible. Le geste doit AUSSI avoir commencé
		// sur le fond (un glisser de sélection qui finit dehors ne ferme rien) ; sans appui enregistré (clic synthétique), on s'en tient à la cible.
		const startedOnBackdrop = pressedOn === null || pressedOn === dialog;
		pressedOn = null;
		if (event.target === dialog && startedOnBackdrop && !touched) close();
	}
</script>

<dialog
	bind:this={dialog}
	class="dialog"
	aria-labelledby={titleId}
	aria-modal="true"
	{onkeydown}
	oncancel={(event) => {
		event.preventDefault();
		close();
	}}
	onclick={onbackdrop}
		onpointerdown={(event) => (pressedOn = event.target)}
	oninput={() => (touched = true)}
>
	<div class="panel">
		<header class="head">
			<h2 id={titleId} bind:this={heading} tabindex="-1">{title}</h2>
			<button type="button" class="close" aria-label="Fermer la fenêtre « {title} »" aria-disabled={busy ? "true" : undefined} onclick={close}>
				<Icon name="x" size={22} />
			</button>
		</header>
		<div class="body">
			<p class="sr-only" role="status">{said}</p>
			{#if open}{@render children()}{/if}
		</div>
	</div>
</dialog>

<style>
	.dialog {
		border: 2px solid var(--color-muted-border);
		padding: 0;
		color: var(--color-ink);
		background: var(--color-surface);
		box-shadow: var(--shadow-float);
		/* Feuille : pleine largeur, ancrée en bas, hauteur au plus celle de la fenêtre. */
		width: 100%;
		max-width: 100%;
		max-height: 100dvh;
		margin: auto 0 0;
		border-radius: var(--radius-card) var(--radius-card) 0 0;
		overflow: hidden;
		overflow-wrap: break-word;
	}

	.dialog:not([open]) {
		display: none;
	}

	.dialog[open] {
		display: flex;
		flex-direction: column;
		animation: sheet-in 0.18s ease-out;
	}

	.dialog::backdrop {
		/* Voile neutre : le même quel que soit le thème (la boîte garde sa propre bordure de 3:1). */
		background: rgb(0 0 0 / 0.6);
	}

	@media (min-width: 40rem) {
		.dialog {
			width: min(40rem, calc(100% - 2rem));
			margin: auto;
			border-radius: var(--radius-card);
			max-height: min(100dvh - 2rem, 48rem);
		}
	}

	.panel {
		display: flex;
		flex-direction: column;
		min-height: 0;
		flex: 1 1 auto;
		max-height: inherit;
	}

	.head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-3) 0 var(--space-4);
	}

	h2 {
		margin: var(--space-2) 0 0;
		/* 1.25rem et non 1.5rem : à 200 % sur 320 px, « membres » (titre de la boîte d'invitation) ne tient pas en 1.5rem à côté de la croix. */
		font-size: 1.25rem;
		line-height: 1.25;
		overflow-wrap: break-word;
		min-width: 0;
	}

	/* Le titre reçoit le focus à l'ouverture d'une boîte sans champ : l'anneau doit se voir (2.4.7). */
	h2:focus {
		outline: var(--focus-ring);
		outline-offset: 2px;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}

	.close {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: 0 0 auto;
		width: 44px;
		height: 44px;
		padding: 0;
		background: transparent;
		border: 2px solid transparent;
		border-radius: var(--radius-button);
		color: var(--color-ink);
		cursor: pointer;
	}

	.close:hover {
		background: var(--color-sunken);
	}

	.body {
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: var(--space-3) var(--space-4) var(--space-4);
		min-height: 0;
	}

	@keyframes sheet-in {
		from {
			transform: translateY(1.5rem);
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.dialog[open] {
			animation: none;
		}
	}
</style>
