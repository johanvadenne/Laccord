<script lang="ts">
	import type { HomeGroupResponse } from "@laccord/api/contract";
	import GroupBlock from "./GroupBlock.svelte";

	type Props = {
		groupes: HomeGroupResponse[];
		/** `loading` : squelettes ; `error` : message + « Réessayer » ; `ready` : liste ou état vide. */
		state?: "ready" | "loading" | "error";
		errorMessage?: string;
		/** Adresse de rechargement quand JavaScript est indisponible. */
		retryHref?: string;
		onretry?: () => void;
	};

	let { groupes, state = "ready", errorMessage, retryHref = "/groupes", onretry }: Props = $props();

	const pinnedCount = $derived(groupes.filter((g) => g.epingle).length);

	function retry(event: MouseEvent): void {
		if (!onretry) return;
		event.preventDefault();
		onretry();
	}
</script>

{#if state === "loading"}
	<!-- Chargement : blocs de remplacement animés, sans bloquer l'écran (fiche accueil, section 8). -->
	<ul class="list" aria-busy="true" aria-label="Chargement de vos groupes">
		{#each [0, 1, 2] as n (n)}
			<li class="skeleton" aria-hidden="true">
				<span class="sk-initial"></span>
				<span class="sk-lines"><span class="sk-line wide"></span><span class="sk-line"></span></span>
			</li>
		{/each}
	</ul>
	<p role="status" class="loading-note">Chargement de vos groupes…</p>
{:else if state === "error"}
	<div class="error-state" role="alert">
		<p><strong>Vos groupes n'ont pas pu être chargés.</strong></p>
		<p>{errorMessage ?? "Vérifiez votre connexion, puis réessayez."}</p>
		<a class="button" href={retryHref} onclick={retry} data-sveltekit-reload>Réessayer</a>
	</div>
{:else if groupes.length === 0}
	<div class="empty-state">
		<h2>Vous ne faites encore partie d'aucun groupe.</h2>
		<p>Rejoignez un groupe grâce à un lien d'invitation, ou créez le vôtre pour inviter vos voisins.</p>
		<div class="actions">
			<a class="button secondary" href="/rejoindre">Rejoindre avec une invitation</a>
			<a class="button" href="/groupes/nouveau">Créer un groupe</a>
		</div>
	</div>
{:else}
	<ul class="list">
		{#each groupes as groupe (groupe.groupId)}
			<GroupBlock {groupe} {pinnedCount} />
		{/each}
	</ul>
{/if}

<style>
	.list {
		list-style: none;
		margin: 1rem 0 5.5rem;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.empty-state,
	.error-state {
		border: 1px dashed var(--color-border);
		border-radius: var(--radius-card);
		padding: 2rem 1.5rem;
		background: var(--color-surface);
		margin: 1.5rem 0;
	}

	.error-state {
		border: 1px solid var(--color-error);
		background: var(--color-error-bg);
	}

	.empty-state h2 {
		margin-top: 0;
		font-size: 1.25rem;
	}

	.empty-state p,
	.error-state p {
		color: var(--color-ink-soft);
		max-width: 34em;
	}

	.error-state p {
		color: var(--color-ink);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
		margin-top: 1.25rem;
	}

	.button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 48px;
		padding: 0.6rem 1.2rem;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		border: 2px solid var(--color-accent);
		border-radius: var(--radius-button);
		text-decoration: none;
		font-weight: 600;
	}

	.button:hover {
		background: var(--color-accent-dark);
		border-color: var(--color-accent-dark);
	}

	.button.secondary {
		background: transparent;
		color: var(--color-accent-dark);
	}

	.button.secondary:hover {
		background: var(--color-tint);
	}

	.skeleton {
		display: flex;
		align-items: center;
		gap: 0.85rem;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		background: var(--color-surface);
		padding: 0.85rem;
		min-height: 74px;
	}

	.sk-initial,
	.sk-line {
		display: block;
		background: linear-gradient(90deg, var(--color-sunken) 25%, var(--color-sunken) 50%, var(--color-sunken) 75%);
		background-size: 200% 100%;
		animation: shimmer 1.4s linear infinite;
		border-radius: 8px;
	}

	.sk-initial {
		width: 48px;
		height: 48px;
		flex-shrink: 0;
	}

	.sk-lines {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		flex: 1;
	}

	.sk-line {
		height: 0.8rem;
		width: 55%;
	}

	.sk-line.wide {
		width: 80%;
		height: 1rem;
	}

	.loading-note {
		color: var(--color-ink-soft);
		font-size: 0.9rem;
	}

	@keyframes shimmer {
		to {
			background-position: -200% 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.sk-initial,
		.sk-line {
			animation: none;
		}
	}
</style>
