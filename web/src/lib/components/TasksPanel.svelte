<script lang="ts">
	import type { ResponsableDto, TacheDto } from "@laccord/api/contract";
	import { TACHE_STATUT_LABELS } from "$lib/sujetLabels";
	import { memberLabel } from "$lib/sujetView";
	import { plural } from "$lib/textHelpers";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import { enhance } from "$app/forms";
	import Icon from "./Icon.svelte";
	import StatusChip from "./StatusChip.svelte";

	/**
	 * Onglet « Tâches » (étapes Validé, Réalisation, Terminé) : les responsables (demandes en attente marquées), puis 5 tâches au plus, celles qui
	 * cherchent de l'aide d'abord, chacune un lien étendu vers sa page (où se trouve « Je peux aider »). La clôture n'est proposée que lorsque
	 * toutes les tâches sont faites (sinon une ligne dit combien restent). Créer une tâche ou désigner un responsable : bouton « Ajouter ».
	 */
	let {
		sujetId,
		status,
		responsables,
		taches,
		names,
		me,
		isAdmin,
		showAll,
		addHref = null,
	}: {
		sujetId: string;
		status: string;
		responsables: ResponsableDto[];
		taches: TacheDto[];
		names: ReadonlyMap<string, string | null>;
		me: string;
		isAdmin: boolean;
		showAll: boolean;
		addHref?: string | null;
	} = $props();

	const guard = createSubmitGuard();
	const ordered = $derived([...taches.filter((t) => t.chercheDeLAide && t.statut !== "FAIT"), ...taches.filter((t) => !(t.chercheDeLAide && t.statut !== "FAIT"))]);
	const shown = $derived(showAll ? ordered : ordered.slice(0, 5));
	const remaining = $derived(taches.filter((t) => t.statut !== "FAIT").length);
	const visibleResponsables = $derived(responsables.filter((r) => r.statut !== "REFUSE"));
	const tone = (statut: string) => (statut === "FAIT" ? ("ok" as const) : statut === "EN_COURS" ? ("action" as const) : ("neutral" as const));
	const icon = (statut: string) => (statut === "FAIT" ? ("circle-check" as const) : statut === "EN_COURS" ? ("clock" as const) : ("minus" as const));
</script>

{#if visibleResponsables.length > 0}
	<p class="resp">
		<span>Responsables :</span>
		{#each visibleResponsables as r, i (r.id)}
			<span class="who"><span data-ugc>{memberLabel(r.userId, me, names)}</span>{#if r.statut === "PROPOSE"}{" "}<StatusChip label="En attente" icon="clock" tone="warn" />{/if}{i < visibleResponsables.length - 1 ? "," : ""}</span>
		{/each}
	</p>
{:else}
	<p class="resp">Aucun responsable pour l'instant.</p>
{/if}

{#if taches.length === 0}
	<div class="empty">
		<p>Aucune tâche pour l'instant.</p>
		{#if addHref}<a class="btn" href={addHref} data-contrib>Ajouter</a>{/if}
	</div>
{:else}
	<ul class="list">
		{#each shown as t (t.id)}
			<li>
				<a class="row" href="/sujets/{sujetId}/realisation/{t.id}">
					<span class="main">
						<span class="title" data-ugc>{t.titre}</span>
						<span class="chips">
							<StatusChip label={TACHE_STATUT_LABELS[t.statut] ?? t.statut} icon={icon(t.statut)} tone={tone(t.statut)} />
							{#if t.chercheDeLAide && t.statut !== "FAIT"}<StatusChip label="Cherche de l'aide" icon="megaphone" tone="action" />{/if}
						</span>
					</span>
					<span class="chev" aria-hidden="true"><Icon name="chevron-down" size={18} /></span>
				</a>
			</li>
		{/each}
	</ul>
	{#if taches.length > shown.length}
		<p class="more"><a class="standalone-link" href="/sujets/{sujetId}/realisation">Voir les {taches.length - shown.length} autres</a></p>
	{/if}
	{#if isAdmin && status !== "TERMINE"}
		{#if remaining === 0}
			<form method="post" action="/sujets/{sujetId}/realisation?/confirmerTermine" use:enhance={(input) => guard.wrap()(input)}>
				<button type="submit" class="btn secondary" aria-disabled={guard.pending ? "true" : undefined}>Confirmer la fin du sujet</button>
			</form>
		{:else}
			<p class="left">{plural(remaining, "tâche reste à faire", "tâches restent à faire")}.</p>
		{/if}
	{/if}
{/if}

<style>
	.resp {
		margin: 0 0 var(--space-3);
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.5rem;
		align-items: center;
	}

	.who {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem;
		font-weight: 600;
	}

	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		overflow: hidden;
		background: var(--color-surface);
	}

	li + li {
		border-top: 1px solid var(--color-border);
	}

	.row {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 56px;
		padding: var(--space-2) var(--space-3);
		color: var(--color-ink);
		text-decoration: none;
	}

	.row:hover {
		background: var(--color-sunken);
	}

	.row:focus-visible {
		outline-offset: -3px;
	}

	.main {
		flex: 1 1 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	.title {
		font-weight: 600;
		overflow-wrap: break-word;
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.5rem;
	}

	.chev {
		display: inline-flex;
		flex: 0 0 auto;
		color: var(--color-ink-soft);
		transform: rotate(-90deg);
	}

	.more {
		margin: var(--space-2) 0 0;
	}

	.left {
		margin: var(--space-3) 0 0;
		color: var(--color-ink-soft);
	}

	form {
		margin: var(--space-3) 0 0;
	}

	.empty {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-3);
	}

	.empty p {
		margin: 0;
		color: var(--color-ink-soft);
	}
</style>
