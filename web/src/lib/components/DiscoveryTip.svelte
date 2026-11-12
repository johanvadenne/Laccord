<script module lang="ts">
	export type DiscoveryKind = "SUJET" | "PARTICIPER" | "VOTE" | "PROJET" | "POINT_ACCORD" | "TACHE";

	/** Explications « au bon moment » (doc/fiche-membre-et-decouverte.md B.4). */
	export const DISCOVERY_TEXTS: Record<DiscoveryKind, { title: string; text: string }> = {
		SUJET: { title: "Un sujet, en trois repères", text: "La frise montre où en est le sujet, votre avis se donne juste en dessous, et le bouton « Participer » vous permet de contribuer." },
		PARTICIPER: { title: "Participer", text: "Choisissez ce que vous voulez faire. Une phrase suffit." },
		VOTE: { title: "Votre vote est secret", text: "Votre vote est secret : personne ne saura ce que vous avez choisi." },
		PROJET: { title: "Un projet, en trois repères", text: "« À faire pour vous » liste ce qui vous attend, les étapes montrent l'avancement et le bouton « + » ajoute un sujet." },
		POINT_ACCORD: { title: "Point d'accord", text: "Ce point est approuvé par des membres des deux camps." },
		TACHE: { title: "Une tâche", text: "Proposez votre aide en un appui." },
	};
</script>

<script lang="ts">
	import { invalidateAll } from "$app/navigation";
	import { page } from "$app/state";
	import { untrack } from "svelte";

	let { kind, always = false }: { kind: DiscoveryKind; always?: boolean } = $props();

	type Prefs = { decouverteVue?: string[] } | null | undefined;
	const prefs = $derived((page.data as { user?: { preferences?: Prefs } | null } | undefined)?.user?.preferences);
	const knownSeen = $derived(prefs?.decouverteVue?.includes(kind) === true);

	// L'explication s'ouvre d'elle-même la PREMIÈRE fois seulement ; le bouton « ? » la rouvre à tout moment (R-1721).
	let open = $state(untrack(() => always || !(prefs?.decouverteVue?.includes(kind) ?? false)));
	let sent = $state(false);
	const content = $derived(DISCOVERY_TEXTS[kind]);
	const panelId = $derived(`decouverte-${kind.toLowerCase()}`);

	async function understood(event: Event) {
		// Avec JavaScript : requête silencieuse, la boîte se ferme sans quitter la page. Sans JavaScript : le formulaire natif s'en charge.
		event.preventDefault();
		open = false;
		if (sent || knownSeen) return;
		sent = true;
		try {
			const response = await fetch(`/decouverte/${kind}`, { method: "POST", headers: { accept: "application/json", "x-laccord-request": "1" } });
			// Les réglages relus par la mise en page (explications vues) sont rafraîchis : l'explication ne reviendra pas à la page suivante.
			if (response.ok) await invalidateAll();
		} catch {
			// hors ligne : l'explication reviendra, sans autre conséquence
		}
	}
</script>

<div class="tip-wrap">
	<button type="button" class="help" aria-expanded={open} aria-controls={panelId} onclick={() => (open = !open)}>
		<span aria-hidden="true">?</span>
		<span class="visually-hidden">{open ? "Masquer" : "Afficher"} l'explication : {content.title}</span>
	</button>
	{#if open}
		<div class="tip" id={panelId} role="region" aria-label={content.title}>
			<p><strong>{content.title}.</strong> {content.text}</p>
			<form method="post" action={`/decouverte/${kind}`} onsubmit={understood}>
				<input type="hidden" name="retour" value={page.url.pathname} />
				<button type="submit" class="ok">Compris</button>
			</form>
		</div>
	{/if}
</div>

<style>
	.tip-wrap {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: 0.5rem;
		margin: 0.25rem 0 0.75rem;
	}
	.help {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 44px;
		min-height: 44px;
		border-radius: 50%;
		border: 2px solid var(--color-accent-dark);
		background: var(--color-surface);
		color: var(--color-accent-dark);
		font-weight: 800;
		font-size: 1.1rem;
		cursor: pointer;
	}
	.tip {
		flex: 1 1 12rem;
		min-width: 0;
		max-width: 100%;
		overflow-wrap: break-word;
		border-left: 4px solid var(--color-accent);
		background: var(--color-tint);
		padding: 0.4rem 0.8rem;
		border-radius: 0 var(--radius-button) var(--radius-button) 0;
	}
	.tip p {
		margin: 0.2rem 0 0.4rem;
	}
	.ok {
		min-height: 44px;
		padding: 0.3rem 1rem;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		border: none;
		border-radius: var(--radius-button);
		font-weight: 600;
		cursor: pointer;
	}
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
</style>
